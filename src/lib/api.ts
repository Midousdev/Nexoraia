let memoryBearerToken: string | null = null;

export function setMemoryToken(token: string | null) {
  memoryBearerToken = token;
}

export function getMemoryToken(): string | null {
  return memoryBearerToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'NexoraClient');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryBearerToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryBearerToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const errMsg =
      (data && typeof data.error === 'string' && data.error) ||
      `Erreur serveur (${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export async function streamChatRequest(
  body: Record<string, unknown>,
  handlers: {
    onMeta?: (data: { conversationId: number }) => void;
    onThinking?: (active: boolean) => void;
    onDelta?: (text: string) => void;
    onSources?: (sources: Array<{ title: string; uri: string }>) => void;
    onDone?: (data: {
      conversationId: number;
      messageId: number;
      modelUsed: string;
      sources: Array<{ title: string; uri: string }>;
    }) => void;
    onError?: (error: string) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    'X-Requested-With': 'NexoraClient',
  });
  if (memoryBearerToken) {
    headers.set('Authorization', `Bearer ${memoryBearerToken}`);
  }

  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.error || `Erreur HTTP ${res.status}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Flux de réponse indisponible.');

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      const lines = block.split('\n');
      let eventName = 'message';
      let dataLine = '';
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLine += line.slice(5).trim();
        }
      }
      if (!dataLine) continue;
      try {
        const parsed = JSON.parse(dataLine);
        if (eventName === 'meta') handlers.onMeta?.(parsed);
        else if (eventName === 'thinking') handlers.onThinking?.(Boolean(parsed.active));
        else if (eventName === 'delta') handlers.onDelta?.(String(parsed.text || ''));
        else if (eventName === 'sources') handlers.onSources?.(parsed.sources || []);
        else if (eventName === 'done') handlers.onDone?.(parsed);
        else if (eventName === 'error') handlers.onError?.(parsed.error || 'Erreur de génération');
      } catch {
        // Ignore malformed partial JSON frame
      }
    }
  }
}
