import {
  Bell,
  Bookmark,
  Film,
  FolderOpen,
  History,
  Image as ImageIcon,
  LogOut,
  Menu,
  MessageSquarePlus,
  Search,
  Settings,
  Shield,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AdminConsole } from './components/AdminConsole';
import { AuthScreen } from './components/AuthScreen';
import { ChatWorkspace } from './components/ChatWorkspace';
import { FilesAndLibrary } from './components/FilesAndLibrary';
import { ImageStudio } from './components/ImageStudio';
import { NexoraLogo } from './components/NexoraLogo';
import { OnboardingWizard } from './components/OnboardingWizard';
import { SettingsView } from './components/SettingsView';
import { VideoStudio } from './components/VideoStudio';
import { apiRequest, setMemoryToken } from './lib/api';
import { t } from './lib/i18n';
import type {
  ActiveSection,
  Conversation,
  PublicConfig,
  ThemeChoice,
  User,
  UserFileItem,
} from './types';

function applyThemeToDocument(themeChoice: ThemeChoice) {
  const root = document.documentElement;
  let resolved: 'violet-dark' | 'violet-light' | 'black' = 'violet-dark';

  if (themeChoice === 'auto') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    resolved = prefersDark ? 'violet-dark' : 'violet-light';
  } else {
    resolved = themeChoice;
  }

  root.setAttribute('data-theme', resolved);
  if (resolved === 'violet-light') {
    root.classList.remove('dark');
  } else {
    root.classList.add('dark');
  }
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [creditsBalance, setCreditsBalance] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [verificationHint, setVerificationHint] = useState('');

  const [section, setSection] = useState<ActiveSection>('chat');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Conversation[]>([]);
  const [promptDraft, setPromptDraft] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Shared conversation view state
  const [sharedData, setSharedData] = useState<{
    conversation: { title: string; author_name: string; created_at: string };
    messages: Array<{ id: number; role: string; content: string }>;
  } | null>(null);
  const [sharedError, setSharedError] = useState('');

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiRequest<{ conversations: Conversation[] }>('/api/conversations');
      setConversations(res.conversations);
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const res = await apiRequest<{
        user: User;
        creditsBalance: number;
        unreadNotifications: number;
        config: PublicConfig;
      }>('/api/auth/me');
      setUser(res.user);
      setCreditsBalance(res.creditsBalance);
      setUnreadNotifications(res.unreadNotifications);
      setConfig(res.config);
      applyThemeToDocument(res.user.theme);
      document.documentElement.dir = res.user.language === 'ar' ? 'rtl' : 'ltr';
      await loadConversations();
    } catch {
      setUser(null);
      applyThemeToDocument('violet-dark');
    } finally {
      setBooting(false);
    }
  }, [loadConversations]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareToken = params.get('share');
    if (shareToken) {
      applyThemeToDocument('violet-dark');
      apiRequest<{
        conversation: { title: string; author_name: string; created_at: string };
        messages: Array<{ id: number; role: string; content: string }>;
      }>(`/api/shared/${encodeURIComponent(shareToken)}`)
        .then(setSharedData)
        .catch((err) => setSharedError(err.message))
        .finally(() => setBooting(false));
      return;
    }

    void refreshMe();
  }, [refreshMe]);

  // Listen to OS color scheme when theme is 'auto'
  useEffect(() => {
    if (!user || user.theme !== 'auto') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemeToDocument('auto');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [user]);

  useEffect(() => {
    if (section !== 'search' || !user) return;
    const timer = setTimeout(() => {
      apiRequest<{ conversations: Conversation[] }>(
        `/api/conversations?q=${encodeURIComponent(searchQuery)}`
      )
        .then((res) => setSearchResults(res.conversations))
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, section, user]);

  async function handleLogout() {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setMemoryToken(null);
    setUser(null);
    setActiveConversation(null);
    setConversations([]);
    setSection('chat');
  }

  async function handleDeleteConversation(id: number) {
    await apiRequest(`/api/conversations/${id}`, { method: 'DELETE' });
    setConversations((prev) => prev.filter((c) => c.id !== id));
    setSearchResults((prev) => prev.filter((c) => c.id !== id));
    if (activeConversation?.id === id) {
      setActiveConversation(null);
    }
  }

  function handleAskAiAboutFile(file: UserFileItem) {
    setActiveConversation(null);
    setPromptDraft(
      `Analyse le fichier "${file.filename}" et résume les points essentiels :\n\n${file.extracted_text.slice(0, 6000)}`
    );
    setSection('chat');
  }

  // Public Shared Conversation Viewer
  if (sharedData || sharedError) {
    return (
      <div
        className="min-h-screen flex flex-col justify-between p-6"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <div className="max-w-3xl w-full mx-auto space-y-6">
          <header className="flex items-center justify-between pb-4 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
            <div className="flex items-center gap-3">
              <NexoraLogo size={30} />
              <span className="font-display font-bold">Nexora IA</span>
            </div>
            <a
              href="/"
              className="px-4 py-2 rounded-xl text-xs font-medium text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Ouvrir Nexora IA
            </a>
          </header>

          {sharedError ? (
            <div className="p-6 rounded-2xl border text-sm text-red-300 bg-red-950/30 border-red-500/30">
              {sharedError}
            </div>
          ) : (
            sharedData && (
              <div className="space-y-6">
                <div>
                  <h1 className="font-display text-2xl font-bold">{sharedData.conversation.title}</h1>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                    Conversation partagée par {sharedData.conversation.author_name} ·{' '}
                    {sharedData.conversation.created_at}
                  </p>
                </div>
                <div className="space-y-4">
                  {sharedData.messages.map((m) => (
                    <div
                      key={m.id}
                      className="p-4 rounded-2xl border"
                      style={{
                        backgroundColor:
                          m.role === 'user' ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      <div className="text-xs font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>
                        {m.role === 'user' ? 'Utilisateur' : 'Nexora IA'}
                      </div>
                      <div className="nexora-markdown">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          )}
        </div>
        <footer className="text-center text-xs pt-8" style={{ color: 'var(--text-muted)' }}>
          Nexora IA — Créée par Ahmed à Gardanne, France. Depuis le 06 décembre 2026.
        </footer>
      </div>
    );
  }

  if (booting) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center gap-3"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <NexoraLogo size={42} />
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Chargement de Nexora IA…
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthenticated={(u, token, codeHint) => {
          setMemoryToken(token);
          if (codeHint) setVerificationHint(codeHint);
          setUser(u);
          void refreshMe();
        }}
      />
    );
  }

  if (!user.onboarding_completed) {
    return (
      <OnboardingWizard
        user={user}
        onThemePreview={(theme) => applyThemeToDocument(theme)}
        onComplete={(updated) => {
          setUser(updated);
          applyThemeToDocument(updated.theme);
          document.documentElement.dir = updated.language === 'ar' ? 'rtl' : 'ltr';
          void refreshMe();
        }}
      />
    );
  }

  const labels = t(user.language);

  const navItems: Array<{
    id: ActiveSection;
    label: string;
    icon: React.ComponentType<{ size?: number }>;
    action?: () => void;
  }> = [
    {
      id: 'chat',
      label: labels.newChat,
      icon: MessageSquarePlus,
      action: () => {
        setActiveConversation(null);
        setSection('chat');
      },
    },
    { id: 'history', label: labels.history, icon: History },
    { id: 'search', label: labels.search, icon: Search },
    { id: 'images', label: labels.images, icon: ImageIcon },
    { id: 'videos', label: labels.videos, icon: Film },
    { id: 'files', label: labels.files, icon: FolderOpen },
    { id: 'library', label: labels.library, icon: Bookmark },
    { id: 'settings', label: labels.settings, icon: Settings },
    { id: 'account', label: labels.account, icon: UserIcon },
  ];

  if (user.role === 'admin') {
    navItems.push({ id: 'admin', label: labels.admin, icon: Shield });
  }

  return (
    <div
      className="h-screen flex overflow-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-68 flex flex-col border-r transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center gap-2.5">
            <NexoraLogo size={28} />
            <span className="font-display font-bold text-base tracking-tight whitespace-nowrap">
              Nexora IA
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-1.5 rounded-lg lg:hidden"
            aria-label="Fermer le menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="p-3 space-y-1 overflow-y-auto nexora-scrollbar flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              section === item.id && (item.id !== 'chat' || activeConversation === null);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.action) item.action();
                  else setSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <Icon size={17} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          {/* Recent Conversations Quick Access */}
          {conversations.length > 0 && (
            <div className="pt-4 mt-3 border-t space-y-1" style={{ borderColor: 'var(--border-hairline)' }}>
              <div className="px-3 pb-1 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Conversations récentes
              </div>
              {conversations.slice(0, 8).map((conv) => {
                const isSelected = section === 'chat' && activeConversation?.id === conv.id;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setActiveConversation(conv);
                      setSection('chat');
                      setMobileMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs truncate transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                      color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {conv.title}
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        {/* User Footer & Official Credits */}
        <div
          className="p-3.5 border-t space-y-3"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{user.username}</div>
              <div className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {labels.videoCreditsLabel} : {creditsBalance}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSection('settings');
                  setMobileMenuOpen(false);
                }}
                title="Notifications"
                className="p-1.5 rounded-lg hover:bg-violet-500/15 relative cursor-pointer"
              >
                <Bell size={15} />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-violet-500 text-[9px] text-white flex items-center justify-center font-mono">
                    {unreadNotifications}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title={labels.logout}
                className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>

          <div
            className="px-1 pt-2 border-t text-[11px] leading-snug"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
          >
            <div>Nexora IA — Créée par Ahmed à Gardanne, France.</div>
            <div>Depuis le 06 décembre 2026.</div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header
          className="lg:hidden px-4 py-3 border-b flex items-center justify-between"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Ouvrir le menu"
            className="p-1.5 rounded-lg"
          >
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2">
            <NexoraLogo size={24} />
            <span className="font-display font-bold text-sm">Nexora IA</span>
          </div>
          <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {creditsBalance} cr.
          </span>
        </header>

        <main className="flex-1 min-h-0">
          {section === 'chat' && (
            <ChatWorkspace
              user={user}
              config={config}
              activeConversation={activeConversation}
              creditsBalance={creditsBalance}
              initialPromptDraft={promptDraft}
              onClearDraft={() => setPromptDraft('')}
              onConversationCreated={(conv) => {
                setActiveConversation(conv);
                void loadConversations();
              }}
              onConversationUpdated={() => void loadConversations()}
            />
          )}

          {section === 'history' && (
            <div className="h-full overflow-y-auto nexora-scrollbar px-6 py-6 sm:px-10">
              <div className="max-w-4xl mx-auto space-y-5">
                <div className="flex items-center justify-between">
                  <h1 className="font-display text-2xl font-bold">Historique des conversations</h1>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConversation(null);
                      setSection('chat');
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  >
                    Nouvelle conversation
                  </button>
                </div>

                {conversations.length === 0 ? (
                  <div
                    className="p-8 rounded-2xl border text-center text-sm"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    Aucune conversation enregistrée pour le moment.
                  </div>
                ) : (
                  <div
                    className="rounded-2xl border divide-y overflow-hidden"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    {conversations.map((c) => (
                      <div
                        key={c.id}
                        className="p-4 flex items-center justify-between gap-4"
                        style={{ borderColor: 'var(--border-hairline)' }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConversation(c);
                            setSection('chat');
                          }}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="font-medium text-sm truncate">{c.title}</div>
                          <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {c.model} · Mise à jour {c.updated_at}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConversation(c.id)}
                          title="Supprimer"
                          className="p-2 rounded-lg hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'search' && (
            <div className="h-full overflow-y-auto nexora-scrollbar px-6 py-6 sm:px-10">
              <div className="max-w-4xl mx-auto space-y-5">
                <h1 className="font-display text-2xl font-bold">Rechercher dans l’historique</h1>
                <div className="relative">
                  <Search
                    size={17}
                    className="absolute left-4 top-1/2 -translate-y-1/2 opacity-60"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Mot-clé, sujet, bout de code ou titre…"
                    className="w-full pl-11 pr-4 py-3 rounded-xl border text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="space-y-2.5">
                  {searchResults.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setActiveConversation(c);
                        setSection('chat');
                      }}
                      className="w-full p-4 rounded-xl border text-left hover:border-violet-500/50 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      <div className="font-medium text-sm">{c.title}</div>
                      <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                        {c.model} · {c.updated_at}
                      </div>
                    </button>
                  ))}
                  {searchQuery && searchResults.length === 0 && (
                    <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                      Aucune conversation ne correspond à « {searchQuery} ».
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {section === 'images' && <ImageStudio />}

          {section === 'videos' && (
            <VideoStudio
              creditsBalance={creditsBalance}
              onCreditsChanged={(bal) => setCreditsBalance(bal)}
            />
          )}

          {section === 'files' && (
            <FilesAndLibrary mode="files" onAskAiAboutFile={handleAskAiAboutFile} />
          )}

          {section === 'library' && (
            <FilesAndLibrary mode="library" onAskAiAboutFile={handleAskAiAboutFile} />
          )}

          {(section === 'settings' || section === 'account') && (
            <SettingsView
              user={user}
              creditsBalance={creditsBalance}
              initialTab={section === 'account' ? 'credits' : 'profile'}
              verificationCodeHint={verificationHint}
              onUserUpdated={(updated) => {
                setUser(updated);
                applyThemeToDocument(updated.theme);
                document.documentElement.dir = updated.language === 'ar' ? 'rtl' : 'ltr';
              }}
              onThemePreview={(theme) => applyThemeToDocument(theme)}
              onLoggedOut={handleLogout}
              onNotificationsRead={() => setUnreadNotifications(0)}
            />
          )}

          {section === 'admin' && user.role === 'admin' && <AdminConsole />}
        </main>
      </div>
    </div>
  );
}
