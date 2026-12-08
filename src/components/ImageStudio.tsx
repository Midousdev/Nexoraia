import {
  Bookmark,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { GenerationItem } from '../types';

const FORMATS = [
  { id: '1:1', label: 'Carré (1:1)' },
  { id: '16:9', label: 'Paysage (16:9)' },
  { id: '9:16', label: 'Portrait (9:16)' },
] as const;

const RESOLUTIONS = [
  { id: 'standard', label: 'Standard (768px)' },
  { id: 'hd', label: 'Haute Définition (1024px)' },
  { id: 'ultra', label: 'Ultra (1280px+)' },
] as const;

const STYLES = [
  { id: 'realiste', label: 'Réaliste' },
  { id: 'cinematographique', label: 'Cinématographique' },
  { id: 'anime', label: 'Anime' },
  { id: '3d', label: '3D' },
  { id: 'dessin', label: 'Dessin' },
  { id: 'professionnel', label: 'Professionnel' },
  { id: 'artistique', label: 'Artistique' },
];

export function ImageStudio() {
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '9:16'>('1:1');
  const [resolution, setResolution] = useState<'standard' | 'hd' | 'ultra'>('hd');
  const [style, setStyle] = useState('realiste');
  const [images, setImages] = useState<GenerationItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  async function loadImages() {
    try {
      const res = await apiRequest<{ images: GenerationItem[] }>('/api/images');
      setImages(res.images);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des images.');
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    void loadImages();
  }, []);

  async function handleGenerate(e?: React.FormEvent, overridePrompt?: string) {
    e?.preventDefault();
    const text = (overridePrompt ?? prompt).trim();
    if (!text || generating) return;
    setGenerating(true);
    setError('');
    try {
      await apiRequest('/api/images/generate', {
        method: 'POST',
        body: JSON.stringify({ prompt: text, aspectRatio, resolution, style }),
      });
      if (!overridePrompt) setPrompt('');
      await loadImages();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Échec de la génération d’image.');
    } finally {
      setGenerating(false);
    }
  }

  async function toggleLibrary(item: GenerationItem) {
    const next = !item.in_library;
    await apiRequest(`/api/images/${item.id}/library`, {
      method: 'PATCH',
      body: JSON.stringify({ inLibrary: next }),
    });
    setImages((prev) =>
      prev.map((img) => (img.id === item.id ? { ...img, in_library: next ? 1 : 0 } : img))
    );
  }

  async function deleteImage(id: number) {
    await apiRequest(`/api/images/${id}`, { method: 'DELETE' });
    setImages((prev) => prev.filter((img) => img.id !== id));
  }

  async function copyPrompt(id: number, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <div className="h-full overflow-y-auto nexora-scrollbar px-6 py-6 sm:px-10">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Studio de génération d’images
          </h1>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Moteur visuel dédié (FLUX.1 / Stable Diffusion 3 via NVIDIA GenAI). Décrivez votre
            scène en langage naturel.
          </p>
        </div>

        <form
          onSubmit={(e) => handleGenerate(e)}
          className="rounded-2xl border p-5 space-y-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="space-y-2">
            <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
              Description de l’image
            </label>
            <textarea
              rows={3}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ex : Architecture moderne en verre sombre dans les collines de Provence au coucher du soleil, reflets violets subtils…"
              className="w-full rounded-xl border p-3.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Format
              </label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as '1:1' | '16:9' | '9:16')}
                className="w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Résolution
              </label>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as 'standard' | 'hd' | 'ultra')}
                className="w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {RESOLUTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Style visuel
              </label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {STYLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-xl border text-sm text-red-300 bg-red-950/40 border-red-500/30">
              {error}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={generating || !prompt.trim()}
              className="px-6 py-2.5 rounded-xl text-sm font-medium text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              style={{
                background: 'linear-gradient(135deg, #7C3AED 0%, #9333EA 100%)',
                boxShadow: 'var(--shadow-glow)',
              }}
            >
              <ImageIcon size={16} />
              <span>{generating ? 'Création en cours…' : 'Générer l’image'}</span>
            </button>
          </div>
        </form>

        {/* Image History */}
        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold">Historique des images générées</h2>
          {loadingList ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="aspect-square rounded-2xl animate-pulse"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                />
              ))}
            </div>
          ) : images.length === 0 ? (
            <div
              className="p-8 rounded-2xl border text-center text-sm"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-muted)',
              }}
            >
              Aucune image générée pour le moment. Saisissez une description ci-dessus pour
              commencer.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {images.map((item) => {
                const params = (() => {
                  try {
                    return JSON.parse(item.params_json || '{}');
                  } catch {
                    return {};
                  }
                })();
                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border overflow-hidden flex flex-col justify-between"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <div className="aspect-square bg-black/40 relative overflow-hidden">
                      {item.status === 'completed' && item.result_url ? (
                        <img
                          src={item.result_url}
                          alt={item.prompt}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-4 text-xs text-red-300 text-center">
                          {item.error_message || 'Génération échouée'}
                        </div>
                      )}
                    </div>

                    <div className="p-4 space-y-3">
                      <p className="text-xs line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                        {item.prompt}
                      </p>
                      <div className="text-xs flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                        <span>{params.aspectRatio || '1:1'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{params.style || 'réalisme'}</span>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                        <div className="flex items-center gap-1">
                          {item.result_url && (
                            <a
                              href={item.result_url}
                              download={`nexora-image-${item.id}.png`}
                              title="Télécharger"
                              className="p-1.5 rounded-lg hover:bg-violet-500/15"
                            >
                              <Download size={15} />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => copyPrompt(item.id, item.prompt)}
                            title="Copier le prompt"
                            className="p-1.5 rounded-lg hover:bg-violet-500/15 cursor-pointer"
                          >
                            {copiedId === item.id ? (
                              <Check size={15} className="text-violet-400" />
                            ) : (
                              <Copy size={15} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleGenerate(undefined, item.prompt)}
                            title="Régénérer"
                            className="p-1.5 rounded-lg hover:bg-violet-500/15 cursor-pointer"
                          >
                            <RefreshCw size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleLibrary(item)}
                            title="Enregistrer dans la bibliothèque"
                            className={`p-1.5 rounded-lg hover:bg-violet-500/15 cursor-pointer ${
                              item.in_library ? 'text-violet-400' : ''
                            }`}
                          >
                            <Bookmark size={15} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => deleteImage(item.id)}
                          title="Supprimer"
                          className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
