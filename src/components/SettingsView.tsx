import {
  Bell,
  Check,
  Download,
  Globe,
  History,
  KeyRound,
  Palette,
  Shield,
  Sliders,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { LANGUAGE_OPTIONS } from '../lib/i18n';
import type {
  CreditTransaction,
  LanguageCode,
  NotificationItem,
  ThemeChoice,
  User,
} from '../types';

interface SettingsViewProps {
  user: User;
  creditsBalance: number;
  initialTab?: 'profile' | 'credits';
  verificationCodeHint?: string;
  onUserUpdated: (u: User) => void;
  onThemePreview: (theme: ThemeChoice) => void;
  onLoggedOut: () => void;
  onNotificationsRead: () => void;
}

type SettingsTab =
  | 'profile'
  | 'language'
  | 'appearance'
  | 'privacy'
  | 'security'
  | 'notifications'
  | 'personalization'
  | 'history'
  | 'account';

const TABS: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'profile', label: 'Profil', icon: UserIcon },
  { id: 'language', label: 'Langue', icon: Globe },
  { id: 'appearance', label: 'Apparence', icon: Palette },
  { id: 'personalization', label: 'Personnalisation', icon: Sliders },
  { id: 'security', label: 'Sécurité', icon: Shield },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'history', label: 'Historique & Crédits', icon: History },
  { id: 'privacy', label: 'Confidentialité', icon: KeyRound },
  { id: 'account', label: 'Gestion du compte', icon: Trash2 },
];

