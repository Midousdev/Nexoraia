import { ArrowLeft, ArrowRight, Check, FileText, Image as ImageIcon, MessageSquare, Sparkles, Video } from 'lucide-react';
import { useState } from 'react';
import { apiRequest } from '../lib/api';
import { LANGUAGE_OPTIONS } from '../lib/i18n';
import type { LanguageCode, ThemeChoice, User } from '../types';
import { NexoraLogo } from './NexoraLogo';

interface OnboardingWizardProps {
  user: User;
  onThemePreview: (theme: ThemeChoice) => void;
  onComplete: (updatedUser: User) => void;
}

const THEME_OPTIONS: Array<{ id: ThemeChoice; label: string; desc: string; swatch: string }> = [
  { id: 'violet-dark', label: 'Violet sombre', desc: 'Obsidienne et reflets améthyste', swatch: '#090712' },
  { id: 'violet-light', label: 'Violet clair', desc: 'Surface claire et contrastes nets', swatch: '#FAF8FF' },
  { id: 'black', label: 'Noir', desc: 'Noir pur haute concentration', swatch: '#050507' },
  { id: 'auto', label: 'Automatique', desc: 'Suit le réglage de votre appareil', swatch: 'linear-gradient(135deg,#090712 50%,#FAF8FF 50%)' },
];

const USAGE_OPTIONS = [
  'Programmation & développement',
  'Études, devoirs & recherche',
  'Création de contenu & marketing',
  'Analyse de documents & bureautique',
  'Usage personnel polyvalent',
];

