export type ThemeChoice = 'violet-dark' | 'violet-light' | 'black' | 'auto';
export type LanguageCode = 'fr' | 'en' | 'ar' | 'es' | 'de' | 'it' | 'pt';
export type ActiveSection =
  | 'chat'
  | 'history'
  | 'search'
  | 'images'
  | 'videos'
  | 'files'
  | 'library'
  | 'settings'
  | 'account'
  | 'admin';

export interface User {
  id: number;
  username: string;
  email: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  email_verified: number;
  language: LanguageCode;
  theme: ThemeChoice;
  onboarding_completed: number;
  primary_use: string;
  detail_level: 'concise' | 'balanced' | 'detailed';
  memory_notes: string;
  created_at: string;
}

export interface ModelInfo {
  id: string;
  label: string;
  provider: string;
  available: boolean;
  capabilities: string[];
}

export interface PublicConfig {
  features: {
    webSearch: boolean;
    imageGen: boolean;
    videoGen: boolean;
    voiceMode: boolean;
  };
  limits: {
    maxUploadMb: number;
  };
  defaultChatModel: string;
  models: ModelInfo[];
  readiness: {
    nvidiaNim: boolean;
    nvidiaCosmos: boolean;
    gemini: boolean;
  };
}

export interface Conversation {
  id: number;
  title: string;
  model: string;
  is_shared: number;
  share_token: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttachmentItem {
  id?: number;
  filename: string;
  mimeType: string;
  sizeBytes?: number;
  kind: 'image' | 'document' | 'text' | 'spreadsheet';
  extractedText?: string;
  previewDataUrl?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments?: AttachmentItem[];
  rating?: number | null;
  groundingSources?: GroundingSource[];
  created_at: string;
}

export interface CreditTransaction {
  id: number;
  user_id: number;
  amount: number;
  operation_type: string;
  description: string;
  generation_id: number | null;
  status: string;
  created_at: string;
  username?: string;
  email?: string;
}

export interface GenerationItem {
  id: number;
  user_id: number;
  generation_type: 'image' | 'video';
  status: 'pending' | 'processing' | 'completed' | 'failed';
  prompt: string;
  params_json: string;
  result_url: string;
  in_library: number;
  error_message: string;
  created_at: string;
}

export interface UserFileItem {
  id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  extracted_text: string;
  preview_url: string;
  in_library: number;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: 'info' | 'success' | 'error';
  is_read: number;
  created_at: string;
}
