import type { LanguageCode } from '../types';

export const LANGUAGE_OPTIONS: Array<{ code: LanguageCode; label: string; native: string }> = [
  { code: 'fr', label: 'Français', native: 'Français' },
  { code: 'en', label: 'Anglais', native: 'English' },
  { code: 'ar', label: 'Arabe', native: 'العربية' },
  { code: 'es', label: 'Espagnol', native: 'Español' },
  { code: 'de', label: 'Allemand', native: 'Deutsch' },
  { code: 'it', label: 'Italien', native: 'Italiano' },
  { code: 'pt', label: 'Portugais', native: 'Português' },
];

const DICT: Record<LanguageCode, {
  newChat: string;
  history: string;
  search: string;
  images: string;
  videos: string;
  files: string;
  library: string;
  settings: string;
  account: string;
  admin: string;
  welcomePrefix: string;
  inputPlaceholder: string;
  videoCreditsLabel: string;
  logout: string;
}> = {
  fr: {
    newChat: 'Nouvelle conversation',
    history: 'Historique',
    search: 'Recherche',
    images: 'Génération d’images',
    videos: 'Génération de vidéos',
    files: 'Mes fichiers',
    library: 'Bibliothèque',
    settings: 'Paramètres',
    account: 'Mon compte',
    admin: 'Administration',
    welcomePrefix: 'Bonjour',
    inputPlaceholder: 'Posez une question, déposez un document ou demandez un projet…',
    videoCreditsLabel: 'Mes crédits vidéo',
    logout: 'Déconnexion',
  },
  en: {
    newChat: 'New conversation',
    history: 'History',
    search: 'Search',
    images: 'Image Studio',
    videos: 'Video Studio',
    files: 'My Files',
    library: 'Library',
    settings: 'Settings',
    account: 'My Account',
    admin: 'Administration',
    welcomePrefix: 'Hello',
    inputPlaceholder: 'Ask anything, drop a document, or start a project…',
    videoCreditsLabel: 'My video credits',
    logout: 'Sign out',
  },
  ar: {
    newChat: 'محادثة جديدة',
    history: 'السجل',
    search: 'بحث',
    images: 'توليد الصور',
    videos: 'توليد الفيديو',
    files: 'ملفاتي',
    library: 'المكتبة',
    settings: 'الإعدادات',
    account: 'حسابي',
    admin: 'الإدارة',
    welcomePrefix: 'مرحباً',
    inputPlaceholder: 'اطرح سؤالاً أو أرفق ملفاً أو ابدأ مشروعاً…',
    videoCreditsLabel: 'رصيد الفيديو',
    logout: 'تسجيل الخروج',
  },
  es: {
    newChat: 'Nueva conversación',
    history: 'Historial',
    search: 'Buscar',
    images: 'Generación de imágenes',
    videos: 'Generación de vídeos',
    files: 'Mis archivos',
    library: 'Biblioteca',
    settings: 'Ajustes',
    account: 'Mi cuenta',
    admin: 'Administración',
    welcomePrefix: 'Hola',
    inputPlaceholder: 'Haz una pregunta, adjunta un documento o inicia un proyecto…',
    videoCreditsLabel: 'Mis créditos de vídeo',
    logout: 'Cerrar sesión',
  },
  de: {
    newChat: 'Neues Gespräch',
    history: 'Verlauf',
    search: 'Suche',
    images: 'Bildgenerierung',
    videos: 'Videogenerierung',
    files: 'Meine Dateien',
    library: 'Bibliothek',
    settings: 'Einstellungen',
    account: 'Mein Konto',
    admin: 'Verwaltung',
    welcomePrefix: 'Hallo',
    inputPlaceholder: 'Stelle eine Frage, füge eine Datei hinzu oder starte ein Projekt…',
    videoCreditsLabel: 'Meine Video-Credits',
    logout: 'Abmelden',
  },
  it: {
    newChat: 'Nuova conversazione',
    history: 'Cronologia',
    search: 'Cerca',
    images: 'Generazione immagini',
    videos: 'Generazione video',
    files: 'I miei file',
    library: 'Libreria',
    settings: 'Impostazioni',
    account: 'Il mio account',
    admin: 'Amministrazione',
    welcomePrefix: 'Ciao',
    inputPlaceholder: 'Fai una domanda, allega un documento o inizia un progetto…',
    videoCreditsLabel: 'I miei crediti video',
    logout: 'Disconnetti',
  },
  pt: {
    newChat: 'Nova conversa',
    history: 'Histórico',
    search: 'Pesquisar',
    images: 'Geração de imagens',
    videos: 'Geração de vídeos',
    files: 'Meus arquivos',
    library: 'Biblioteca',
    settings: 'Configurações',
    account: 'Minha conta',
    admin: 'Administração',
    welcomePrefix: 'Olá',
    inputPlaceholder: 'Faça uma pergunta, anexe um arquivo ou inicie um projeto…',
    videoCreditsLabel: 'Meus créditos de vídeo',
    logout: 'Sair',
  },
};

export function t(lang: LanguageCode | string) {
  return DICT[(lang as LanguageCode) || 'fr'] || DICT.fr;
}