export function OnboardingWizard({ user, onThemePreview, onComplete }: OnboardingWizardProps) {
  const [step, setStep] = useState(1);
  const [language, setLanguage] = useState<LanguageCode>(user.language || 'fr');
  const [theme, setTheme] = useState<ThemeChoice>(user.theme || 'violet-dark');
  const [username, setUsername] = useState(user.username);
  const [primaryUse, setPrimaryUse] = useState(user.primary_use || USAGE_OPTIONS[0]);
  const [detailLevel, setDetailLevel] = useState<'concise' | 'balanced' | 'detailed'>(
    user.detail_level || 'balanced'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [emblemFailed, setEmblemFailed] = useState(false);

  async function finishOnboarding() {
    setSaving(true);
    setError('');
    try {
      const res = await apiRequest<{ user: User }>('/api/user/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          language,
          theme,
          username,
          primaryUse,
          detailLevel,
        }),
      });
      onComplete(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="min-h-screen flex flex-col justify-between p-6 sm:p-10"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <header className="max-w-3xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-3">
          <NexoraLogo size={32} />
          <span className="font-display font-bold text-lg">Nexora IA</span>
        </div>
        <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
          Étape {step} / 6
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center py-8">
        <div
          className="w-full max-w-2xl rounded-2xl border p-6 sm:p-10 space-y-6"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          {/* Progress Bar */}
          <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-elevated)' }}>
            <div
              className="h-full transition-all duration-300 rounded-full"
              style={{
                width: `${(step / 6) * 100}%`,
                background: 'linear-gradient(90deg, #7C3AED 0%, #A855F7 100%)',
              }}
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl border text-sm text-red-300 bg-red-950/40 border-red-500/30">
              {error}
            </div>
          )}

          {/* Step 1: Welcome */}
          {step === 1 && (
            <div className="space-y-6 text-center py-4">
              <div
                className="w-24 h-24 mx-auto rounded-2xl overflow-hidden border"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'radial-gradient(circle, rgba(139,92,246,0.35), transparent)',
                }}
              >
                {!emblemFailed && (
                  <img
                    src="/src/assets/images/nexora_studio_emblem_1796749696940.jpg"
                    alt="Emblème Nexora IA"
                    referrerPolicy="no-referrer"
                    onError={() => setEmblemFailed(true)}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="space-y-3">
                <h1 className="font-display text-3xl font-bold tracking-tight">
                  Bienvenue sur Nexora IA
                </h1>
                <p className="text-base max-w-lg mx-auto" style={{ color: 'var(--text-secondary)' }}>
                  Configurons votre espace personnel en quelques instants afin d’adapter la langue,
                  l’apparence et le style de réponse à vos besoins.
                </p>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Nexora IA — L’intelligence artificielle, sans limites.
              </p>
            </div>
          )}

          {/* Step 2: Language */}
          {step === 2 && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl font-bold">Choisissez votre langue</h2>
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                L’interface et les réponses s’adapteront automatiquement à votre préférence.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = language === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setLanguage(opt.code)}
                      className="flex items-center justify-between p-4 rounded-xl border text-left transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                        borderColor: active ? 'var(--accent-primary)' : 'var(--border-hairline)',
                      }}
                    >
                      <div>
                        <div className="font-medium text-sm">{opt.label}</div>
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {opt.native}
                        </div>
                      </div>
                      {active && <Check size={17} className="text-violet-400" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 3: Theme */}
          {step === 3 && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl font-bold">Choisissez votre thème</h2>
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Prévisualisez instantanément les ambiances disponibles.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {THEME_OPTIONS.map((opt) => {
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTheme(opt.id);
                        onThemePreview(opt.id);
                      }}
                      className="flex items-center gap-3.5 p-4 rounded-xl border text-left transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                        borderColor: active ? 'var(--accent-primary)' : 'var(--border-hairline)',
                      }}
                    >
                      <span
                        className="w-9 h-9 rounded-lg border shrink-0"
                        style={{
                          background: opt.swatch,
                          borderColor: 'var(--border-strong)',
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-sm">{opt.label}</div>
                        <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                          {opt.desc}
                        </div>
                      </div>
                      {active && <Check size={17} className="text-violet-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 4: Personalization */}
          {step === 4 && (
            <div className="space-y-5">
              <h2 className="font-display text-2xl font-bold">Personnalisation</h2>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Nom ou pseudonyme
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Utilisation principale de l’IA
                </label>
                <div className="flex flex-wrap gap-2">
                  {USAGE_OPTIONS.map((useOpt) => {
                    const active = primaryUse === useOpt;
                    return (
                      <button
                        key={useOpt}
                        type="button"
                        onClick={() => setPrimaryUse(useOpt)}
                        className="px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                          borderColor: active ? 'var(--accent-primary)' : 'var(--border-hairline)',
                          color: active ? '#ffffff' : 'var(--text-secondary)',
                        }}
                      >
                        {useOpt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Niveau de détail des réponses
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'concise', label: 'Concis' },
                      { id: 'balanced', label: 'Équilibré' },
                      { id: 'detailed', label: 'Détaillé' },
                    ] as const
                  ).map((lvl) => {
                    const active = detailLevel === lvl.id;
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => setDetailLevel(lvl.id)}
                        className="py-2.5 px-3 rounded-xl border text-sm font-medium transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                          borderColor: active ? 'var(--accent-primary)' : 'var(--border-hairline)',
                        }}
                      >
                        {lvl.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Step 5: Feature tour */}
          {step === 5 && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl font-bold">Ce que vous pouvez faire avec Nexora IA</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-4 rounded-xl border space-y-1.5" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}>
                  <MessageSquare size={18} className="text-violet-400" />
                  <div className="font-medium text-sm">Assistant NVIDIA Nemotron</div>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Réponses en streaming, code, devoirs, traductions et recherche web activable.
                  </p>
                </div>
                <div className="p-4 rounded-xl border space-y-1.5" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}>
                  <FileText size={18} className="text-violet-400" />
                  <div className="font-medium text-sm">Analyse de fichiers complète</div>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Glissez-déposez images, PDF, Word, Excel, CSV, JSON et code source.
                  </p>
                </div>
                <div className="p-4 rounded-xl border space-y-1.5" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}>
                  <ImageIcon size={18} className="text-violet-400" />
                  <div className="font-medium text-sm">Studio d’images spécialisé</div>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Formats carré, paysage et portrait avec styles réalistes, 3D, anime ou artistiques.
                  </p>
                </div>
                <div className="p-4 rounded-xl border space-y-1.5" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}>
                  <Video size={18} className="text-violet-400" />
                  <div className="font-medium text-sm">Studio Vidéo Cosmos 3 Nano</div>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Assistant guidé étape par étape avec gestion transparente de vos crédits vidéo.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Step 6: Ready */}
          {step === 6 && (
            <div className="space-y-5 text-center py-6">
              <div className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center bg-violet-600/20 border border-violet-500/40">
                <Sparkles size={26} className="text-violet-400" />
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold">
                  Tout est prêt, {username || user.username}
                </h2>
                <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--text-secondary)' }}>
                  Vos préférences seront enregistrées dans votre compte et modifiables à tout moment
                  dans les paramètres.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={finishOnboarding}
                className="px-7 py-3.5 rounded-xl font-medium text-sm text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                style={{
                  background: 'linear-gradient(135deg, #7C3AED 0%, #9333EA 100%)',
                  boxShadow: 'var(--shadow-glow)',
                }}
              >
                <span>{saving ? 'Enregistrement…' : 'Commencer à utiliser Nexora IA'}</span>
                <ArrowRight size={17} />
              </button>
            </div>
          )}

          {/* Navigation Footer */}
          <div
            className="pt-4 border-t flex items-center justify-between"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-1.5 border disabled:opacity-30 cursor-pointer"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              <ArrowLeft size={15} />
              <span>Précédent</span>
            </button>

            {step < 6 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(6, s + 1))}
                className="px-5 py-2 rounded-xl text-sm font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                <span>Suivant</span>
                <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
      </main>

      <footer className="text-center text-xs" style={{ color: 'var(--text-muted)' }}>
        Nexora IA — Créée par Ahmed à Gardanne, France. Depuis le 06 décembre 2026.
      </footer>
    </div>
  );
}
