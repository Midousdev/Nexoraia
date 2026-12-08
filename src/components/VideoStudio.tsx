import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { GenerationItem } from '../types';

interface VideoStudioProps {
  creditsBalance: number;
  onCreditsChanged: (newBalance: number) => void;
}

const VIDEO_TYPES = [
  'Animation',
  'Vidéo réaliste',
  'Publicité',
  'Vidéo explicative',
  'Cinématique',
  'Vidéo TikTok',
  'Autre',
];

const DURATIONS = ['3 secondes', '5 secondes', '8 secondes', '10 secondes'];

const ASPECT_RATIOS = [
  { id: '9:16', label: '9:16 vertical' },
  { id: '16:9', label: '16:9 horizontal' },
  { id: '1:1', label: '1:1 carré' },
] as const;

const VISUAL_STYLES = [
  'Cinématique réaliste',
  'Néon futuriste violet',
  'Animation 3D fluide',
  'Documentaire naturel',
  'Minimaliste studio',
  'Artistique peint',
];

const VOICES = ['Masculine', 'Féminine', 'Aucune'];
const AMBIENCES = [
  'Musique épique & orchestrale',
  'Électro moderne & rythmée',
  'Ambiance calme & immersive',
  'Sons naturels réalistes',
  'Silencieuse / Sans bande sonore',
];

