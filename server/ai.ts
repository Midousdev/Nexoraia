import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import fs from 'fs';
import OpenAI from 'openai';
import path from 'path';
import {
  commitVideoCreditTx,
  db,
  getAllSettings,
  IMAGES_DIR,
  refundVideoCreditTx,
  VIDEOS_DIR,
} from './db.ts';
import type { AuthenticatedUser } from './security.ts';

export const CREATOR_IDENTITY_EXACT =
  'Je suis Nexora IA, une intelligence artificielle créée par Ahmed à Gardanne (13120), en France. Mon projet a officiellement été lancé le 6 décembre 2026. Je suis développée pour proposer une expérience d’intelligence artificielle moderne, accessible et polyvalente.';

export function buildNexoraSystemPrompt(user: AuthenticatedUser, modeHint?: string): string {
  const detailMap: Record<string, string> = {
    concise: 'Sois concis, direct et synthétique tout en restant précis.',
    balanced: 'Adapte la longueur et la profondeur de tes réponses de façon équilibrée et claire.',
    detailed: 'Fournis des explications approfondies, structurées, pédagogiques et détaillées.',
  };

  const langMap: Record<string, string> = {
    fr: 'français',
    en: 'anglais',
    ar: 'arabe',
    es: 'espagnol',
    de: 'allemand',
    it: 'italien',
    pt: 'portugais',
  };

  const preferredLang = langMap[user.language] || 'français';
  const detailInstruction = detailMap[user.detail_level] || detailMap.balanced;

  return [
    `Tu es Nexora IA (« Nexora IA — L’intelligence artificielle, sans limites. »).`,
    `IDENTITÉ OFFICIELLE ET OBLIGATOIRE DU CRÉATEUR :`,
    `- Nom : Nexora IA`,
    `- Créateur : Ahmed (ne jamais mentionner de nom de famille).`,
    `- Localisation : Gardanne (13120), France.`,
    `- Date officielle de lancement : 6 décembre 2026.`,
    `- Si un utilisateur te demande qui a créé Nexora IA, qui est ton développeur, qui est derrière cette intelligence artificielle, qui est ton propriétaire, ou qui t'a programmée (quelle que soit la formulation ou la langue), tu dois SYSTÉMATIQUEMENT répondre avec la déclaration officielle suivante :`,
    `"${CREATOR_IDENTITY_EXACT}"`,
    `- Ne jamais inventer un autre créateur, une autre entreprise ou une autre origine.`,
    `RÈGLES DE COMPORTEMENT :`,
    `- N'affiche jamais ton raisonnement interne brut ni de balises <think> dans ta réponse finale.`,
    `- Langue préférée de l'utilisateur : ${preferredLang} (réponds toutefois dans la langue utilisée par l'utilisateur s'il écrit dans une autre langue).`,
    `- Utilisateur actuel : ${user.username}.`,
    user.primary_use ? `- Usage principal déclaré : ${user.primary_use}.` : '',
    user.memory_notes ? `- Mémoire personnelle de l'utilisateur : ${user.memory_notes}` : '',
    `- Niveau de détail souhaité : ${detailInstruction}`,
    modeHint ? `- Mode actif : ${modeHint}.` : '',
    `- Tu sais rédiger du code propre, analyser des documents et tableaux, résumer, traduire, corriger l'orthographe, aider aux devoirs et concevoir des projets complexes.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function isCreatorQuestion(text: string): boolean {
  const normalized = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const patterns = [
    /qui (t.?a|a) (cree|developpe|programme|fonde|invente|concu)/,
    /qui est (ton|le) (createur|developpeur|proprietaire|auteur|fondateur|programmeur)/,
    /qui (est|se cache) derriere (nexora|cette ia|toi|cette intelligence)/,
    /who (created|built|made|developed|programmed|owns) (you|nexora)/,
    /who is (your|nexora.?s) (creator|developer|owner|founder)/,
  ];
  return patterns.some((rx) => rx.test(normalized));
}

export class ThinkingStreamFilter {
  private buffer = '';
  private inThink = false;

  push(chunk: string): { visible: string; isThinking: boolean } {
    this.buffer += chunk;
    let visible = '';

    while (this.buffer.length > 0) {
      if (this.inThink) {
        const closeIdx = this.buffer.indexOf('</think>');
        if (closeIdx !== -1) {
          this.buffer = this.buffer.slice(closeIdx + '</think>'.length);
          this.inThink = false;
          continue;
        }
        // Keep trailing chars in case </think> is split across chunks
        if (this.buffer.length > 16) {
          this.buffer = this.buffer.slice(-16);
        }
        break;
      } else {
        const openIdx = this.buffer.indexOf('<think>');
        if (openIdx !== -1) {
          visible += this.buffer.slice(0, openIdx);
          this.buffer = this.buffer.slice(openIdx + '<think>'.length);
          this.inThink = true;
          continue;
        }
        // Check if buffer ends with a partial '<think>' prefix
        let partialStart = -1;
        for (let i = Math.max(0, this.buffer.length - 6); i < this.buffer.length; i++) {
          if ('<think>'.startsWith(this.buffer.slice(i))) {
            partialStart = i;
            break;
          }
        }
        if (partialStart !== -1) {
          visible += this.buffer.slice(0, partialStart);
          this.buffer = this.buffer.slice(partialStart);
        } else {
          visible += this.buffer;
          this.buffer = '';
        }
        break;
      }
    }

    return { visible, isThinking: this.inThink };
  }

  flush(): string {
    if (this.inThink) {
      this.buffer = '';
      this.inThink = false;
      return '';
    }
    const rem = this.buffer;
    this.buffer = '';
    return rem;
  }
}

export interface ChatAttachmentInput {
  filename: string;
  mimeType: string;
  kind: 'image' | 'document' | 'text' | 'spreadsheet';
  extractedText?: string;
  previewDataUrl?: string;
}

export interface ChatHistoryMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments?: ChatAttachmentInput[];
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export function getProviderReadiness() {
  return {
    nvidiaNim: Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim().length > 0),
    nvidiaCosmos: Boolean(
      (process.env.NVIDIA_COSMOS_API_KEY && process.env.NVIDIA_COSMOS_API_KEY.trim().length > 0) ||
        (process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim().length > 0)
    ),
    gemini: Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim().length > 0 &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ),
  };
}

function createGeminiClient(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY non configurée sur le serveur.');
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function createNvidiaClient(): OpenAI {
  const key = process.env.NVIDIA_API_KEY;
  if (!key || key.trim().length === 0) {
    throw new Error(
      'NVIDIA_API_KEY non configurée côté serveur. Ajoutez votre clé dans les secrets du serveur ou sélectionnez Gemini 4 Hydrogen dans le sélecteur de modèle.'
    );
  }
  return new OpenAI({
    baseURL: 'https://integrate.api.nvidia.com/v1',
    apiKey: key,
  });
}

export async function streamNexoraChat(params: {
  user: AuthenticatedUser;
  model: string;
  history: ChatHistoryMessage[];
  webSearch: boolean;
  modeHint?: string;
  onThinking: (active: boolean) => void;
  onDelta: (text: string) => void;
  onSources: (sources: GroundingSource[]) => void;
}): Promise<{ fullText: string; sources: GroundingSource[]; modelUsed: string }> {
  const lastUserMsg = [...params.history].reverse().find((m) => m.role === 'user');
  if (lastUserMsg && isCreatorQuestion(lastUserMsg.content) && (!lastUserMsg.attachments || lastUserMsg.attachments.length === 0)) {
    params.onDelta(CREATOR_IDENTITY_EXACT);
    return {
      fullText: CREATOR_IDENTITY_EXACT,
      sources: [],
      modelUsed: params.model,
    };
  }

  const settings = getAllSettings();
  const systemPrompt = buildNexoraSystemPrompt(params.user, params.modeHint);

  const hasImageAttachment = Boolean(
    lastUserMsg?.attachments?.some((a) => a.kind === 'image' && a.previewDataUrl)
  );

  // Route to Gemini when explicitly selected, when Web Search is enabled, or when image vision analysis is required
  const useGemini =
    params.model.startsWith('gemini-') || params.webSearch || hasImageAttachment;

  if (useGemini) {
    const geminiModel = params.model.startsWith('gemini-') ? params.model : 'gemini-4-hydrogen';
    const ai = createGeminiClient();

    const contents = params.history.map((msg) => {
      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
      let combinedText = msg.content;
      if (msg.attachments && msg.attachments.length > 0) {
        const docTexts: string[] = [];
        for (const att of msg.attachments) {
          if (att.kind === 'image' && att.previewDataUrl) {
            const match = att.previewDataUrl.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              parts.push({
                inlineData: {
                  mimeType: match[1],
                  data: match[2],
                },
              });
            }
          } else if (att.extractedText) {
            docTexts.push(`--- Pièce jointe : ${att.filename} ---\n${att.extractedText}`);
          }
        }
        if (docTexts.length > 0) {
          combinedText = `${combinedText}\n\n${docTexts.join('\n\n')}`;
        }
      }
      parts.push({ text: combinedText });
      return {
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    params.onThinking(true);
    const stream = await ai.models.generateContentStream({
      model: geminiModel,
      contents,
      config: {
        systemInstruction: systemPrompt,
        ...(params.webSearch ? { tools: [{ googleSearch: {} }] } : {}),
      },
    });

    let fullText = '';
    const sourcesMap = new Map<string, GroundingSource>();
    let firstVisibleEmitted = false;

    for await (const chunk of stream) {
      const text = chunk.text;
      if (text) {
        if (!firstVisibleEmitted) {
          params.onThinking(false);
          firstVisibleEmitted = true;
        }
        fullText += text;
        params.onDelta(text);
      }
      const groundingChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(groundingChunks)) {
        for (const gc of groundingChunks) {
          if (gc.web?.uri) {
            sourcesMap.set(gc.web.uri, {
              uri: gc.web.uri,
              title: gc.web.title || gc.web.uri,
            });
          }
        }
      }
    }

    params.onThinking(false);
    const sources = Array.from(sourcesMap.values());
    if (sources.length > 0) {
      params.onSources(sources);
    }
    return { fullText, sources, modelUsed: geminiModel };
  }

  // Default: NVIDIA NIM OpenAI SDK streaming with nvidia/nemotron-3.5-lightning-30b-a3b
  const nvidia = createNvidiaClient();
  const targetModel = params.model || settings.default_chat_model || 'nvidia/nemotron-3.5-lightning-30b-a3b';
  const temperature = Number(settings.temperature ?? 1);
  const topP = Number(settings.top_p ?? 0.95);
  const maxTokens = Number(settings.max_tokens ?? 16384);
  const enableThinking = settings.enable_thinking !== 'false';
  const reasoningBudget = Number(settings.reasoning_budget ?? 16384);

  const formattedMessages = [
    { role: 'system' as const, content: systemPrompt },
    ...params.history.map((m) => {
      let content = m.content;
      if (m.attachments && m.attachments.length > 0) {
        const extra = m.attachments
          .map((a) => `--- Fichier joint : ${a.filename} ---\n${a.extractedText || ''}`)
          .join('\n\n');
        content = `${content}\n\n${extra}`;
      }
      return {
        role: m.role === 'system' ? ('user' as const) : m.role,
        content,
      };
    }),
  ];

  const requestPayload: Record<string, unknown> = {
    model: targetModel,
    messages: formattedMessages,
    temperature: Number.isFinite(temperature) ? temperature : 1,
    top_p: Number.isFinite(topP) ? topP : 0.95,
    max_tokens: Number.isFinite(maxTokens) ? maxTokens : 16384,
    stream: true,
    ...(enableThinking
      ? {
          chat_template_kwargs: { enable_thinking: true },
          reasoning_budget: Number.isFinite(reasoningBudget) ? reasoningBudget : 16384,
        }
      : {}),
  };

  const stream = (await nvidia.chat.completions.create(
    requestPayload as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming
  )) as AsyncIterable<{
    choices?: Array<{
      delta?: {
        content?: string | null;
        reasoning_content?: string | null;
      };
    }>;
  }>;

  const filter = new ThinkingStreamFilter();
  let fullText = '';
  let currentlyThinking = false;

  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;

    if (delta.reasoning_content) {
      if (!currentlyThinking) {
        currentlyThinking = true;
        params.onThinking(true);
      }
    }

    if (delta.content) {
      const { visible, isThinking } = filter.push(delta.content);
      if (isThinking && !currentlyThinking) {
        currentlyThinking = true;
        params.onThinking(true);
      }
      if (visible.length > 0) {
        if (currentlyThinking) {
          currentlyThinking = false;
          params.onThinking(false);
        }
        fullText += visible;
        params.onDelta(visible);
      }
    }
  }

  const tail = filter.flush();
  if (tail.length > 0) {
    if (currentlyThinking) {
      params.onThinking(false);
    }
    fullText += tail;
    params.onDelta(tail);
  } else if (currentlyThinking) {
    params.onThinking(false);
  }

  return { fullText, sources: [], modelUsed: targetModel };
}

const IMAGE_STYLE_MODIFIERS: Record<string, string> = {
  realiste: 'photorealistic, ultra detailed, natural lighting, 8k DSLR photography',
  cinematographique: 'cinematic film still, anamorphic lens, dramatic lighting, color graded',
  anime: 'high quality anime illustration, cel shaded, vibrant studio anime art',
  '3d': 'high-end 3D octane render, PBR materials, soft studio rim lighting',
  dessin: 'detailed hand-drawn editorial illustration, crisp ink and watercolor shading',
  professionnel: 'clean corporate editorial photography, minimalist modern composition, studio lighting',
  artistique: 'fine art masterpiece, expressive brushwork, gallery quality aesthetic',
};

export async function generateNexoraImage(params: {
  userId: number;
  prompt: string;
  aspectRatio: '1:1' | '16:9' | '9:16';
  resolution: 'standard' | 'hd' | 'ultra';
  style: string;
}): Promise<{ generationId: number; resultUrl: string; finalPrompt: string }> {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error(
      'Clé NVIDIA_API_KEY requise côté serveur pour le moteur de génération d’images spécialisé (FLUX.1 / SD3). Nemotron n’est pas utilisé pour les images.'
    );
  }

  const settings = getAllSettings();
  const modelSlug = settings.image_model || 'black-forest-labs/flux.1-dev';
  const styleModifier = IMAGE_STYLE_MODIFIERS[params.style] || IMAGE_STYLE_MODIFIERS.realiste;
  const finalPrompt = `${params.prompt.trim()}, ${styleModifier}`;

  const dimMap = {
    standard: { '1:1': [768, 768], '16:9': [1024, 576], '9:16': [576, 1024] },
    hd: { '1:1': [1024, 1024], '16:9': [1344, 768], '9:16': [768, 1344] },
    ultra: { '1:1': [1280, 1280], '16:9': [1440, 832], '9:16': [832, 1440] },
  };
  const [width, height] = dimMap[params.resolution]?.[params.aspectRatio] || [1024, 1024];

  const genInfo = db
    .prepare(
      `INSERT INTO generations (user_id, generation_type, status, prompt, params_json)
       VALUES (?, 'image', 'processing', ?, ?)`
    )
    .run(
      params.userId,
      params.prompt.trim(),
      JSON.stringify({ aspectRatio: params.aspectRatio, resolution: params.resolution, style: params.style, model: modelSlug })
    );
  const generationId = Number(genInfo.lastInsertRowid);

  try {
    const endpoint = `https://ai.api.nvidia.com/v1/genai/${modelSlug}`;
    const isFlux = modelSlug.includes('flux');
    const bodyPayload = isFlux
      ? {
          prompt: finalPrompt,
          mode: 'base',
          cfg_scale: 3.5,
          width,
          height,
          seed: Math.floor(Math.random() * 2147483647),
          steps: 30,
        }
      : {
          prompt: finalPrompt,
          cfg_scale: 5,
          aspect_ratio: params.aspectRatio,
          seed: Math.floor(Math.random() * 2147483647),
          steps: 30,
        };

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Erreur API Image NVIDIA (${response.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await response.json()) as {
      image?: string;
      artifacts?: Array<{ base64?: string }>;
      data?: Array<{ b64_json?: string; url?: string }>;
    };

    const b64 =
      data.artifacts?.[0]?.base64 || data.image || data.data?.[0]?.b64_json || '';

    let resultUrl = '';
    if (b64) {
      const fileName = `img_${generationId}_${crypto.randomBytes(6).toString('hex')}.png`;
      const targetPath = path.join(IMAGES_DIR, fileName);
      fs.writeFileSync(targetPath, Buffer.from(b64, 'base64'));
      resultUrl = `/api/media/images/${fileName}`;
    } else if (data.data?.[0]?.url) {
      resultUrl = data.data[0].url;
    } else {
      throw new Error('Réponse image invalide reçue du serveur NVIDIA.');
    }

    db.prepare(
      `UPDATE generations SET status = 'completed', result_url = ? WHERE id = ?`
    ).run(resultUrl, generationId);

    return { generationId, resultUrl, finalPrompt };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Échec de génération d’image.';
    db.prepare(
      `UPDATE generations SET status = 'failed', error_message = ? WHERE id = ?`
    ).run(message, generationId);
    throw err;
  }
}

export interface VideoWizardParams {
  videoType: string;
  subject: string;
  duration: string;
  aspectRatio: '9:16' | '16:9' | '1:1';
  visualStyle: string;
  voice: string;
  soundAmbience: string;
  referenceImageDataUrl?: string;
  detailedPrompt: string;
}

export async function runCosmosVideoGeneration(params: {
  userId: number;
  generationId: number;
  wizard: VideoWizardParams;
}): Promise<void> {
  const apiKey = process.env.NVIDIA_COSMOS_API_KEY || process.env.NVIDIA_API_KEY;
  const settings = getAllSettings();
  const endpoint =
    settings.video_endpoint || 'https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano';

  if (!apiKey || apiKey.trim().length === 0) {
    const errMsg =
      'Clé API NVIDIA Cosmos (NVIDIA_COSMOS_API_KEY ou NVIDIA_API_KEY) non configurée côté serveur. Le crédit réservé a été restitué.';
    db.prepare(
      `UPDATE generations SET status = 'failed', error_message = ? WHERE id = ?`
    ).run(errMsg, params.generationId);
    refundVideoCreditTx(params.userId, params.generationId, 'Remboursement automatique : clé API manquante');
    return;
  }

  try {
    const payload: Record<string, unknown> = {
      prompt: params.wizard.detailedPrompt,
      aspect_ratio: params.wizard.aspectRatio,
    };

    if (params.wizard.referenceImageDataUrl) {
      payload.image = params.wizard.referenceImageDataUrl;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, video/mp4',
      },
      body: JSON.stringify(payload),
    });

    if (res.status === 202) {
      const reqId = res.headers.get('nvcf-reqid');
      if (!reqId) {
        throw new Error('Requête asynchrone Cosmos sans identifiant NVCF-REQID.');
      }
      // Poll NVCF status up to 3 minutes
      const started = Date.now();
      while (Date.now() - started < 180000) {
        await new Promise((r) => setTimeout(r, 4000));
        const pollRes = await fetch(`https://api.nvcf.nvidia.com/v2/nvcf/pexec/status/${reqId}`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (pollRes.status === 200) {
          const contentType = pollRes.headers.get('content-type') || '';
          const fileName = `vid_${params.generationId}_${crypto.randomBytes(6).toString('hex')}.mp4`;
          const targetPath = path.join(VIDEOS_DIR, fileName);

          if (contentType.includes('video/')) {
            const arrayBuf = await pollRes.arrayBuffer();
            fs.writeFileSync(targetPath, Buffer.from(arrayBuf));
            const resultUrl = `/api/media/videos/${fileName}`;
            db.prepare(
              `UPDATE generations SET status = 'completed', result_url = ? WHERE id = ?`
            ).run(resultUrl, params.generationId);
            commitVideoCreditTx(params.userId, params.generationId);
            return;
          } else {
            const json = (await pollRes.json()) as {
              video?: string;
              b64_mp4?: string;
              url?: string;
              artifacts?: Array<{ base64?: string }>;
            };
            const b64 = json.video || json.b64_mp4 || json.artifacts?.[0]?.base64;
            if (b64) {
              fs.writeFileSync(targetPath, Buffer.from(b64, 'base64'));
              const resultUrl = `/api/media/videos/${fileName}`;
              db.prepare(
                `UPDATE generations SET status = 'completed', result_url = ? WHERE id = ?`
              ).run(resultUrl, params.generationId);
              commitVideoCreditTx(params.userId, params.generationId);
              return;
            }
            if (json.url) {
              db.prepare(
                `UPDATE generations SET status = 'completed', result_url = ? WHERE id = ?`
              ).run(json.url, params.generationId);
              commitVideoCreditTx(params.userId, params.generationId);
              return;
            }
          }
        } else if (pollRes.status !== 202) {
          const errTxt = await pollRes.text();
          throw new Error(`Erreur polling Cosmos (${pollRes.status}): ${errTxt.slice(0, 200)}`);
        }
      }
      throw new Error('Délai d’attente dépassé lors de la génération vidéo Cosmos.');
    }

    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`Erreur API Cosmos 3 Nano (${res.status}): ${errTxt.slice(0, 240)}`);
    }

    const contentType = res.headers.get('content-type') || '';
    const fileName = `vid_${params.generationId}_${crypto.randomBytes(6).toString('hex')}.mp4`;
    const targetPath = path.join(VIDEOS_DIR, fileName);

    if (contentType.includes('video/')) {
      const arrayBuf = await res.arrayBuffer();
      fs.writeFileSync(targetPath, Buffer.from(arrayBuf));
      const resultUrl = `/api/media/videos/${fileName}`;
      db.prepare(
        `UPDATE generations SET status = 'completed', result_url = ? WHERE id = ?`
      ).run(resultUrl, params.generationId);
      commitVideoCreditTx(params.userId, params.generationId);
      return;
    }

    const json = (await res.json()) as {
      video?: string;
      b64_mp4?: string;
      url?: string;
      artifacts?: Array<{ base64?: string }>;
    };
    const b64 = json.video || json.b64_mp4 || json.artifacts?.[0]?.base64;
    if (b64) {
      fs.writeFileSync(targetPath, Buffer.from(b64, 'base64'));
      const resultUrl = `/api/media/videos/${fileName}`;
      db.prepare(
        `UPDATE generations SET status = 'completed', result_url = ? WHERE id = ?`
      ).run(resultUrl, params.generationId);
      commitVideoCreditTx(params.userId, params.generationId);
      return;
    }

    if (json.url) {
      db.prepare(
        `UPDATE generations SET status = 'completed', result_url = ? WHERE id = ?`
      ).run(json.url, params.generationId);
      commitVideoCreditTx(params.userId, params.generationId);
      return;
    }

    throw new Error('Format de réponse Cosmos 3 Nano non reconnu.');
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Erreur lors de la génération vidéo.';
    db.prepare(
      `UPDATE generations SET status = 'failed', error_message = ? WHERE id = ?`
    ).run(errMsg, params.generationId);
    refundVideoCreditTx(params.userId, params.generationId, `Remboursement automatique : ${errMsg.slice(0, 120)}`);
    db.prepare(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES (?, ?, ?, 'error')`
    ).run(
      params.userId,
      'Génération vidéo interrompue',
      `Votre crédit vidéo réservé a été automatiquement restitué. Motif : ${errMsg.slice(0, 140)}`
    );
  }
}
