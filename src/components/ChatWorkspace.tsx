import {
  Check,
  Code2,
  Copy,
  FileSpreadsheet,
  FileText,
  Globe,
  Image as ImageIcon,
  Languages,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  RefreshCw,
  Send,
  Share2,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { apiRequest, streamChatRequest } from '../lib/api';
import { t } from '../lib/i18n';
import type {
  AttachmentItem,
  ChatMessage,
  Conversation,
  GroundingSource,
  PublicConfig,
  User,
} from '../types';

interface ChatWorkspaceProps {
  user: User;
  config: PublicConfig | null;
  activeConversation: Conversation | null;
  creditsBalance: number;
  initialPromptDraft?: string;
  onClearDraft?: () => void;
  onConversationCreated: (conv: Conversation) => void;
  onConversationUpdated: () => void;
}

const SPECIALTY_MODES = [
  { id: 'code', label: 'Génération de code', icon: Code2, prefix: 'Écris un code propre et commenté pour : ' },
  { id: 'translate', label: 'Traduction', icon: Languages, prefix: 'Traduis fidèlement le texte suivant : ' },
  { id: 'summary', label: 'Résumé automatique', icon: FileText, prefix: 'Fais un résumé structuré et clair de : ' },
  { id: 'table', label: 'Analyse de tableaux', icon: FileSpreadsheet, prefix: 'Analyse ce tableau et extrais les tendances clés : ' },
];

export function ChatWorkspace({
  user,
  config,
  activeConversation,
  creditsBalance,
  initialPromptDraft,
  onClearDraft,
  onConversationCreated,
  onConversationUpdated,
}: ChatWorkspaceProps) {
  const labels = t(user.language);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [input, setInput] = useState('');
  const [selectedModel, setSelectedModel] = useState(
    activeConversation?.model ||
      config?.defaultChatModel ||
      'nvidia/nemotron-3.5-lightning-30b-a3b'
  );
  const [webSearch, setWebSearch] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);
  const [modeHint, setModeHint] = useState('');

  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingSources, setStreamingSources] = useState<GroundingSource[]>([]);
  const [error, setError] = useState('');

  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameTitle, setRenameTitle] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [isListening, setIsListening] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const speechAvailable =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  useEffect(() => {
    if (initialPromptDraft) {
      setInput(initialPromptDraft);
      onClearDraft?.();
    }
  }, [initialPromptDraft, onClearDraft]);

  useEffect(() => {
    if (!activeConversation) {
      setMessages([]);
      setShareUrl('');
      return;
    }
    setSelectedModel(
      activeConversation.model ||
        config?.defaultChatModel ||
        'nvidia/nemotron-3.5-lightning-30b-a3b'
    );
    setRenameTitle(activeConversation.title);
    setShareUrl(
      activeConversation.is_shared && activeConversation.share_token
        ? `${window.location.origin}/?share=${activeConversation.share_token}`
        : ''
    );
    setLoadingMessages(true);
    setError('');
    apiRequest<{ messages: ChatMessage[] }>(
      `/api/conversations/${activeConversation.id}/messages`
    )
      .then((res) => setMessages(res.messages))
      .catch((err) => setError(err.message))
      .finally(() => setLoadingMessages(false));
  }, [activeConversation, config?.defaultChatModel]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, isThinking]);

  async function uploadBrowserFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploadingFiles(true);
    setError('');

    try {
      const uploaded: AttachmentItem[] = [];
      for (const file of files) {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error(`Lecture impossible : ${file.name}`));
          reader.readAsDataURL(file);
        });
        const res = await apiRequest<{ file: AttachmentItem }>('/api/files/upload', {
          method: 'POST',
          body: JSON.stringify({
            filename: file.name,
            mimeType: file.type,
            base64Data,
          }),
        });
        uploaded.push(res.file);
      }
      setAttachments((prev) => [...prev, ...uploaded]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’importation.');
    } finally {
      setUploadingFiles(false);
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void uploadBrowserFiles(pastedFiles);
    }
  }

  function toggleVoiceDictation() {
    if (!speechAvailable) return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) return;

    if (isListening) {
      setIsListening(false);
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    rec.lang = user.language === 'en' ? 'en-US' : 'fr-FR';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    setIsListening(true);
    rec.start();
  }

  function speakText(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[#*`]/g, ''));
    utterance.lang = user.language === 'en' ? 'en-US' : 'fr-FR';
    window.speechSynthesis.speak(utterance);
  }

  async function sendMessage(overridePrompt?: string, regenerateFromId?: number) {
    const textToSend = (overridePrompt ?? input).trim();
    if (!regenerateFromId && !textToSend && attachments.length === 0) return;
    if (isStreaming) return;

    setError('');
    setIsStreaming(true);
    setIsThinking(false);
    setStreamingText('');
    setStreamingSources([]);

    const sentAttachments = [...attachments];
    if (!regenerateFromId) {
      const tempUserMsg: ChatMessage = {
        id: Date.now(),
        role: 'user',
        content: textToSend || 'Analyse ces pièces jointes.',
        attachments: sentAttachments,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, tempUserMsg]);
      setInput('');
      setAttachments([]);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    let resolvedConvId = activeConversation?.id;
    let accumulated = '';
    let collectedSources: GroundingSource[] = [];

    try {
      await streamChatRequest(
        {
          conversationId: activeConversation?.id,
          prompt: textToSend,
          model: selectedModel,
          webSearch,
          modeHint,
          attachments: regenerateFromId ? undefined : sentAttachments,
          regenerateFromMessageId: regenerateFromId,
        },
        {
          onMeta: (meta) => {
            resolvedConvId = meta.conversationId;
          },
          onThinking: (active) => setIsThinking(active),
          onDelta: (delta) => {
            accumulated += delta;
            setStreamingText(accumulated);
          },
          onSources: (sources) => {
            collectedSources = sources;
            setStreamingSources(sources);
          },
          onDone: (done) => {
            setIsThinking(false);
            setStreamingText('');
            setIsStreaming(false);
            if (voiceOutput && accumulated) {
              speakText(accumulated);
            }
            if (!activeConversation && done.conversationId) {
              onConversationCreated({
                id: done.conversationId,
                title: (textToSend || sentAttachments[0]?.filename || 'Nouvelle conversation').slice(0, 54),
                model: done.modelUsed,
                is_shared: 0,
                share_token: null,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              });
            } else if (resolvedConvId) {
              apiRequest<{ messages: ChatMessage[] }>(
                `/api/conversations/${resolvedConvId}/messages`
              ).then((res) => setMessages(res.messages));
              onConversationUpdated();
            }
            if (collectedSources.length > 0) {
              setStreamingSources(collectedSources);
            }
          },
          onError: (errText) => {
            setError(errText);
            setIsThinking(false);
            setIsStreaming(false);
          },
        },
        controller.signal
      );
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'Erreur de communication avec Nexora IA.');
      }
      setIsThinking(false);
      setIsStreaming(false);
    } finally {
      abortRef.current = null;
    }
  }

  function stopStreaming() {
    abortRef.current?.abort();
    setIsStreaming(false);
    setIsThinking(false);
  }

  async function handleCopy(msgId: number, content: string) {
    await navigator.clipboard.writeText(content);
    setCopiedId(msgId);
    setTimeout(() => setCopiedId(null), 1800);
  }

  async function handleRate(msgId: number, rating: 1 | -1) {
    try {
      await apiRequest(`/api/messages/${msgId}/rate`, {
        method: 'POST',
        body: JSON.stringify({ rating }),
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, rating } : m))
      );
    } catch {
      // Ignore temporary rating error
    }
  }

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConversation || !renameTitle.trim()) return;
    await apiRequest(`/api/conversations/${activeConversation.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: renameTitle.trim() }),
    });
    setRenaming(false);
    onConversationUpdated();
  }

  async function handleToggleShare() {
    if (!activeConversation) return;
    const res = await apiRequest<{ isShared: boolean; shareToken: string }>(
      `/api/conversations/${activeConversation.id}/share`,
      { method: 'POST' }
    );
    const link = res.isShared ? `${window.location.origin}/?share=${res.shareToken}` : '';
    setShareUrl(link);
    if (link) {
      await navigator.clipboard.writeText(link).catch(() => {});
    }
    onConversationUpdated();
  }

  return (
    <div
      className="flex flex-col h-full relative"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer.files?.length) {
          void uploadBrowserFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Drag overlay */}
      {dragActive && (
        <div className="absolute inset-4 z-30 rounded-2xl border-2 border-dashed border-violet-500 bg-violet-950/75 backdrop-blur-sm flex flex-col items-center justify-center gap-2 pointer-events-none">
          <Paperclip size={28} className="text-violet-300" />
          <p className="font-display font-semibold text-base text-white">
            Déposez vos fichiers ici pour analyse
          </p>
          <p className="text-xs text-violet-200">
            Images, PDF, Word, Excel, CSV, TXT, JSON, Markdown, HTML
          </p>
        </div>
      )}

      {/* Contextual Conversation Header */}
      <div
        className="px-6 py-3 border-b flex items-center justify-between gap-4 shrink-0"
        style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          {activeConversation ? (
            renaming ? (
              <form onSubmit={handleRenameSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={renameTitle}
                  onChange={(e) => setRenameTitle(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border text-sm focus:outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg text-xs font-medium text-white bg-violet-600 cursor-pointer"
                >
                  OK
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="font-display font-semibold text-sm truncate">
                  {activeConversation.title}
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setRenameTitle(activeConversation.title);
                    setRenaming(true);
                  }}
                  title="Renommer la conversation"
                  className="p-1 rounded hover:bg-violet-500/15 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <Pencil size={13} />
                </button>
              </div>
            )
          ) : (
            <h1 className="font-display font-semibold text-sm">Nouvelle conversation</h1>
          )}
        </div>

        <div className="flex items-center gap-4 shrink-0 text-xs">
          <span className="font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {labels.videoCreditsLabel} : <strong style={{ color: 'var(--text-primary)' }}>{creditsBalance}</strong>
          </span>

          {config?.features.voiceMode && (
            <button
              type="button"
              onClick={() => setVoiceOutput((v) => !v)}
              title="Lecture vocale automatique des réponses"
              className="p-2 rounded-lg border transition-colors cursor-pointer"
              style={{
                borderColor: voiceOutput ? 'var(--accent-primary)' : 'var(--border-hairline)',
                backgroundColor: voiceOutput ? 'var(--accent-soft)' : 'transparent',
              }}
            >
              {voiceOutput ? <Volume2 size={15} className="text-violet-400" /> : <VolumeX size={15} />}
            </button>
          )}

          {activeConversation && (
            <button
              type="button"
              onClick={handleToggleShare}
              className="px-3 py-1.5 rounded-lg border inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap"
              style={{
                borderColor: shareUrl ? 'var(--accent-primary)' : 'var(--border-hairline)',
                backgroundColor: shareUrl ? 'var(--accent-soft)' : 'transparent',
              }}
            >
              <Share2 size={14} />
              <span>{shareUrl ? 'Lien copié' : 'Partager'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Share Banner if active */}
      {shareUrl && (
        <div
          className="px-6 py-2 border-b text-xs flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--accent-soft)' }}
        >
          <span className="truncate">
            Lien de partage public actif : <code className="font-mono">{shareUrl}</code>
          </span>
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(shareUrl)}
            className="text-violet-300 hover:underline shrink-0 cursor-pointer"
          >
            Copier
          </button>
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto nexora-scrollbar px-4 sm:px-8 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {!activeConversation && messages.length === 0 && !isStreaming && (
            <div className="py-10 space-y-8">
              <div className="space-y-2 text-center">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                  {labels.welcomePrefix}, {user.username}. Comment puis-je vous aider ?
                </h2>
                <p className="text-sm max-w-lg mx-auto" style={{ color: 'var(--text-secondary)' }}>
                  Propulsée par NVIDIA Nemotron 3.5 Lightning. Posez vos questions, importez vos
                  documents ou sélectionnez un mode spécialisé.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SPECIALTY_MODES.map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setModeHint(m.label);
                        setInput(m.prefix);
                      }}
                      className="p-4 rounded-xl border text-left transition-colors hover:border-violet-500/50 cursor-pointer flex items-start gap-3"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      <Icon size={18} className="text-violet-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="font-medium text-sm">{m.label}</div>
                        <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {m.prefix}…
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {loadingMessages && (
            <div className="space-y-4">
              <div className="h-14 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--bg-surface)' }} />
              <div className="h-24 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--bg-surface)' }} />
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] sm:max-w-[85%] rounded-2xl px-4 py-3.5 border ${
                  msg.role === 'user' ? 'text-white' : ''
                }`}
                style={{
                  backgroundColor:
                    msg.role === 'user' ? 'var(--accent-primary)' : 'var(--bg-surface)',
                  borderColor:
                    msg.role === 'user' ? 'transparent' : 'var(--border-hairline)',
                }}
              >
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-2.5">
                    {msg.attachments.map((att, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/25 text-xs"
                      >
                        {att.kind === 'image' && att.previewDataUrl ? (
                          <img
                            src={att.previewDataUrl}
                            alt={att.filename}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded object-cover"
                          />
                        ) : (
                          <FileText size={14} />
                        )}
                        <span className="truncate max-w-[160px]">{att.filename}</span>
                      </div>
                    ))}
                  </div>
                )}

                {msg.role === 'user' ? (
                  <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                ) : (
                  <div className="nexora-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                  </div>
                )}

                {msg.groundingSources && msg.groundingSources.length > 0 && (
                  <div
                    className="mt-3 pt-2.5 border-t space-y-1"
                    style={{ borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                      Sources web vérifiées :
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                      {msg.groundingSources.map((src, idx) => (
                        <a
                          key={idx}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-violet-400 hover:underline truncate max-w-[260px]"
                        >
                          {src.title}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {msg.role === 'assistant' && (
                <div className="flex items-center gap-1 mt-1.5 px-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <button
                    type="button"
                    onClick={() => handleCopy(msg.id, msg.content)}
                    className="p-1.5 rounded-lg hover:bg-violet-500/15 transition-colors cursor-pointer inline-flex items-center gap-1"
                    title="Copier la réponse"
                  >
                    {copiedId === msg.id ? <Check size={13} className="text-violet-400" /> : <Copy size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendMessage('', msg.id)}
                    className="p-1.5 rounded-lg hover:bg-violet-500/15 transition-colors cursor-pointer"
                    title="Régénérer la réponse"
                  >
                    <RefreshCw size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => speakText(msg.content)}
                    className="p-1.5 rounded-lg hover:bg-violet-500/15 transition-colors cursor-pointer"
                    title="Écouter la réponse"
                  >
                    <Volume2 size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRate(msg.id, 1)}
                    className={`p-1.5 rounded-lg hover:bg-violet-500/15 transition-colors cursor-pointer ${
                      msg.rating === 1 ? 'text-violet-400' : ''
                    }`}
                    title="Réponse utile"
                  >
                    <ThumbsUp size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRate(msg.id, -1)}
                    className={`p-1.5 rounded-lg hover:bg-violet-500/15 transition-colors cursor-pointer ${
                      msg.rating === -1 ? 'text-red-400' : ''
                    }`}
                    title="Réponse à améliorer"
                  >
                    <ThumbsDown size={13} />
                  </button>
                </div>
              )}
            </div>
          ))}

          {/* Live Thinking / Streaming Bubble */}
          {isStreaming && (
            <div className="flex flex-col items-start">
              <div
                className="max-w-[90%] sm:max-w-[85%] rounded-2xl px-4 py-3.5 border space-y-2"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                {isThinking && !streamingText && (
                  <div className="flex items-center gap-2 text-xs text-violet-300">
                    <span className="inline-block w-2 h-2 rounded-full bg-violet-400 animate-ping" />
                    <span>Nexora réfléchit…</span>
                  </div>
                )}
                {streamingText && (
                  <div className="nexora-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamingText}</ReactMarkdown>
                  </div>
                )}
                {streamingSources.length > 0 && (
                  <div className="pt-2 border-t text-xs" style={{ borderColor: 'var(--border-hairline)' }}>
                    {streamingSources.map((s, i) => (
                      <a key={i} href={s.uri} target="_blank" rel="noopener noreferrer" className="mr-3 text-violet-400 hover:underline">
                        {s.title}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl border text-sm text-red-300 bg-red-950/40 border-red-500/30 flex items-center justify-between gap-3"
            >
              <span>{error}</span>
              {error.includes('NVIDIA_API_KEY') && config?.readiness.gemini && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedModel('gemini-4-hydrogen');
                    setError('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-medium shrink-0 cursor-pointer"
                >
                  Basculer sur Gemini 4
                </button>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Modern Composer Bar */}
      <div className="px-4 sm:px-8 pb-5 pt-2 shrink-0">
        <div
          className="max-w-3xl mx-auto rounded-2xl border p-3 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          {/* Attachment Previews */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 pb-1">
              {attachments.map((att, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  {att.kind === 'image' && att.previewDataUrl ? (
                    <img
                      src={att.previewDataUrl}
                      alt={att.filename}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded object-cover"
                    />
                  ) : (
                    <ImageIcon size={14} className="text-violet-400" />
                  )}
                  <span className="truncate max-w-[140px]">{att.filename}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Supprimer la pièce jointe"
                    className="p-0.5 hover:text-red-400 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder={labels.inputPlaceholder}
            className="w-full resize-none bg-transparent text-sm focus:outline-none px-1"
            style={{ color: 'var(--text-primary)' }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.docx,.xlsx,.xls,.csv,.txt,.json,.md,.html,.htm,.ts,.tsx,.js,.py,.css,.sql"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) void uploadBrowserFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploadingFiles}
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1.5 cursor-pointer hover:border-violet-500/50"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Paperclip size={14} />
                <span>{uploadingFiles ? 'Import…' : 'Fichiers'}</span>
              </button>

              {config?.features.webSearch && (
                <button
                  type="button"
                  onClick={() => setWebSearch((w) => !w)}
                  className="px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  style={{
                    borderColor: webSearch ? 'var(--accent-primary)' : 'var(--border-hairline)',
                    backgroundColor: webSearch ? 'var(--accent-soft)' : 'transparent',
                    color: webSearch ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <Globe size={14} />
                  <span>Web</span>
                </button>
              )}

              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                aria-label="Sélecteur de modèle IA"
                className="px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <option value="nvidia/nemotron-3.5-lightning-30b-a3b">
                  Nemotron 3.5 Lightning (NVIDIA)
                </option>
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Vision / Web)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              {speechAvailable && config?.features.voiceMode && (
                <button
                  type="button"
                  onClick={toggleVoiceDictation}
                  aria-label="Dictée vocale"
                  className="p-2 rounded-xl border transition-colors cursor-pointer"
                  style={{
                    borderColor: isListening ? '#ef4444' : 'var(--border-hairline)',
                    backgroundColor: isListening ? 'rgba(239,68,68,0.18)' : 'transparent',
                  }}
                >
                  {isListening ? <MicOff size={16} className="text-red-400" /> : <Mic size={16} />}
                </button>
              )}

              {isStreaming ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-white bg-red-600 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square size={14} />
                  <span>Arrêter</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!input.trim() && attachments.length === 0}
                  onClick={() => sendMessage()}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  <span>Envoyer</span>
                  <Send size={14} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