export function VideoStudio({ creditsBalance, onCreditsChanged }: VideoStudioProps) {
  const [step, setStep] = useState(1);
  const [videoType, setVideoType] = useState('Cinématique');
  const [subject, setSubject] = useState('');
  const [duration, setDuration] = useState('5 secondes');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1'>('16:9');
  const [visualStyle, setVisualStyle] = useState('Cinématique réaliste');
  const [voice, setVoice] = useState('Aucune');
  const [soundAmbience, setSoundAmbience] = useState('Ambiance calme & immersive');
  const [referenceImageDataUrl, setReferenceImageDataUrl] = useState('');
  const [referenceName, setReferenceName] = useState('');
  const [customPromptOverride, setCustomPromptOverride] = useState('');

  const [videos, setVideos] = useState<GenerationItem[]>([]);
  const [activeGenId, setActiveGenId] = useState<number | null>(null);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState('');

  async function loadVideos() {
    try {
      const res = await apiRequest<{ videos: GenerationItem[] }>('/api/videos');
      setVideos(res.videos);
    } catch {
      // Handled smoothly
    }
  }

  useEffect(() => {
    void loadVideos();
  }, []);

  // Poll active processing video generation
  useEffect(() => {
    if (!activeGenId) return;
    const timer = setInterval(async () => {
      try {
        const res = await apiRequest<{ video: GenerationItem; balance: number }>(
          `/api/videos/status/${activeGenId}`
        );
        onCreditsChanged(res.balance);
        setVideos((prev) =>
          prev.map((v) => (v.id === res.video.id ? res.video : v))
        );
        if (res.video.status === 'completed' || res.video.status === 'failed') {
          setActiveGenId(null);
          if (res.video.status === 'failed' && res.video.error_message) {
            setError(res.video.error_message);
          }
        }
      } catch {
        setActiveGenId(null);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [activeGenId, onCreditsChanged]);

  const builtDetailedPrompt =
    customPromptOverride.trim() ||
    `Type: ${videoType}. Sujet principal: ${subject.trim() || 'À définir'}. Durée cible: ${duration}. Format: ${aspectRatio}. Style visuel: ${visualStyle}. Direction vocale: ${voice}. Ambiance sonore: ${soundAmbience}. Rendu vidéo fluide haute définition avec mouvements de caméra maîtrisés.`;

  function handleReferenceUpload(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      setReferenceImageDataUrl(String(reader.result || ''));
      setReferenceName(file.name);
    };
    reader.readAsDataURL(file);
  }

  async function launchVideoGeneration() {
    if (creditsBalance < 1) {
      setError('Crédits vidéo insuffisants (1 crédit requis par génération).');
      return;
    }
    setLaunching(true);
    setError('');
    try {
      const res = await apiRequest<{ generation: GenerationItem; balanceAfter: number }>(
        '/api/videos/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            confirmed: true,
            wizard: {
              videoType,
              subject: subject.trim(),
              duration,
              aspectRatio,
              visualStyle,
              voice,
              soundAmbience,
              referenceImageDataUrl: referenceImageDataUrl || undefined,
              detailedPrompt: builtDetailedPrompt,
            },
          }),
        }
      );
      onCreditsChanged(res.balanceAfter);
      setVideos((prev) => [res.generation, ...prev]);
      setActiveGenId(res.generation.id);
      setStep(1);
      setSubject('');
      setCustomPromptOverride('');
      setReferenceImageDataUrl('');
      setReferenceName('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors du lancement vidéo.');
    } finally {
      setLaunching(false);
    }
  }

  async function toggleLibrary(item: GenerationItem) {
    const next = !item.in_library;
    await apiRequest(`/api/videos/${item.id}/library`, {
      method: 'PATCH',
      body: JSON.stringify({ inLibrary: next }),
    });
    setVideos((prev) =>
      prev.map((v) => (v.id === item.id ? { ...v, in_library: next ? 1 : 0 } : v))
    );
  }

  async function deleteVideo(id: number) {
    await apiRequest(`/api/videos/${id}`, { method: 'DELETE' });
    setVideos((prev) => prev.filter((v) => v.id !== id));
  }

  return (
    <div className="h-full overflow-y-auto nexora-scrollbar px-6 py-6 sm:px-10">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Studio Vidéo NVIDIA Cosmos 3 Nano
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Assistant guidé en 8 étapes pour construire un brief vidéo précis avant chaque rendu.
            </p>
          </div>
          <div
            className="px-4 py-2.5 rounded-xl border text-sm font-mono tabular-nums shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            Mes crédits vidéo : <strong className="text-violet-400">{creditsBalance}</strong>
            <span className="text-xs ml-2" style={{ color: 'var(--text-muted)' }}>
              (1 crédit = 1 vidéo)
            </span>
          </div>
        </div>

        {/* 8-Step Guided Video Creation Assistant */}
        <section
          className="rounded-2xl border p-6 space-y-6"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Assistant de création vidéo · {step <= 8 ? `Question ${step} sur 8` : 'Confirmation du projet'}
            </div>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs inline-flex items-center gap-1 text-violet-400 hover:underline cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Recommencer</span>
              </button>
            )}
          </div>

          <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-elevated)' }}>
            <div
              className="h-full transition-all duration-300 rounded-full"
              style={{
                width: `${(step / 9) * 100}%`,
                background: 'linear-gradient(90deg, #7C3AED 0%, #A855F7 100%)',
              }}
            />
          </div>

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold">
                Quel type de vidéo souhaites-tu créer ?
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {VIDEO_TYPES.map((vt) => (
                  <button
                    key={vt}
                    type="button"
                    onClick={() => setVideoType(vt)}
                    className="p-3 rounded-xl border text-sm font-medium text-left transition-colors cursor-pointer"
                    style={{
                      backgroundColor: videoType === vt ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: videoType === vt ? 'var(--accent-primary)' : 'var(--border-hairline)',
                    }}
                  >
                    {vt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-semibold">
                Quel est le sujet de ta vidéo ?
              </h2>
              <textarea
                rows={3}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Décrivez précisément l’action, les personnages, le décor et l’ambiance souhaitée…"
                className="w-full rounded-xl border p-3.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold">
                Quelle durée souhaites-tu ?
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {DURATIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDuration(d)}
                    className="p-3.5 rounded-xl border text-sm font-medium cursor-pointer"
                    style={{
                      backgroundColor: duration === d ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: duration === d ? 'var(--accent-primary)' : 'var(--border-hairline)',
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold">Quel format ?</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar.id}
                    type="button"
                    onClick={() => setAspectRatio(ar.id)}
                    className="p-4 rounded-xl border text-sm font-medium cursor-pointer"
                    style={{
                      backgroundColor:
                        aspectRatio === ar.id ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor:
                        aspectRatio === ar.id ? 'var(--accent-primary)' : 'var(--border-hairline)',
                    }}
                  >
                    {ar.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold">Quel style visuel ?</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {VISUAL_STYLES.map((vs) => (
                  <button
                    key={vs}
                    type="button"
                    onClick={() => setVisualStyle(vs)}
                    className="p-3.5 rounded-xl border text-sm font-medium text-left cursor-pointer"
                    style={{
                      backgroundColor:
                        visualStyle === vs ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor:
                        visualStyle === vs ? 'var(--accent-primary)' : 'var(--border-hairline)',
                    }}
                  >
                    {vs}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold">
                Souhaites-tu ajouter une voix ?
              </h2>
              <div className="grid grid-cols-3 gap-3">
                {VOICES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVoice(v)}
                    className="p-3.5 rounded-xl border text-sm font-medium cursor-pointer"
                    style={{
                      backgroundColor: voice === v ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: voice === v ? 'var(--accent-primary)' : 'var(--border-hairline)',
                    }}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold">
                Quelle ambiance sonore souhaites-tu ?
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {AMBIENCES.map((amb) => (
                  <button
                    key={amb}
                    type="button"
                    onClick={() => setSoundAmbience(amb)}
                    className="p-3.5 rounded-xl border text-sm font-medium text-left cursor-pointer"
                    style={{
                      backgroundColor:
                        soundAmbience === amb ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor:
                        soundAmbience === amb ? 'var(--accent-primary)' : 'var(--border-hairline)',
                    }}
                  >
                    {amb}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 8 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold">
                As-tu une image de référence à importer ?
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Optionnel : importez une image de départ pour guider la génération Cosmos 3 Nano.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <label
                  className="px-4 py-2.5 rounded-xl border text-sm inline-flex items-center gap-2 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <Upload size={15} />
                  <span>Importer une image</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleReferenceUpload(f);
                    }}
                  />
                </label>

                {referenceImageDataUrl && (
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs" style={{ borderColor: 'var(--border-hairline)' }}>
                    <img
                      src={referenceImageDataUrl}
                      alt={referenceName}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded object-cover"
                    />
                    <span className="truncate max-w-[160px]">{referenceName}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setReferenceImageDataUrl('');
                        setReferenceName('');
                      }}
                      className="hover:text-red-400 cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Step 9: Project Summary & Explicit Confirmation */}
          {step === 9 && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-violet-400">
                <CheckCircle2 size={18} />
                <h2 className="font-display text-lg font-semibold">
                  Résumé du projet et confirmation
                </h2>
              </div>

              <div
                className="p-4 rounded-xl border grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Type</div>
                  <div className="font-medium mt-0.5">{videoType}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Durée</div>
                  <div className="font-medium mt-0.5">{duration}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Format</div>
                  <div className="font-medium mt-0.5">{aspectRatio}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Style visuel</div>
                  <div className="font-medium mt-0.5">{visualStyle}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Voix</div>
                  <div className="font-medium mt-0.5">{voice}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Ambiance</div>
                  <div className="font-medium mt-0.5 truncate">{soundAmbience}</div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Prompt vidéo détaillé généré (modifiable avant validation)
                </label>
                <textarea
                  rows={3}
                  value={builtDetailedPrompt}
                  onChange={(e) => setCustomPromptOverride(e.target.value)}
                  className="w-full rounded-xl border p-3 text-xs leading-relaxed focus:outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Coût de génération : <strong>1 crédit vidéo</strong> (solde actuel : {creditsBalance}). En
                cas d’échec technique, le crédit réservé est automatiquement restitué.
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-xl border text-sm text-red-300 bg-red-950/40 border-red-500/30">
              {error}
            </div>
          )}

          <div
            className="pt-4 border-t flex items-center justify-between"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="px-4 py-2 rounded-xl text-sm border inline-flex items-center gap-1.5 disabled:opacity-30 cursor-pointer"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
            >
              <ArrowLeft size={15} />
              <span>Précédent</span>
            </button>

            {step < 9 ? (
              <button
                type="button"
                disabled={step === 2 && subject.trim().length < 3}
                onClick={() => setStep((s) => Math.min(9, s + 1))}
                className="px-5 py-2 rounded-xl text-sm font-medium text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                <span>Suivant</span>
                <ArrowRight size={15} />
              </button>
            ) : (
              <button
                type="button"
                disabled={launching || creditsBalance < 1}
                onClick={launchVideoGeneration}
                className="px-6 py-2.5 rounded-xl text-sm font-medium text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
                style={{
                  background: 'linear-gradient(135deg, #7C3AED 0%, #9333EA 100%)',
                  boxShadow: 'var(--shadow-glow)',
                }}
              >
                <Film size={16} />
                <span>
                  {launching ? 'Réservation…' : 'Confirmer et lancer la génération (1 crédit)'}
                </span>
              </button>
            )}
          </div>
        </section>

        {/* Video Generations History */}
        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold">Mes vidéos générées</h2>
          {videos.length === 0 ? (
            <div
              className="p-8 rounded-2xl border text-center text-sm"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-muted)',
              }}
            >
              Aucune vidéo générée pour le moment. Complétez l’assistant ci-dessus pour lancer votre
              première création.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {videos.map((v) => (
                <article
                  key={v.id}
                  className="rounded-2xl border overflow-hidden flex flex-col justify-between"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <div className="aspect-video bg-black/50 flex items-center justify-center relative">
                    {v.status === 'completed' && v.result_url ? (
                      <video
                        src={v.result_url}
                        controls
                        className="w-full h-full object-contain"
                      />
                    ) : v.status === 'processing' ? (
                      <div className="flex flex-col items-center gap-2 text-xs text-violet-300">
                        <Loader2 size={24} className="animate-spin" />
                        <span>Génération NVIDIA Cosmos 3 Nano en cours…</span>
                      </div>
                    ) : (
                      <div className="p-4 text-xs text-red-300 text-center space-y-1">
                        <div className="font-semibold">Génération interrompue (crédit restitué)</div>
                        <div>{v.error_message}</div>
                      </div>
                    )}
                  </div>

                  <div className="p-4 space-y-3">
                    <p className="text-xs line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                      {v.prompt}
                    </p>
                    <div className="flex items-center justify-between text-xs pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                      <span className="capitalize" style={{ color: 'var(--text-muted)' }}>
                        Statut : {v.status} · #{v.id}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {v.result_url && (
                          <a
                            href={v.result_url}
                            download={`nexora-cosmos-${v.id}.mp4`}
                            title="Télécharger la vidéo"
                            className="p-1.5 rounded-lg hover:bg-violet-500/15"
                          >
                            <Download size={15} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleLibrary(v)}
                          title="Enregistrer dans la bibliothèque"
                          className={`p-1.5 rounded-lg hover:bg-violet-500/15 cursor-pointer ${
                            v.in_library ? 'text-violet-400' : ''
                          }`}
                        >
                          <Bookmark size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteVideo(v.id)}
                          title="Supprimer"
                          className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
