import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const MEDIA_IMAGES_DIR = path.join(DATA_DIR, 'media', 'images');
const MEDIA_VIDEOS_DIR = path.join(DATA_DIR, 'media', 'videos');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(MEDIA_IMAGES_DIR, { recursive: true });
fs.mkdirSync(MEDIA_VIDEOS_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'nexora.db');
export const IMAGES_DIR = MEDIA_IMAGES_DIR;
export const VIDEOS_DIR = MEDIA_VIDEOS_DIR;
export const BACKUP_DIR = BACKUPS_DIR;

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    email_verified INTEGER NOT NULL DEFAULT 0,
    language TEXT NOT NULL DEFAULT 'fr',
    theme TEXT NOT NULL DEFAULT 'violet-dark',
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
    onboarding_completed INTEGER NOT NULL DEFAULT 0,
    primary_use TEXT NOT NULL DEFAULT '',
    detail_level TEXT NOT NULL DEFAULT 'balanced',
    memory_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Nouvelle conversation',
    model TEXT NOT NULL DEFAULT 'nvidia/nemotron-3.5-lightning-30b-a3b',
    is_shared INTEGER NOT NULL DEFAULT 0,
    share_token TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    attachments TEXT NOT NULL DEFAULT '[]',
    rating INTEGER DEFAULT NULL,
    grounding_sources TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS video_credits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    balance INTEGER NOT NULL DEFAULT 0 CHECK(balance >= 0),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS credit_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    operation_type TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    generation_id INTEGER REFERENCES generations(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'completed',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS generations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    generation_type TEXT NOT NULL CHECK(generation_type IN ('image', 'video')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'processing', 'completed', 'failed')),
    prompt TEXT NOT NULL,
    params_json TEXT NOT NULL DEFAULT '{}',
    result_url TEXT NOT NULL DEFAULT '',
    in_library INTEGER NOT NULL DEFAULT 0,
    error_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS admin_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    extracted_text TEXT NOT NULL DEFAULT '',
    preview_url TEXT NOT NULL DEFAULT '',
    in_library INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'info',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS login_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    email TEXT NOT NULL,
    success INTEGER NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS auth_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK(purpose IN ('verify_email', 'reset_password')),
    expires_at TEXT NOT NULL,
    used_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id ASC);
  CREATE INDEX IF NOT EXISTS idx_credit_tx_user ON credit_transactions(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_generations_user ON generations(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_user_files_user ON user_files(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
`);

const DEFAULT_SETTINGS: Record<string, string> = {
  welcome_credits: '5',
  max_upload_mb: '15',
  default_chat_model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  temperature: '1',
  top_p: '0.95',
  max_tokens: '16384',
  reasoning_budget: '16384',
  enable_thinking: 'true',
  feature_web_search: 'true',
  feature_image_gen: 'true',
  feature_video_gen: 'true',
  feature_voice_mode: 'true',
  image_model: 'black-forest-labs/flux.1-dev',
  video_endpoint: 'https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano',
};

const insertSettingStmt = db.prepare(
  'INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)'
);
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  insertSettingStmt.run(k, v);
}

export function getSetting(key: string, fallback = ''): string {
  const row = db
    .prepare('SELECT value FROM system_settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row?.value ?? fallback;
}

export function getAllSettings(): Record<string, string> {
  const rows = db
    .prepare('SELECT key, value FROM system_settings')
    .all() as Array<{ key: string; value: string }>;
  const out: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    out[r.key] = r.value;
  }
  return out;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
}

export const createUserWithCreditsTx = db.transaction(
  (params: {
    username: string;
    email: string;
    passwordHash: string;
    role: 'user' | 'admin';
    emailVerified: boolean;
    onboardingCompleted: boolean;
  }): number => {
    const welcomeCredits = Math.max(0, parseInt(getSetting('welcome_credits', '5'), 10) || 5);
    const info = db
      .prepare(
        `INSERT INTO users (username, email, password_hash, email_verified, role, onboarding_completed)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.username,
        params.email.toLowerCase().trim(),
        params.passwordHash,
        params.emailVerified ? 1 : 0,
        params.role,
        params.onboardingCompleted ? 1 : 0
      );
    const userId = Number(info.lastInsertRowid);

    db.prepare(
      `INSERT INTO video_credits (user_id, balance) VALUES (?, ?)`
    ).run(userId, welcomeCredits);

    if (welcomeCredits > 0) {
      db.prepare(
        `INSERT INTO credit_transactions (user_id, amount, operation_type, description, status)
         VALUES (?, ?, 'welcome_bonus', ?, 'completed')`
      ).run(userId, welcomeCredits, `Crédits de bienvenue (+${welcomeCredits})`);
    }

    db.prepare(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES (?, ?, ?, 'success')`
    ).run(
      userId,
      'Bienvenue sur Nexora IA',
      `Votre espace est prêt avec ${welcomeCredits} crédit(s) vidéo offerts.`
    );

    return userId;
  }
);

export const reserveVideoCreditTx = db.transaction(
  (userId: number, generationId: number, description: string): { balanceAfter: number } => {
    const existing = db
      .prepare(
        `SELECT id FROM credit_transactions
         WHERE generation_id = ? AND operation_type = 'reserve'`
      )
      .get(generationId) as { id: number } | undefined;

    if (existing) {
      throw new Error('DOUBLE_DEBIT_PREVENTED');
    }

    const row = db
      .prepare('SELECT balance FROM video_credits WHERE user_id = ?')
      .get(userId) as { balance: number } | undefined;

    const currentBalance = row?.balance ?? 0;
    if (currentBalance < 1) {
      throw new Error('INSUFFICIENT_CREDITS');
    }

    const updated = db
      .prepare(
        `UPDATE video_credits
         SET balance = balance - 1, updated_at = datetime('now')
         WHERE user_id = ? AND balance >= 1`
      )
      .run(userId);

    if (updated.changes !== 1) {
      throw new Error('INSUFFICIENT_CREDITS');
    }

    db.prepare(
      `INSERT INTO credit_transactions (user_id, amount, operation_type, description, generation_id, status)
       VALUES (?, -1, 'reserve', ?, ?, 'reserved')`
    ).run(userId, description, generationId);

    const afterRow = db
      .prepare('SELECT balance FROM video_credits WHERE user_id = ?')
      .get(userId) as { balance: number };

    return { balanceAfter: afterRow.balance };
  }
);

export const commitVideoCreditTx = db.transaction(
  (userId: number, generationId: number): void => {
    db.prepare(
      `UPDATE credit_transactions
       SET status = 'completed', operation_type = 'video_generation'
       WHERE user_id = ? AND generation_id = ? AND operation_type = 'reserve'`
    ).run(userId, generationId);
  }
);

export const refundVideoCreditTx = db.transaction(
  (userId: number, generationId: number, reason: string): { balanceAfter: number } => {
    const alreadyRefunded = db
      .prepare(
        `SELECT id FROM credit_transactions
         WHERE generation_id = ? AND operation_type = 'refund'`
      )
      .get(generationId) as { id: number } | undefined;

    if (alreadyRefunded) {
      const row = db
        .prepare('SELECT balance FROM video_credits WHERE user_id = ?')
        .get(userId) as { balance: number } | undefined;
      return { balanceAfter: row?.balance ?? 0 };
    }

    const reserved = db
      .prepare(
        `SELECT id FROM credit_transactions
         WHERE user_id = ? AND generation_id = ? AND operation_type = 'reserve'`
      )
      .get(userId, generationId) as { id: number } | undefined;

    if (!reserved) {
      const row = db
        .prepare('SELECT balance FROM video_credits WHERE user_id = ?')
        .get(userId) as { balance: number } | undefined;
      return { balanceAfter: row?.balance ?? 0 };
    }

    db.prepare(
      `UPDATE credit_transactions
       SET status = 'refunded'
       WHERE id = ?`
    ).run(reserved.id);

    db.prepare(
      `UPDATE video_credits
       SET balance = balance + 1, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(userId);

    db.prepare(
      `INSERT INTO credit_transactions (user_id, amount, operation_type, description, generation_id, status)
       VALUES (?, 1, 'refund', ?, ?, 'completed')`
    ).run(userId, reason, generationId);

    const afterRow = db
      .prepare('SELECT balance FROM video_credits WHERE user_id = ?')
      .get(userId) as { balance: number };

    return { balanceAfter: afterRow.balance };
  }
);

export const adminAdjustCreditsTx = db.transaction(
  (params: {
    adminId: number;
    targetUserId: number;
    mode: 'add' | 'deduct' | 'set' | 'gift';
    amount: number;
    reason: string;
  }): { balanceAfter: number } => {
    const row = db
      .prepare('SELECT balance FROM video_credits WHERE user_id = ?')
      .get(params.targetUserId) as { balance: number } | undefined;

    if (!row) {
      db.prepare('INSERT INTO video_credits (user_id, balance) VALUES (?, 0)').run(
        params.targetUserId
      );
    }

    const current = row?.balance ?? 0;
    let nextBalance = current;
    let delta = 0;
    let opType = 'admin_adjust';

    if (params.mode === 'add' || params.mode === 'gift') {
      delta = Math.max(0, Math.floor(params.amount));
      nextBalance = current + delta;
      opType = params.mode === 'gift' ? 'admin_gift' : 'admin_add';
    } else if (params.mode === 'deduct') {
      delta = -Math.min(current, Math.max(0, Math.floor(params.amount)));
      nextBalance = current + delta;
      opType = 'admin_deduct';
    } else if (params.mode === 'set') {
      nextBalance = Math.max(0, Math.floor(params.amount));
      delta = nextBalance - current;
      opType = 'admin_set';
    }

    db.prepare(
      `UPDATE video_credits SET balance = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(nextBalance, params.targetUserId);

    db.prepare(
      `INSERT INTO credit_transactions (user_id, amount, operation_type, description, status)
       VALUES (?, ?, ?, ?, 'completed')`
    ).run(params.targetUserId, delta, opType, params.reason || `Ajustement administrateur (${opType})`);

    db.prepare(
      `INSERT INTO admin_logs (admin_id, action, target_user_id, details)
       VALUES (?, ?, ?, ?)`
    ).run(
      params.adminId,
      `credits_${params.mode}`,
      params.targetUserId,
      `${params.reason || 'Ajustement'} (${current} -> ${nextBalance})`
    );

    if (delta > 0) {
      db.prepare(
        `INSERT INTO notifications (user_id, title, message, type)
         VALUES (?, ?, ?, 'success')`
      ).run(
        params.targetUserId,
        'Crédits vidéo ajoutés',
        `+${delta} crédit(s) vidéo crédités sur votre compte (${params.reason || 'Attribution administrateur'}).`
      );
    }

    return { balanceAfter: nextBalance };
  }
);

export function createDatabaseBackup(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(BACKUP_DIR, `nexora-backup-${stamp}.db`);
  db.backup(backupPath);
  return path.basename(backupPath);
}
