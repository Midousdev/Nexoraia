import {
  Activity,
  Ban,
  Coins,
  DatabaseBackup,
  RefreshCw,
  Search,
  ShieldAlert,
  Sliders,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { CreditTransaction } from '../types';

interface AdminUserRow {
  id: number;
  username: string;
  email: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  email_verified: number;
  language: string;
  created_at: string;
  credits_balance: number;
  conversation_count: number;
  generation_count: number;
}

interface OverviewData {
  stats: {
    totalUsers: number;
    activeUsers: number;
    totalConversations: number;
    imagesGenerated: number;
    videosGenerated: number;
    creditsConsumed: number;
    creditsDistributed: number;
  };
  dailyActivity: Array<{ day: string; messages: number }>;
  loginLogs: Array<{
    id: number;
    email: string;
    success: number;
    ip_address: string;
    created_at: string;
  }>;
  adminLogs: Array<{
    id: number;
    action: string;
    details: string;
    admin_name: string;
    created_at: string;
  }>;
  recentErrors: Array<{
    id: number;
    generation_type: string;
    prompt: string;
    error_message: string;
    user_email: string;
    created_at: string;
  }>;
}

type AdminTab = 'overview' | 'users' | 'credits' | 'ai' | 'security';

export function AdminConsole() {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [readiness, setReadiness] = useState<{
    nvidiaNim: boolean;
    nvidiaCosmos: boolean;
    gemini: boolean;
  } | null>(null);

  const [creditUserId, setCreditUserId] = useState<number>(0);
  const [creditMode, setCreditMode] = useState<'add' | 'deduct' | 'set' | 'gift'>('add');
  const [creditAmount, setCreditAmount] = useState<number>(5);
  const [creditReason, setCreditReason] = useState('');

  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  async function loadAll(searchQuery = userSearch) {
    setError('');
    try {
      const [ov, us, tx, st] = await Promise.all([
        apiRequest<OverviewData>('/api/admin/overview'),
        apiRequest<{ users: AdminUserRow[] }>(
          `/api/admin/users?q=${encodeURIComponent(searchQuery)}`
        ),
        apiRequest<{ transactions: CreditTransaction[] }>('/api/admin/credits/transactions'),
        apiRequest<{
          settings: Record<string, string>;
          readiness: { nvidiaNim: boolean; nvidiaCosmos: boolean; gemini: boolean };
        }>('/api/admin/settings'),
      ]);
      setOverview(ov);
      setUsers(us.users);
      if (us.users.length > 0 && creditUserId === 0) {
        setCreditUserId(us.users[0].id);
      }
      setTransactions(tx.transactions);
      setSettings(st.settings);
      setReadiness(st.readiness);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur d’accès administration.');
    }
  }

  useEffect(() => {
    void loadAll('');
  }, []);

  async function handleToggleUserStatus(u: AdminUserRow) {
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    await apiRequest(`/api/admin/users/${u.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    setFeedback(`Compte ${u.email} passé en statut ${nextStatus}.`);
    await loadAll();
  }

  async function handleDeleteUser(u: AdminUserRow) {
    await apiRequest(`/api/admin/users/${u.id}`, { method: 'DELETE' });
    setFeedback(`Compte ${u.email} supprimé.`);
    await loadAll();
  }

  async function handleCreditAdjust(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const res = await apiRequest<{ balanceAfter: number }>('/api/admin/credits/adjust', {
        method: 'POST',
        body: JSON.stringify({
          targetUserId: creditUserId,
          mode: creditMode,
          amount: creditAmount,
          reason: creditReason,
        }),
      });
      setFeedback(`Solde mis à jour : ${res.balanceAfter} crédits vidéo.`);
      setCreditReason('');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur d’ajustement.');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setFeedback('Paramètres globaux de la plateforme mis à jour.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de sauvegarde.');
    }
  }

  async function handleBackup() {
    const res = await apiRequest<{ filename: string }>('/api/admin/backup', {
      method: 'POST',
    });
    setFeedback(`Sauvegarde SQLite créée : ${res.filename}`);
    await loadAll();
  }

  return (
    <div className="h-full overflow-y-auto nexora-scrollbar px-6 py-6 sm:px-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Administration Nexora IA
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Espace privé du propriétaire principal (Ahmed) · Contrôle des utilisateurs, crédits,
              modèles et sécurité.
            </p>
          </div>
          <button
            type="button"
            onClick={handleBackup}
            className="px-4 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-2 cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <DatabaseBackup size={15} className="text-violet-400" />
            <span>Sauvegarder la base SQL</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div
          className="flex flex-wrap items-center gap-1 p-1 rounded-xl border"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          {(
            [
              { id: 'overview', label: 'Statistiques', icon: Activity },
              { id: 'users', label: 'Utilisateurs', icon: Users },
              { id: 'credits', label: 'Crédits vidéo', icon: Coins },
              { id: 'ai', label: 'Gestion de l’IA', icon: Sliders },
              { id: 'security', label: 'Sécurité & Journaux', icon: ShieldAlert },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                  color: active ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                <Icon size={14} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {feedback && (
          <div className="p-3 rounded-xl border text-sm text-violet-200 bg-violet-950/40 border-violet-500/30">
            {feedback}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-xl border text-sm text-red-300 bg-red-950/40 border-red-500/30">
            {error}
          </div>
        )}

        {/* TAB 1: Overview & Stats */}
        {tab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: 'Utilisateurs', val: overview.stats.totalUsers },
                { label: 'Actifs', val: overview.stats.activeUsers },
                { label: 'Conversations', val: overview.stats.totalConversations },
                { label: 'Images', val: overview.stats.imagesGenerated },
                { label: 'Vidéos', val: overview.stats.videosGenerated },
                { label: 'Crédits utilisés', val: overview.stats.creditsConsumed },
                { label: 'Crédits distribués', val: overview.stats.creditsDistributed },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-4 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {stat.label}
                  </div>
                  <div className="font-mono tabular-nums text-xl font-bold mt-1">{stat.val}</div>
                </div>
              ))}
            </div>

            <div
              className="p-5 rounded-2xl border space-y-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <h2 className="font-display text-base font-semibold">
                Activité quotidienne (14 derniers jours)
              </h2>
              {overview.dailyActivity.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Aucune activité de message enregistrée sur la période.
                </p>
              ) : (
                <div className="flex items-end gap-2 h-36 pt-4">
                  {overview.dailyActivity.map((d) => {
                    const max = Math.max(...overview.dailyActivity.map((x) => x.messages), 1);
                    const pct = Math.max(8, Math.round((d.messages / max) * 100));
                    return (
                      <div key={d.day} className="flex-1 flex flex-col items-center gap-1.5">
                        <span className="text-[11px] font-mono tabular-nums">{d.messages}</span>
                        <div
                          className="w-full rounded-t-md"
                          style={{
                            height: `${pct}%`,
                            backgroundColor: 'var(--accent-primary)',
                          }}
                        />
                        <span className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                          {d.day.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Users Management */}
        {tab === 'users' && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadAll(userSearch);
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60"
                />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Rechercher par nom ou adresse e-mail…"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                Rechercher
              </button>
            </form>

            <div
              className="rounded-2xl border overflow-x-auto"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                    <th className="p-3">Utilisateur</th>
                    <th className="p-3">Rôle</th>
                    <th className="p-3">Statut</th>
                    <th className="p-3 text-right">Crédits</th>
                    <th className="p-3 text-right">Conv.</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3">
                        <div className="font-medium">{u.username}</div>
                        <div style={{ color: 'var(--text-muted)' }}>{u.email}</div>
                      </td>
                      <td className="p-3">{u.role === 'admin' ? 'Administrateur' : 'Utilisateur'}</td>
                      <td className="p-3">
                        <span className={u.status === 'suspended' ? 'text-red-400' : 'text-emerald-400'}>
                          {u.status === 'active' ? 'Actif' : 'Suspendu'}
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">{u.credits_balance}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{u.conversation_count}</td>
                      <td className="p-3 text-right">
                        {u.role !== 'admin' && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleUserStatus(u)}
                              title={u.status === 'active' ? 'Suspendre' : 'Réactiver'}
                              className="p-1.5 rounded-lg border cursor-pointer"
                              style={{ borderColor: 'var(--border-hairline)' }}
                            >
                              {u.status === 'active' ? <Ban size={14} /> : <UserCheck size={14} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              title="Supprimer"
                              className="p-1.5 rounded-lg border hover:text-red-400 cursor-pointer"
                              style={{ borderColor: 'var(--border-hairline)' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: Video Credits Control */}
        {tab === 'credits' && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreditAdjust}
              className="rounded-2xl border p-5 space-y-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <h2 className="font-display text-base font-semibold">
                Attribution et ajustement manuel des crédits vidéo
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <select
                  value={creditUserId}
                  onChange={(e) => setCreditUserId(Number(e.target.value))}
                  className="px-3 py-2.5 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.username} ({u.credits_balance} cr.)
                    </option>
                  ))}
                </select>

                <select
                  value={creditMode}
                  onChange={(e) =>
                    setCreditMode(e.target.value as 'add' | 'deduct' | 'set' | 'gift')
                  }
                  className="px-3 py-2.5 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="add">Ajouter des crédits</option>
                  <option value="gift">Offrir des crédits</option>
                  <option value="deduct">Retirer des crédits</option>
                  <option value="set">Définir le solde exact</option>
                </select>

                <input
                  type="number"
                  min={0}
                  value={creditAmount}
                  onChange={(e) => setCreditAmount(Number(e.target.value))}
                  className="px-3 py-2.5 rounded-xl border text-sm font-mono tabular-nums"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />

                <input
                  type="text"
                  value={creditReason}
                  onChange={(e) => setCreditReason(e.target.value)}
                  placeholder="Motif (optionnel)"
                  className="px-3 py-2.5 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl text-sm font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                Appliquer la transaction SQL
              </button>
            </form>

            <div
              className="rounded-2xl border p-5 space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <h3 className="font-display text-base font-semibold">
                Historique global des crédits
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Utilisateur</th>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Description</th>
                      <th className="py-2 text-right">Variation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                    {transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2 pr-3 font-mono tabular-nums">{tx.created_at}</td>
                        <td className="py-2 pr-3">{tx.email || tx.username}</td>
                        <td className="py-2 pr-3">{tx.operation_type}</td>
                        <td className="py-2 pr-3">{tx.description}</td>
                        <td className="py-2 text-right font-mono tabular-nums font-semibold">
                          {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: AI & Platform Parameters */}
        {tab === 'ai' && (
          <div className="space-y-6">
            {readiness && (
              <div
                className="rounded-2xl border p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>API NVIDIA NIM (Nemotron & Image)</div>
                  <div className="font-medium mt-1">
                    {readiness.nvidiaNim ? 'Variable serveur détectée' : 'NVIDIA_API_KEY non définie'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>API NVIDIA Cosmos 3 Nano</div>
                  <div className="font-medium mt-1">
                    {readiness.nvidiaCosmos
                      ? 'Token serveur détecté'
                      : 'NVIDIA_COSMOS_API_KEY / NVIDIA_API_KEY non définie'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Google Gemini (Vision & Recherche Web)</div>
                  <div className="font-medium mt-1">
                    {readiness.gemini ? 'Clé serveur active' : 'Non configurée'}
                  </div>
                </div>
              </div>
            )}

            <form
              onSubmit={handleSaveSettings}
              className="rounded-2xl border p-6 space-y-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <h2 className="font-display text-base font-semibold">
                Paramètres des modèles, quotas et fonctionnalités
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                <div className="space-y-1">
                  <label className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Modèle conversationnel par défaut
                  </label>
                  <select
                    value={settings.default_chat_model || 'nvidia/nemotron-3.5-lightning-30b-a3b'}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, default_chat_model: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="nvidia/nemotron-3.5-lightning-30b-a3b">
                      nvidia/nemotron-3.5-lightning-30b-a3b
                    </option>
                    <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Modèle Image NVIDIA GenAI
                  </label>
                  <select
                    value={settings.image_model || 'black-forest-labs/flux.1-dev'}
                    onChange={(e) => setSettings((s) => ({ ...s, image_model: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="black-forest-labs/flux.1-dev">black-forest-labs/flux.1-dev</option>
                    <option value="stabilityai/stable-diffusion-3-medium">
                      stabilityai/stable-diffusion-3-medium
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Crédits vidéo de bienvenue
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={settings.welcome_credits || '5'}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, welcome_credits: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border text-sm font-mono tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Limite d’import fichier (Mo)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={settings.max_upload_mb || '15'}
                    onChange={(e) => setSettings((s) => ({ ...s, max_upload_mb: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border text-sm font-mono tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Temperature (Nemotron)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={2}
                    value={settings.temperature || '1'}
                    onChange={(e) => setSettings((s) => ({ ...s, temperature: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border text-sm font-mono tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Max Tokens / Reasoning Budget
                  </label>
                  <input
                    type="number"
                    min={1024}
                    max={32768}
                    value={settings.max_tokens || '16384'}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        max_tokens: e.target.value,
                        reasoning_budget: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border text-sm font-mono tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-2 text-xs">
                {(
                  [
                    { key: 'feature_web_search', label: 'Recherche Web' },
                    { key: 'feature_image_gen', label: 'Génération d’images' },
                    { key: 'feature_video_gen', label: 'Génération vidéo' },
                    { key: 'feature_voice_mode', label: 'Mode vocal' },
                  ] as const
                ).map((feat) => {
                  const checked = settings[feat.key] !== 'false';
                  return (
                    <label key={feat.key} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            [feat.key]: e.target.checked ? 'true' : 'false',
                          }))
                        }
                      />
                      <span>{feat.label}</span>
                    </label>
                  );
                })}
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl text-sm font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                Enregistrer la configuration
              </button>
            </form>

            {overview && overview.recentErrors.length > 0 && (
              <div
                className="rounded-2xl border p-5 space-y-3"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <h3 className="font-display text-base font-semibold">Erreurs récentes</h3>
                <div className="space-y-2 text-xs">
                  {overview.recentErrors.map((err) => (
                    <div key={err.id} className="p-3 rounded-xl border border-red-500/20 bg-red-950/20">
                      <div className="font-medium">
                        #{err.id} · {err.generation_type} · {err.user_email} · {err.created_at}
                      </div>
                      <div className="text-red-300 mt-1">{err.error_message}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: Security & Audit Logs */}
        {tab === 'security' && overview && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div
              className="rounded-2xl border p-5 space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">Journal des connexions</h2>
                <button
                  type="button"
                  onClick={() => loadAll()}
                  className="p-1.5 rounded-lg hover:bg-violet-500/15 cursor-pointer"
                >
                  <RefreshCw size={14} />
                </button>
              </div>
              <div className="space-y-2 text-xs max-h-96 overflow-y-auto nexora-scrollbar">
                {overview.loginLogs.map((l) => (
                  <div
                    key={l.id}
                    className="p-2.5 rounded-lg border flex items-center justify-between gap-2"
                    style={{ borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="truncate">
                      <span className={l.success ? 'text-emerald-400' : 'text-red-400'}>
                        {l.success ? 'Succès' : 'Échec'}
                      </span>{' '}
                      · {l.email}
                    </div>
                    <span className="font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {l.created_at}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div
              className="rounded-2xl border p-5 space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <h2 className="font-display text-base font-semibold">Journal des actions administrateur</h2>
              <div className="space-y-2 text-xs max-h-96 overflow-y-auto nexora-scrollbar">
                {overview.adminLogs.map((a) => (
                  <div
                    key={a.id}
                    className="p-2.5 rounded-lg border space-y-0.5"
                    style={{ borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="flex items-center justify-between">
                      <strong>{a.action}</strong>
                      <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                        {a.created_at}
                      </span>
                    </div>
                    <div style={{ color: 'var(--text-secondary)' }}>{a.details}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
