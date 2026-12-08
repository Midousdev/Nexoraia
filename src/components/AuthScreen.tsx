import { ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, UserCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest, setMemoryToken } from '../lib/api';
import type { User } from '../types';
import { NexoraLogo } from './NexoraLogo';

interface AuthScreenProps {
  onAuthenticated: (user: User, token: string, verificationCodeHint?: string) => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'admin-claim';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [adminStatus, setAdminStatus] = useState<{
    adminClaimed: boolean;
    envPasscodeConfigured: boolean;
  } | null>(null);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    apiRequest<{ adminClaimed: boolean; envPasscodeConfigured: boolean }>('/api/auth/admin-status')
      .then(setAdminStatus)
      .catch(() => setAdminStatus(null));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await apiRequest<{ user: User; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setMemoryToken(res.token);
        onAuthenticated(res.user, res.token);
      } else if (mode === 'register') {
        const res = await apiRequest<{
          user: User;
          token: string;
          verificationPreviewCode?: string;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ username, email, password }),
        });
        setMemoryToken(res.token);
        onAuthenticated(res.user, res.token, res.verificationPreviewCode);
      } else if (mode === 'admin-claim') {
        const res = await apiRequest<{ user: User; token: string }>(
          '/api/auth/admin-bootstrap',
          {
            method: 'POST',
            body: JSON.stringify({ email, password, passcode }),
          }
        );
        setMemoryToken(res.token);
        onAuthenticated(res.user, res.token);
      } else if (mode === 'forgot') {
        const res = await apiRequest<{
          ok: boolean;
          message: string;
          resetPreviewCode?: string;
        }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setInfoMsg(
          res.resetPreviewCode
            ? `${res.message} Code généré : ${res.resetPreviewCode}`
            : res.message
        );
        setMode('reset');
      } else if (mode === 'reset') {
        await apiRequest('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, code: resetCode, newPassword }),
        });
        setInfoMsg('Mot de passe réinitialisé avec succès. Vous pouvez vous connecter.');
        setMode('login');
        setPassword('');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="min-h-screen flex flex-col justify-between"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Editorial Showcase */}
        <section
          className="lg:col-span-6 relative overflow-hidden flex flex-col justify-between p-8 lg:p-14 border-b lg:border-b-0 lg:border-r"
          style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-3 z-10">
            <NexoraLogo size={36} />
            <span className="font-display text-xl font-bold tracking-tight whitespace-nowrap">
              Nexora IA
            </span>
          </div>

          <div className="my-10 z-10 space-y-6 max-w-xl">
            <div
              className="relative aspect-video w-full rounded-2xl overflow-hidden border"
              style={{
                borderColor: 'var(--border-hairline)',
                background:
                  'radial-gradient(circle at 30% 25%, rgba(139,92,246,0.28), rgba(15,10,30,0.96))',
              }}
            >
              {!heroImgFailed && (
                <img
                  src="/src/assets/images/nexora_hero_backdrop_1796749697600.jpg"
                  alt="Architecture cristalline violette Nexora IA"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between text-xs text-violet-100/90">
                <span>Nexora IA — L’intelligence artificielle, sans limites.</span>
                <span className="font-mono tabular-nums">06/12/2026</span>
              </div>
            </div>

            <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-balance leading-tight">
              Une plateforme d’intelligence artificielle complète, conversationnelle et multimédia.
            </h1>

            <p className="text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Conversez avec NVIDIA Nemotron 3.5 Lightning, analysez vos documents PDF, Word et Excel,
              créez des visuels haute définition et produisez des vidéos assistées par NVIDIA Cosmos 3 Nano.
            </p>

            <div
              className="pt-4 border-t flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
            >
              <span>Créée par Ahmed</span>
              <span aria-hidden="true">·</span>
              <span>Gardanne (13120), France</span>
              <span aria-hidden="true">·</span>
              <span>Depuis le 06 décembre 2026</span>
            </div>
          </div>

          <div className="text-xs z-10" style={{ color: 'var(--text-muted)' }}>
            Isolation stricte des données et chiffrement des sessions côté serveur.
          </div>
        </section>

        {/* Right Authentication Form */}
        <section className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10 lg:p-14">
          <div className="w-full max-w-md space-y-6">
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold tracking-tight">
                {mode === 'login' && 'Connexion à votre espace'}
                {mode === 'register' && 'Créer un compte Nexora IA'}
                {mode === 'forgot' && 'Mot de passe oublié'}
                {mode === 'reset' && 'Réinitialiser le mot de passe'}
                {mode === 'admin-claim' && 'Initialiser l’administrateur (Ahmed)'}
              </h2>
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                {mode === 'login' && 'Accédez à vos conversations, créations et crédits vidéo.'}
                {mode === 'register' && 'Inscription rapide par adresse e-mail avec crédits vidéo offerts.'}
                {mode === 'forgot' && 'Recevez un code de réinitialisation sécurisé à 6 chiffres.'}
                {mode === 'reset' && 'Saisissez votre code et votre nouveau mot de passe.'}
                {mode === 'admin-claim' &&
                  'Configuration unique du compte propriétaire principal côté serveur.'}
              </p>
            </div>

            {/* Mode Switcher */}
            <div
              className="flex items-center gap-1 p-1 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'text-white' : ''
                }`}
                style={{
                  backgroundColor: mode === 'login' ? 'var(--accent-primary)' : 'transparent',
                  color: mode === 'login' ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                Connexion
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'text-white' : ''
                }`}
                style={{
                  backgroundColor: mode === 'register' ? 'var(--accent-primary)' : 'transparent',
                  color: mode === 'register' ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                Inscription
              </button>
              {adminStatus && !adminStatus.adminClaimed && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('admin-claim');
                    setError('');
                  }}
                  className="py-2 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap"
                  style={{
                    backgroundColor:
                      mode === 'admin-claim' ? 'var(--accent-primary)' : 'transparent',
                    color: mode === 'admin-claim' ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  Admin
                </button>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl border text-sm text-red-300 bg-red-950/40 border-red-500/30"
              >
                {error}
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="p-3.5 rounded-xl border text-sm text-violet-200 bg-violet-950/40 border-violet-500/30"
              >
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Nom ou pseudonyme
                  </label>
                  <div className="relative">
                    <UserCheck
                      size={17}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60"
                    />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={48}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Votre prénom ou pseudo"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Adresse e-mail
                </label>
                <div className="relative">
                  <Mail
                    size={17}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60"
                  />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={mode === 'admin-claim' ? 'ahmed@nexora.fr' : 'nom@exemple.fr'}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>

              {(mode === 'login' || mode === 'register' || mode === 'admin-claim') && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Mot de passe
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setError('');
                        }}
                        className="text-xs hover:underline text-violet-400"
                      >
                        Mot de passe oublié ?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock
                      size={17}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60"
                    />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'login' ? 1 : 8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'login' ? '••••••••' : 'Minimum 8 caractères'}
                      className="w-full pl-10 pr-11 py-2.5 rounded-xl border text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label="Afficher ou masquer le mot de passe"
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 opacity-70 hover:opacity-100"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'admin-claim' && adminStatus?.envPasscodeConfigured && (
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Code serveur NEXORA_ADMIN_PASSCODE
                  </label>
                  <div className="relative">
                    <ShieldCheck
                      size={17}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60"
                    />
                    <input
                      type="password"
                      required
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Code administrateur serveur"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>
              )}

              {mode === 'reset' && (
                <>
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Code à 6 chiffres
                    </label>
                    <div className="relative">
                      <KeyRound
                        size={17}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60"
                      />
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="123456"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-mono tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Nouveau mot de passe
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 caractères"
                      className="w-full px-4 py-2.5 rounded-xl border text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl font-medium text-sm text-white flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                style={{
                  background: 'linear-gradient(135deg, #7C3AED 0%, #9333EA 100%)',
                  boxShadow: 'var(--shadow-glow)',
                }}
              >
                <span>
                  {loading
                    ? 'Traitement en cours…'
                    : mode === 'login'
                      ? 'Se connecter'
                      : mode === 'register'
                        ? 'Créer mon compte'
                        : mode === 'forgot'
                          ? 'Générer le code'
                          : mode === 'reset'
                            ? 'Valider le nouveau mot de passe'
                            : 'Activer le compte administrateur (Ahmed)'}
                </span>
                <ArrowRight size={16} />
              </button>
            </form>

            {(mode === 'forgot' || mode === 'reset') && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className="text-sm text-violet-400 hover:underline"
              >
                Retour à la connexion
              </button>
            )}
          </div>
        </section>
      </main>

      <footer
        className="px-6 py-4 border-t text-xs flex flex-col sm:flex-row items-center justify-between gap-2"
        style={{
          borderColor: 'var(--border-hairline)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-muted)',
        }}
      >
        <div>Nexora IA — Créée par Ahmed à Gardanne, France.</div>
        <div>Depuis le 06 décembre 2026.</div>
      </footer>
    </div>
  );
}