export function SettingsView({
  user,
  creditsBalance,
  initialTab = 'profile',
  verificationCodeHint,
  onUserUpdated,
  onThemePreview,
  onLoggedOut,
  onNotificationsRead,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>(
    initialTab === 'credits' ? 'history' : 'profile'
  );
  const [username, setUsername] = useState(user.username);
  const [language, setLanguage] = useState<LanguageCode>(user.language);
  const [theme, setTheme] = useState<ThemeChoice>(user.theme);
  const [primaryUse, setPrimaryUse] = useState(user.primary_use);
  const [detailLevel, setDetailLevel] = useState(user.detail_level);
  const [memoryNotes, setMemoryNotes] = useState(user.memory_notes || '');

  const [verifyCode, setVerifyCode] = useState('');
  const [codeNotice, setCodeNotice] = useState(verificationCodeHint || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (tab === 'notifications') {
      apiRequest<{ notifications: NotificationItem[] }>('/api/notifications')
        .then((res) => {
          setNotifications(res.notifications);
          return apiRequest('/api/notifications/read', { method: 'POST' });
        })
        .then(() => onNotificationsRead())
        .catch(() => {});
    } else if (tab === 'history') {
      apiRequest<{ transactions: CreditTransaction[] }>('/api/credits')
        .then((res) => setTransactions(res.transactions))
        .catch(() => {});
    }
  }, [tab, onNotificationsRead]);

  async function saveProfilePatch(patch: Record<string, unknown>, message: string) {
    setSaving(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await apiRequest<{ user: User }>('/api/user/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onUserUpdated(res.user);
      setStatusMsg(message);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  }

  async function handleVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiRequest('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code: verifyCode }),
      });
      onUserUpdated({ ...user, email_verified: 1 });
      setStatusMsg('Adresse e-mail vérifiée avec succès.');
      setVerifyCode('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Code invalide.');
    }
  }

  async function handleResendCode() {
    const res = await apiRequest<{ verificationPreviewCode?: string }>(
      '/api/auth/resend-verification',
      { method: 'POST' }
    );
    if (res.verificationPreviewCode) {
      setCodeNotice(res.verificationPreviewCode);
    }
    setStatusMsg('Nouveau code de vérification généré.');
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setStatusMsg('Mot de passe mis à jour avec succès.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Échec de modification.');
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiRequest('/api/user/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      onLoggedOut();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de supprimer le compte.');
    }
  }

  return (
    <div className="h-full overflow-y-auto nexora-scrollbar px-6 py-6 sm:px-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Paramètres & Mon compte
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {user.username} · {user.email} · Mes crédits vidéo :{' '}
              <strong className="font-mono tabular-nums">{creditsBalance}</strong>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Categories Navigation */}
          <nav
            className="lg:col-span-4 rounded-2xl border p-2 space-y-1"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            {TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setStatusMsg('');
                    setErrorMsg('');
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer text-left"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Category Content */}
          <section
            className="lg:col-span-8 rounded-2xl border p-6 space-y-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            {statusMsg && (
              <div className="p-3 rounded-xl border text-sm text-violet-200 bg-violet-950/40 border-violet-500/30">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div className="p-3 rounded-xl border text-sm text-red-300 bg-red-950/40 border-red-500/30">
                {errorMsg}
              </div>
            )}

            {tab === 'profile' && (
              <div className="space-y-4">
                <h2 className="font-display text-lg font-semibold">Profil utilisateur</h2>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Nom ou pseudonyme
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border text-sm focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Adresse e-mail
                  </label>
                  <div className="text-sm font-mono">{user.email}</div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Statut : {user.email_verified ? 'Adresse vérifiée' : 'En attente de vérification'} · Rôle :{' '}
                    {user.role === 'admin' ? 'Administrateur principal' : 'Utilisateur'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveProfilePatch({ username }, 'Profil mis à jour.')}
                  className="px-5 py-2.5 rounded-xl text-sm font-medium text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Enregistrer le profil
                </button>
              </div>
            )}

            {tab === 'language' && (
              <div className="space-y-4">
                <h2 className="font-display text-lg font-semibold">Langue de l’interface et de l’IA</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {LANGUAGE_OPTIONS.map((opt) => {
                    const active = language === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => {
                          setLanguage(opt.code);
                          void saveProfilePatch({ language: opt.code }, `Langue définie sur ${opt.label}.`);
                        }}
                        className="flex items-center justify-between p-3.5 rounded-xl border text-sm cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                          borderColor: active ? 'var(--accent-primary)' : 'var(--border-hairline)',
                        }}
                      >
                        <span>{opt.label} ({opt.native})</span>
                        {active && <Check size={16} className="text-violet-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'appearance' && (
              <div className="space-y-4">
                <h2 className="font-display text-lg font-semibold">Apparence</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      { id: 'violet-dark', label: 'Violet sombre' },
                      { id: 'violet-light', label: 'Violet clair' },
                      { id: 'black', label: 'Noir' },
                      { id: 'auto', label: 'Automatique' },
                    ] as const
                  ).map((opt) => {
                    const active = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTheme(opt.id);
                          onThemePreview(opt.id);
                          void saveProfilePatch({ theme: opt.id }, `Thème « ${opt.label} » appliqué.`);
                        }}
                        className="p-4 rounded-xl border text-left text-sm font-medium flex items-center justify-between cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                          borderColor: active ? 'var(--accent-primary)' : 'var(--border-hairline)',
                        }}
                      >
                        <span>{opt.label}</span>
                        {active && <Check size={16} className="text-violet-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'personalization' && (
              <div className="space-y-4">
                <h2 className="font-display text-lg font-semibold">Personnalisation & Mémoire IA</h2>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Utilisation principale
                  </label>
                  <input
                    type="text"
                    value={primaryUse}
                    onChange={(e) => setPrimaryUse(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Niveau de détail des réponses
                  </label>
                  <select
                    value={detailLevel}
                    onChange={(e) =>
                      setDetailLevel(e.target.value as 'concise' | 'balanced' | 'detailed')
                    }
                    className="w-full px-4 py-2.5 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="concise">Concis et direct</option>
                    <option value="balanced">Équilibré</option>
                    <option value="detailed">Détaillé et pédagogique</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Mémoire utilisateur configurable (informations retenues par Nexora IA)
                  </label>
                  <textarea
                    rows={4}
                    value={memoryNotes}
                    onChange={(e) => setMemoryNotes(e.target.value)}
                    placeholder="Ex : Je développe en TypeScript/React, j’habite près de Gardanne, je préfère des exemples concrets."
                    className="w-full px-4 py-2.5 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    saveProfilePatch(
                      { primaryUse, detailLevel, memoryNotes },
                      'Préférences et mémoire enregistrées.'
                    )
                  }
                  className="px-5 py-2.5 rounded-xl text-sm font-medium text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Sauvegarder
                </button>
              </div>
            )}

            {tab === 'security' && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <h2 className="font-display text-lg font-semibold">Vérification de l’adresse e-mail</h2>
                  {user.email_verified ? (
                    <div className="text-sm text-violet-300">
                      Votre adresse e-mail ({user.email}) est vérifiée.
                    </div>
                  ) : (
                    <form onSubmit={handleVerifyEmail} className="space-y-3">
                      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        Saisissez votre code de vérification à 6 chiffres.
                        {codeNotice && (
                          <span className="ml-2 font-mono text-violet-300">
                            (Code : {codeNotice})
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          maxLength={6}
                          required
                          value={verifyCode}
                          onChange={(e) => setVerifyCode(e.target.value)}
                          placeholder="123456"
                          className="px-4 py-2 rounded-xl border text-sm font-mono tabular-nums"
                          style={{
                            backgroundColor: 'var(--bg-input)',
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--text-primary)',
                          }}
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-xl text-sm font-medium text-white cursor-pointer"
                          style={{ backgroundColor: 'var(--accent-primary)' }}
                        >
                          Vérifier
                        </button>
                        <button
                          type="button"
                          onClick={handleResendCode}
                          className="px-4 py-2 rounded-xl text-sm border cursor-pointer"
                          style={{ borderColor: 'var(--border-hairline)' }}
                        >
                          Renvoyer le code
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                <form onSubmit={handleChangePassword} className="space-y-3 pt-4 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                  <h3 className="font-display text-base font-semibold">Modifier le mot de passe</h3>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Mot de passe actuel"
                    className="w-full px-4 py-2.5 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Nouveau mot de passe (8+ caractères)"
                    className="w-full px-4 py-2.5 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl text-sm font-medium text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  >
                    Mettre à jour le mot de passe
                  </button>
                </form>
              </div>
            )}

            {tab === 'notifications' && (
              <div className="space-y-4">
                <h2 className="font-display text-lg font-semibold">Notifications</h2>
                {notifications.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    Aucune notification récente.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className="p-3.5 rounded-xl border space-y-1"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-hairline)',
                        }}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <strong className="text-sm">{n.title}</strong>
                          <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                            {n.created_at}
                          </span>
                        </div>
                        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {n.message}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'history' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold">
                    Crédits vidéo & historique des opérations
                  </h2>
                  <span className="font-mono tabular-nums text-sm">
                    Mes crédits vidéo : <strong className="text-violet-400">{creditsBalance}</strong>
                  </span>
                </div>
                {transactions.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    Aucune opération enregistrée.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b text-left" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Opération</th>
                          <th className="py-2 pr-3">Détails</th>
                          <th className="py-2 text-right">Crédits</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                        {transactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-2.5 pr-3 font-mono tabular-nums">{tx.created_at}</td>
                            <td className="py-2.5 pr-3">{tx.operation_type}</td>
                            <td className="py-2.5 pr-3">{tx.description}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                              {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {tab === 'privacy' && (
              <div className="space-y-4">
                <h2 className="font-display text-lg font-semibold">Confidentialité et isolation</h2>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  Vos conversations, fichiers importés, images et vidéos sont strictement isolés par
                  identifiant de compte côté serveur. Aucun autre utilisateur ne peut accéder à vos
                  données privées. Les clés d’API et secrets restent exclusivement sur le serveur.
                </p>
                <a
                  href="/api/user/export"
                  download
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <Download size={16} />
                  <span>Exporter toutes mes données (JSON)</span>
                </a>
              </div>
            )}

            {tab === 'account' && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <h2 className="font-display text-lg font-semibold">Exportation des données</h2>
                  <a
                    href="/api/user/export"
                    download
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-sm"
                    style={{ borderColor: 'var(--border-hairline)' }}
                  >
                    <Download size={15} />
                    <span>Télécharger mon archive JSON</span>
                  </a>
                </div>

                <form
                  onSubmit={handleDeleteAccount}
                  className="space-y-3 pt-4 border-t"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <h3 className="font-display text-base font-semibold text-red-400">
                    Supprimer définitivement mon compte
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Cette action efface définitivement vos conversations, fichiers et créations.
                  </p>
                  <input
                    type="password"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Confirmez votre mot de passe"
                    className="w-full px-4 py-2.5 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl text-sm font-medium text-white bg-red-600 hover:bg-red-700 cursor-pointer"
                  >
                    Supprimer le compte
                  </button>
                </form>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
