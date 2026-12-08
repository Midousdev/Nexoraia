import {
  Bookmark,
  FileText,
  MessageSquare,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { GenerationItem, UserFileItem } from '../types';

interface FilesAndLibraryProps {
  mode: 'files' | 'library';
  onAskAiAboutFile: (file: UserFileItem) => void;
}

export function FilesAndLibrary({ mode, onAskAiAboutFile }: FilesAndLibraryProps) {
  const [files, setFiles] = useState<UserFileItem[]>([]);
  const [images, setImages] = useState<GenerationItem[]>([]);
  const [videos, setVideos] = useState<GenerationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [selectedTextPreview, setSelectedTextPreview] = useState<UserFileItem | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [filesRes, imgsRes, vidsRes] = await Promise.all([
        apiRequest<{ files: UserFileItem[] }>('/api/files'),
        apiRequest<{ images: GenerationItem[] }>('/api/images'),
        apiRequest<{ videos: GenerationItem[] }>('/api/videos'),
      ]);
      setFiles(filesRes.files);
      setImages(imgsRes.images.filter((i) => i.in_library === 1 && i.status === 'completed'));
      setVideos(vidsRes.videos.filter((v) => v.in_library === 1 && v.status === 'completed'));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [mode]);

  async function handleUpload(fileList: FileList | null) {
    if (!fileList?.length) return;
    setUploading(true);
    setError('');
    try {
      for (const f of Array.from(fileList)) {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Lecture échouée'));
          reader.readAsDataURL(f);
        });
        await apiRequest('/api/files/upload', {
          method: 'POST',
          body: JSON.stringify({
            filename: f.name,
            mimeType: f.type,
            base64Data,
            saveToLibrary: mode === 'library',
          }),
        });
      }
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Échec de l’import.');
    } finally {
      setUploading(false);
    }
  }

  async function toggleFileLibrary(file: UserFileItem) {
    const next = !file.in_library;
    await apiRequest(`/api/files/${file.id}/library`, {
      method: 'PATCH',
      body: JSON.stringify({ inLibrary: next }),
    });
    setFiles((prev) =>
      prev.map((f) => (f.id === file.id ? { ...f, in_library: next ? 1 : 0 } : f))
    );
  }

  async function deleteFile(id: number) {
    await apiRequest(`/api/files/${id}`, { method: 'DELETE' });
    setFiles((prev) => prev.filter((f) => f.id !== id));
    if (selectedTextPreview?.id === id) setSelectedTextPreview(null);
  }

  const displayedFiles = mode === 'library' ? files.filter((f) => f.in_library === 1) : files;

  return (
    <div className="h-full overflow-y-auto nexora-scrollbar px-6 py-6 sm:px-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold tracking-tight">
              {mode === 'files' ? 'Mes fichiers' : 'Bibliothèque personnelle'}
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {mode === 'files'
                ? 'Importez vos documents, tableurs, images et fichiers code pour extraction automatique et analyse.'
                : 'Retrouvez vos documents, images et vidéos sauvegardés dans votre bibliothèque.'}
            </p>
          </div>

          <label
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-white inline-flex items-center gap-2 cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <Upload size={16} />
            <span>{uploading ? 'Importation…' : 'Importer des fichiers'}</span>
            <input
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.docx,.xlsx,.xls,.csv,.txt,.json,.md,.html,.htm,.ts,.tsx,.js,.py,.css,.sql"
              className="hidden"
              onChange={(e) => {
                void handleUpload(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-xl border text-sm text-red-300 bg-red-950/40 border-red-500/30">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-16 rounded-xl animate-pulse"
                style={{ backgroundColor: 'var(--bg-surface)' }}
              />
            ))}
          </div>
        ) : (
          <>
            {/* Files Table / Grid */}
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold">Documents & fichiers</h2>
              {displayedFiles.length === 0 ? (
                <div
                  className="p-8 rounded-2xl border text-center text-sm"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-muted)',
                  }}
                >
                  Aucun fichier enregistré ici pour le moment.
                </div>
              ) : (
                <div
                  className="rounded-2xl border divide-y overflow-hidden"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  {displayedFiles.map((f) => (
                    <div
                      key={f.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{ borderColor: 'var(--border-hairline)' }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {f.preview_url ? (
                          <img
                            src={f.preview_url}
                            alt={f.filename}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover shrink-0"
                          />
                        ) : (
                          <div
                            className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
                            style={{ backgroundColor: 'var(--bg-elevated)' }}
                          >
                            <FileText size={18} className="text-violet-400" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate">{f.filename}</div>
                          <div className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {(f.size_bytes / 1024).toFixed(1)} Ko · {f.mime_type}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedTextPreview(f)}
                          className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                          style={{ borderColor: 'var(--border-hairline)' }}
                        >
                          Texte extrait
                        </button>
                        <button
                          type="button"
                          onClick={() => onAskAiAboutFile(f)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
                          style={{ backgroundColor: 'var(--accent-primary)' }}
                        >
                          <MessageSquare size={13} />
                          <span>Analyser</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFileLibrary(f)}
                          title="Bibliothèque"
                          className={`p-1.5 rounded-lg hover:bg-violet-500/15 cursor-pointer ${
                            f.in_library ? 'text-violet-400' : ''
                          }`}
                        >
                          <Bookmark size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteFile(f.id)}
                          title="Supprimer"
                          className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Saved Images & Videos in Library Mode */}
            {mode === 'library' && (images.length > 0 || videos.length > 0) && (
              <section className="space-y-4 pt-2">
                <h2 className="font-display text-base font-semibold">Médias sauvegardés</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {images.map((img) => (
                    <div
                      key={`lib-img-${img.id}`}
                      className="rounded-xl border overflow-hidden"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      <img
                        src={img.result_url}
                        alt={img.prompt}
                        referrerPolicy="no-referrer"
                        className="aspect-square w-full object-cover"
                      />
                      <div className="p-3 text-xs line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                        {img.prompt}
                      </div>
                    </div>
                  ))}
                  {videos.map((vid) => (
                    <div
                      key={`lib-vid-${vid.id}`}
                      className="rounded-xl border overflow-hidden"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      <video src={vid.result_url} controls className="aspect-video w-full object-contain bg-black" />
                      <div className="p-3 text-xs line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                        {vid.prompt}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* Text Extraction Modal */}
        {selectedTextPreview && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
            <div
              className="w-full max-w-2xl rounded-2xl border p-6 space-y-4 max-h-[80vh] flex flex-col"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div className="flex items-center justify-between gap-4">
                <h3 className="font-display font-semibold text-base truncate">
                  Contenu extrait : {selectedTextPreview.filename}
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedTextPreview(null)}
                  className="text-xs px-3 py-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  Fermer
                </button>
              </div>
              <pre
                className="flex-1 overflow-y-auto nexora-scrollbar p-4 rounded-xl text-xs whitespace-pre-wrap border"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                {selectedTextPreview.extracted_text || 'Aucun texte brut extrait.'}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
