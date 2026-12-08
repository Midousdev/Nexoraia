import crypto from 'crypto';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import helmet from 'helmet';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  generateNexoraImage,
  getProviderReadiness,
  runCosmosVideoGeneration,
  streamNexoraChat,
  type ChatAttachmentInput,
  type ChatHistoryMessage,
  type VideoWizardParams,
} from './server/ai.ts';
import {
  adminAdjustCreditsTx,
  createDatabaseBackup,
  createUserWithCreditsTx,
  db,
  getAllSettings,
  getSetting,
  IMAGES_DIR,
  reserveVideoCreditTx,
  setSetting,
  VIDEOS_DIR,
} from './server/db.ts';
import { processUploadedFile } from './server/files.ts';
import {
  type AuthRequest,
  clearSessionCookie,
  createRateLimiter,
  generateSixDigitCode,
  hashCode,
  hashPassword,
  requireAdmin,
  requireAuth,
  resolveConfinedPath,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
} from './server/security.ts';

const PORT = 3000;
const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    frameguard: false, // AI Studio preview runs inside an iframe
  })
);
app.use(express.json({ limit: '35mb' }));

const authLimiter = createRateLimiter('auth', 25, 60_000);
const aiLimiter = createRateLimiter('ai', 40, 60_000);

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.ip || '';
}

function buildPublicConfig() {
  const settings = getAllSettings();
  const readiness = getProviderReadiness();
  return {
    features: {
      webSearch: settings.feature_web_search !== 'false',
      imageGen: settings.feature_image_gen !== 'false',
      videoGen: settings.feature_video_gen !== 'false',
      voiceMode: settings.feature_voice_mode !== 'false',
    },
    limits: {
      maxUploadMb: Math.max(1, parseInt(settings.max_upload_mb || '15', 10) || 15),
    },
    defaultChatModel: settings.default_chat_model || 'nvidia/nemotron-3.5-lightning-30b-a3b',
    models: [
      {
        id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        label: 'NVIDIA Nemotron 3.5 Lightning (30B)',
        provider: 'NVIDIA NIM',
        available: readiness.nvidiaNim,
        capabilities: ['chat', 'code', 'reasoning', 'documents'],
      },
      {
        id: 'gemini-4-hydrogen',
        label: 'Gemini 4 Hydrogen (Vision & Web)',
        provider: 'Google AI',
        available: readiness.gemini,
        capabilities: ['chat', 'vision', 'web-search', 'documents'],
      },
    ],
    readiness,
  };
}

// ---------- Health & Public Config ----------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    name: 'Nexora IA',
    creator: 'Ahmed',
    location: 'Gardanne, 13120, France',
    launchDate: '2026-12-06',
    ...buildPublicConfig(),
  });
});

// ---------- Authentication ----------
app.get('/api/auth/admin-status', (_req, res) => {
  const adminRow = db
    .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    .get() as { id: number } | undefined;
  res.json({
    adminClaimed: Boolean(adminRow),
    envPasscodeConfigured: Boolean(
      process.env.NEXORA_ADMIN_PASSCODE && process.env.NEXORA_ADMIN_PASSCODE.trim().length > 0
    ),
  });
});

app.post('/api/auth/admin-bootstrap', authLimiter, async (req, res) => {
  try {
    const { email, password, passcode } = req.body as {
      email?: string;
      password?: string;
      passcode?: string;
    };

    const existingAdmin = db
      .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
      .get() as { id: number } | undefined;

    if (existingAdmin) {
      res.status(409).json({
        error: 'Le compte administrateur principal (Ahmed) est déjà configuré.',
      });
      return;
    }

    const envPasscode = process.env.NEXORA_ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      if (!passcode || passcode !== envPasscode) {
        res.status(403).json({
          error: 'Code administrateur serveur invalide.',
        });
        return;
      }
    }

    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Adresse e-mail invalide.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({
        error: 'Le mot de passe administrateur doit contenir au moins 8 caractères.',
      });
      return;
    }

    const emailTaken = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(cleanEmail) as { id: number } | undefined;
    if (emailTaken) {
      res.status(409).json({ error: 'Cette adresse e-mail est déjà utilisée.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const userId = createUserWithCreditsTx({
      username: 'Ahmed',
      email: cleanEmail,
      passwordHash,
      role: 'admin',
      emailVerified: true,
      onboardingCompleted: false,
    });

    db.prepare(
      `INSERT INTO admin_logs (admin_id, action, target_user_id, details)
       VALUES (?, 'admin_bootstrap', ?, 'Initialisation du compte administrateur principal (Ahmed)')`
    ).run(userId, userId);

    const user = db
      .prepare(
        `SELECT id, username, email, role, status, email_verified, language, theme,
                onboarding_completed, primary_use, detail_level, memory_notes, created_at
         FROM users WHERE id = ?`
      )
      .get(userId);

    const token = signSessionToken(userId, 'admin');
    setSessionCookie(req, res, token);
    res.status(201).json({ user, token });
  } catch (err) {
    console.error('Admin bootstrap error:', err);
    res.status(500).json({ error: 'Erreur lors de la création du compte administrateur.' });
  }
});

app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    const { username, email, password } = req.body as {
      username?: string;
      email?: string;
      password?: string;
    };

    const cleanName = (username || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase();

    if (cleanName.length < 2 || cleanName.length > 48) {
      res.status(400).json({ error: 'Le nom doit contenir entre 2 et 48 caractères.' });
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Adresse e-mail invalide.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({
        error: 'Le mot de passe doit contenir au moins 8 caractères.',
      });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(cleanEmail) as { id: number } | undefined;
    if (existing) {
      res.status(409).json({ error: 'Un compte existe déjà avec cette adresse e-mail.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    // Role is strictly forced to 'user' server-side
    const userId = createUserWithCreditsTx({
      username: cleanName,
      email: cleanEmail,
      passwordHash,
      role: 'user',
      emailVerified: false,
      onboardingCompleted: false,
    });

    const code = generateSixDigitCode();
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    db.prepare(
      `INSERT INTO auth_codes (user_id, email, code_hash, purpose, expires_at)
       VALUES (?, ?, ?, 'verify_email', ?)`
    ).run(userId, cleanEmail, hashCode(code), expiresAt);

    db.prepare(
      `INSERT INTO login_logs (user_id, email, success, ip_address, user_agent)
       VALUES (?, ?, 1, ?, ?)`
    ).run(userId, cleanEmail, getClientIp(req), String(req.headers['user-agent'] || '').slice(0, 200));

    const user = db
      .prepare(
        `SELECT id, username, email, role, status, email_verified, language, theme,
                onboarding_completed, primary_use, detail_level, memory_notes, created_at
         FROM users WHERE id = ?`
      )
      .get(userId);

    const token = signSessionToken(userId, 'user');
    setSessionCookie(req, res, token);
    res.status(201).json({
      user,
      token,
      verificationPreviewCode: code,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Erreur lors de l’inscription.' });
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const { email, password, adminPasscode } = req.body as {
      email?: string;
      password?: string;
      adminPasscode?: string;
    };

    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      res.status(400).json({ error: 'E-mail et mot de passe requis.' });
      return;
    }

    const userRow = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(cleanEmail) as
      | {
          id: number;
          username: string;
          email: string;
          password_hash: string;
          role: 'user' | 'admin';
          status: 'active' | 'suspended';
        }
      | undefined;

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '').slice(0, 200);

    if (!userRow) {
      db.prepare(
        `INSERT INTO login_logs (user_id, email, success, ip_address, user_agent) VALUES (NULL, ?, 0, ?, ?)`
      ).run(cleanEmail, ip, ua);
      res.status(401).json({ error: 'Identifiants incorrects.' });
      return;
    }

    const envPasscode = process.env.NEXORA_ADMIN_PASSCODE?.trim();
    let passwordOk = await verifyPassword(password, userRow.password_hash);
    if (
      !passwordOk &&
      userRow.role === 'admin' &&
      envPasscode &&
      (password === envPasscode || adminPasscode === envPasscode)
    ) {
      passwordOk = true;
    }

    if (!passwordOk) {
      db.prepare(
        `INSERT INTO login_logs (user_id, email, success, ip_address, user_agent) VALUES (?, ?, 0, ?, ?)`
      ).run(userRow.id, cleanEmail, ip, ua);
      res.status(401).json({ error: 'Identifiants incorrects.' });
      return;
    }

    if (userRow.status === 'suspended') {
      db.prepare(
        `INSERT INTO login_logs (user_id, email, success, ip_address, user_agent) VALUES (?, ?, 0, ?, ?)`
      ).run(userRow.id, cleanEmail, ip, ua);
      res.status(403).json({
        error: 'Ce compte est actuellement suspendu. Contactez l’administrateur.',
      });
      return;
    }

    db.prepare(
      `INSERT INTO login_logs (user_id, email, success, ip_address, user_agent) VALUES (?, ?, 1, ?, ?)`
    ).run(userRow.id, cleanEmail, ip, ua);

    const user = db
      .prepare(
        `SELECT id, username, email, role, status, email_verified, language, theme,
                onboarding_completed, primary_use, detail_level, memory_notes, created_at
         FROM users WHERE id = ?`
      )
      .get(userRow.id);

    const token = signSessionToken(userRow.id, userRow.role);
    setSessionCookie(req, res, token);
    res.json({ user, token });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Erreur lors de la connexion.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  const user = req.authUser!;
  const creditRow = db
    .prepare('SELECT balance FROM video_credits WHERE user_id = ?')
    .get(user.id) as { balance: number } | undefined;
  const unreadRow = db
    .prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(user.id) as { c: number };

  res.json({
    user,
    creditsBalance: creditRow?.balance ?? 0,
    unreadNotifications: unreadRow.c,
    config: buildPublicConfig(),
  });
});

app.post('/api/auth/verify-email', requireAuth, (req: AuthRequest, res) => {
  const user = req.authUser!;
  const { code } = req.body as { code?: string };
  if (!code || code.trim().length !== 6) {
    res.status(400).json({ error: 'Code à 6 chiffres requis.' });
    return;
  }

  const hashed = hashCode(code.trim());
  const row = db
    .prepare(
      `SELECT id, expires_at FROM auth_codes
       WHERE user_id = ? AND purpose = 'verify_email' AND code_hash = ? AND used_at IS NULL
       ORDER BY id DESC LIMIT 1`
    )
    .get(user.id, hashed) as { id: number; expires_at: string } | undefined;

  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Code de vérification invalide ou expiré.' });
    return;
  }

  db.transaction(() => {
    db.prepare(`UPDATE auth_codes SET used_at = datetime('now') WHERE id = ?`).run(row.id);
    db.prepare(`UPDATE users SET email_verified = 1 WHERE id = ?`).run(user.id);
  })();

  res.json({ ok: true, emailVerified: true });
});

app.post('/api/auth/resend-verification', requireAuth, (req: AuthRequest, res) => {
  const user = req.authUser!;
  const code = generateSixDigitCode();
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  db.prepare(
    `INSERT INTO auth_codes (user_id, email, code_hash, purpose, expires_at)
     VALUES (?, ?, ?, 'verify_email', ?)`
  ).run(user.id, user.email, hashCode(code), expiresAt);

  res.json({ ok: true, verificationPreviewCode: code });
});

app.post('/api/auth/forgot-password', authLimiter, (req, res) => {
  const { email } = req.body as { email?: string };
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) {
    res.status(400).json({ error: 'Adresse e-mail requise.' });
    return;
  }

  const user = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(cleanEmail) as { id: number } | undefined;

  if (!user) {
    res.json({
      ok: true,
      message: 'Si cette adresse existe, un code de réinitialisation a été généré.',
    });
    return;
  }

  const code = generateSixDigitCode();
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  db.prepare(
    `INSERT INTO auth_codes (user_id, email, code_hash, purpose, expires_at)
     VALUES (?, ?, ?, 'reset_password', ?)`
  ).run(user.id, cleanEmail, hashCode(code), expiresAt);

  res.json({
    ok: true,
    message: 'Un code de réinitialisation à 6 chiffres a été généré.',
    resetPreviewCode: code,
  });
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  try {
    const { email, code, newPassword } = req.body as {
      email?: string;
      code?: string;
      newPassword?: string;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !code || !newPassword || newPassword.length < 8) {
      res.status(400).json({
        error: 'E-mail, code valide et nouveau mot de passe (8+ caractères) requis.',
      });
      return;
    }

    const hashed = hashCode(code.trim());
    const row = db
      .prepare(
        `SELECT id, user_id, expires_at FROM auth_codes
         WHERE email = ? AND purpose = 'reset_password' AND code_hash = ? AND used_at IS NULL
         ORDER BY id DESC LIMIT 1`
      )
      .get(cleanEmail, hashed) as { id: number; user_id: number; expires_at: string } | undefined;

    if (!row || new Date(row.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Code de réinitialisation invalide ou expiré.' });
      return;
    }

    const passwordHash = await hashPassword(newPassword);
    db.transaction(() => {
      db.prepare(`UPDATE auth_codes SET used_at = datetime('now') WHERE id = ?`).run(row.id);
      db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(passwordHash, row.user_id);
    })();

    res.json({ ok: true });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Erreur lors de la réinitialisation.' });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!currentPassword || !newPassword || newPassword.length < 8) {
      res.status(400).json({
        error: 'Mot de passe actuel et nouveau mot de passe (8+ caractères) requis.',
      });
      return;
    }

    const row = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(req.authUser!.id) as { password_hash: string };

    const valid = await verifyPassword(currentPassword, row.password_hash);
    if (!valid) {
      res.status(400).json({ error: 'Le mot de passe actuel est incorrect.' });
      return;
    }

    const nextHash = await hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, req.authUser!.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Erreur lors de la modification du mot de passe.' });
  }
});

// ---------- User Onboarding, Profile, Notifications & GDPR ----------
app.post('/api/user/onboarding', requireAuth, (req: AuthRequest, res) => {
  const { language, theme, username, primaryUse, detailLevel } = req.body as {
    language?: string;
    theme?: string;
    username?: string;
    primaryUse?: string;
    detailLevel?: string;
  };

  const allowedLangs = new Set(['fr', 'en', 'ar', 'es', 'de', 'it', 'pt']);
  const allowedThemes = new Set(['violet-dark', 'violet-light', 'black', 'auto']);
  const allowedDetail = new Set(['concise', 'balanced', 'detailed']);

  const cleanName = (username || req.authUser!.username).trim().slice(0, 48) || req.authUser!.username;
  const cleanLang = allowedLangs.has(language || '') ? language! : req.authUser!.language;
  const cleanTheme = allowedThemes.has(theme || '') ? theme! : req.authUser!.theme;
  const cleanDetail = allowedDetail.has(detailLevel || '') ? detailLevel! : 'balanced';
  const cleanUse = (primaryUse || '').trim().slice(0, 120);

  db.prepare(
    `UPDATE users
     SET language = ?, theme = ?, username = ?, primary_use = ?, detail_level = ?, onboarding_completed = 1
     WHERE id = ?`
  ).run(cleanLang, cleanTheme, cleanName, cleanUse, cleanDetail, req.authUser!.id);

  const updated = db
    .prepare(
      `SELECT id, username, email, role, status, email_verified, language, theme,
              onboarding_completed, primary_use, detail_level, memory_notes, created_at
       FROM users WHERE id = ?`
    )
    .get(req.authUser!.id);

  res.json({ user: updated });
});

app.patch('/api/user/profile', requireAuth, (req: AuthRequest, res) => {
  const { username, language, theme, primaryUse, detailLevel, memoryNotes } = req.body as {
    username?: string;
    language?: string;
    theme?: string;
    primaryUse?: string;
    detailLevel?: string;
    memoryNotes?: string;
  };

  const allowedLangs = new Set(['fr', 'en', 'ar', 'es', 'de', 'it', 'pt']);
  const allowedThemes = new Set(['violet-dark', 'violet-light', 'black', 'auto']);
  const allowedDetail = new Set(['concise', 'balanced', 'detailed']);

  const cur = req.authUser!;
  const nextName =
    typeof username === 'string' && username.trim().length >= 2
      ? username.trim().slice(0, 48)
      : cur.username;
  const nextLang = allowedLangs.has(language || '') ? language! : cur.language;
  const nextTheme = allowedThemes.has(theme || '') ? theme! : cur.theme;
  const nextDetail = allowedDetail.has(detailLevel || '') ? detailLevel! : cur.detail_level;
  const nextUse = typeof primaryUse === 'string' ? primaryUse.trim().slice(0, 120) : cur.primary_use;
  const nextMemory = typeof memoryNotes === 'string' ? memoryNotes.trim().slice(0, 2000) : cur.memory_notes;

  db.prepare(
    `UPDATE users
     SET username = ?, language = ?, theme = ?, primary_use = ?, detail_level = ?, memory_notes = ?
     WHERE id = ?`
  ).run(nextName, nextLang, nextTheme, nextUse, nextDetail, nextMemory, cur.id);

  const updated = db
    .prepare(
      `SELECT id, username, email, role, status, email_verified, language, theme,
              onboarding_completed, primary_use, detail_level, memory_notes, created_at
       FROM users WHERE id = ?`
    )
    .get(cur.id);

  res.json({ user: updated });
});

app.get('/api/user/export', requireAuth, (req: AuthRequest, res) => {
  const uid = req.authUser!.id;
  const conversations = db
    .prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY created_at DESC')
    .all(uid);
  const messages = db
    .prepare(
      `SELECT m.* FROM messages m
       INNER JOIN conversations c ON c.id = m.conversation_id
       WHERE c.user_id = ?
       ORDER BY m.id ASC`
    )
    .all(uid);
  const credits = db.prepare('SELECT balance, updated_at FROM video_credits WHERE user_id = ?').get(uid);
  const transactions = db
    .prepare('SELECT * FROM credit_transactions WHERE user_id = ? ORDER BY created_at DESC')
    .all(uid);
  const generations = db
    .prepare('SELECT * FROM generations WHERE user_id = ? ORDER BY created_at DESC')
    .all(uid);
  const files = db
    .prepare('SELECT id, filename, mime_type, size_bytes, in_library, created_at FROM user_files WHERE user_id = ?')
    .all(uid);

  res.setHeader('Content-Disposition', `attachment; filename="nexora-export-${uid}.json"`);
  res.json({
    exportedAt: new Date().toISOString(),
    platform: 'Nexora IA — Créée par Ahmed à Gardanne, France',
    profile: req.authUser,
    credits,
    transactions,
    conversations,
    messages,
    generations,
    files,
  });
});

app.delete('/api/user/account', requireAuth, async (req: AuthRequest, res) => {
  const { password } = req.body as { password?: string };
  if (!password) {
    res.status(400).json({ error: 'Confirmez votre mot de passe pour supprimer le compte.' });
    return;
  }

  const row = db
    .prepare('SELECT password_hash, role FROM users WHERE id = ?')
    .get(req.authUser!.id) as { password_hash: string; role: string };

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    res.status(403).json({ error: 'Mot de passe incorrect.' });
    return;
  }

  if (row.role === 'admin') {
    const adminCount = db
      .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'")
      .get() as { c: number };
    if (adminCount.c <= 1) {
      res.status(400).json({
        error: 'Impossible de supprimer le seul compte administrateur principal.',
      });
      return;
    }
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(req.authUser!.id);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/notifications', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, title, message, type, is_read, created_at
       FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40`
    )
    .all(req.authUser!.id);
  res.json({ notifications: rows });
});

app.post('/api/notifications/read', requireAuth, (req: AuthRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
  res.json({ ok: true });
});

// ---------- Conversations & Messages ----------
app.get('/api/conversations', requireAuth, (req: AuthRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const uid = req.authUser!.id;

  if (!q) {
    const rows = db
      .prepare(
        `SELECT id, title, model, is_shared, share_token, created_at, updated_at
         FROM conversations WHERE user_id = ? ORDER BY updated_at DESC, id DESC`
      )
      .all(uid);
    res.json({ conversations: rows });
    return;
  }

  const like = `%${q}%`;
  const rows = db
    .prepare(
      `SELECT DISTINCT c.id, c.title, c.model, c.is_shared, c.share_token, c.created_at, c.updated_at
       FROM conversations c
       LEFT JOIN messages m ON m.conversation_id = c.id
       WHERE c.user_id = ? AND (c.title LIKE ? OR m.content LIKE ?)
       ORDER BY c.updated_at DESC, c.id DESC`
    )
    .all(uid, like, like);
  res.json({ conversations: rows });
});

app.post('/api/conversations', requireAuth, (req: AuthRequest, res) => {
  const { title, model } = req.body as { title?: string; model?: string };
  const cleanTitle = (title || 'Nouvelle conversation').trim().slice(0, 120) || 'Nouvelle conversation';
  const defaultModel = getSetting('default_chat_model', 'nvidia/nemotron-3.5-lightning-30b-a3b');
  const chosenModel = (model || defaultModel).trim();

  const info = db
    .prepare(
      `INSERT INTO conversations (user_id, title, model) VALUES (?, ?, ?)`
    )
    .run(req.authUser!.id, cleanTitle, chosenModel);

  const conv = db
    .prepare('SELECT id, title, model, is_shared, share_token, created_at, updated_at FROM conversations WHERE id = ?')
    .get(Number(info.lastInsertRowid));
  res.status(201).json({ conversation: conv });
});

app.patch('/api/conversations/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const { title } = req.body as { title?: string };
  const cleanTitle = (title || '').trim().slice(0, 120);
  if (!cleanTitle) {
    res.status(400).json({ error: 'Titre requis.' });
    return;
  }
  const result = db
    .prepare(
      `UPDATE conversations SET title = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    )
    .run(cleanTitle, id, req.authUser!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Conversation introuvable.' });
    return;
  }
  res.json({ ok: true, title: cleanTitle });
});

app.delete('/api/conversations/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const result = db
    .prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?')
    .run(id, req.authUser!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Conversation introuvable.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/conversations/:id/share', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const conv = db
    .prepare('SELECT id, is_shared, share_token FROM conversations WHERE id = ? AND user_id = ?')
    .get(id, req.authUser!.id) as { id: number; is_shared: number; share_token: string | null } | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation introuvable.' });
    return;
  }

  const nextShared = conv.is_shared ? 0 : 1;
  const shareToken = conv.share_token || crypto.randomBytes(12).toString('hex');
  db.prepare(
    `UPDATE conversations SET is_shared = ?, share_token = ? WHERE id = ? AND user_id = ?`
  ).run(nextShared, shareToken, id, req.authUser!.id);

  res.json({ isShared: Boolean(nextShared), shareToken });
});

app.get('/api/shared/:token', (req, res) => {
  const token = String(req.params.token || '');
  const conv = db
    .prepare(
      `SELECT c.id, c.title, c.model, c.created_at, u.username as author_name
       FROM conversations c
       INNER JOIN users u ON u.id = c.user_id
       WHERE c.share_token = ? AND c.is_shared = 1`
    )
    .get(token) as { id: number; title: string; model: string; created_at: string; author_name: string } | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation partagée introuvable ou désactivée.' });
    return;
  }

  const messages = db
    .prepare(
      `SELECT id, role, content, grounding_sources, created_at
       FROM messages WHERE conversation_id = ? ORDER BY id ASC`
    )
    .all(conv.id);

  res.json({ conversation: conv, messages });
});

app.get('/api/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const conv = db
    .prepare('SELECT id, title, model, is_shared, share_token FROM conversations WHERE id = ? AND user_id = ?')
    .get(id, req.authUser!.id);

  if (!conv) {
    res.status(404).json({ error: 'Conversation introuvable.' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT id, role, content, attachments, rating, grounding_sources, created_at
       FROM messages WHERE conversation_id = ? ORDER BY id ASC`
    )
    .all(id) as Array<{
    id: number;
    role: string;
    content: string;
    attachments: string;
    rating: number | null;
    grounding_sources: string;
    created_at: string;
  }>;

  const messages = rows.map((r) => ({
    ...r,
    attachments: JSON.parse(r.attachments || '[]'),
    groundingSources: JSON.parse(r.grounding_sources || '[]'),
  }));

  res.json({ conversation: conv, messages });
});

app.post('/api/messages/:id/rate', requireAuth, (req: AuthRequest, res) => {
  const msgId = Number(req.params.id);
  const { rating } = req.body as { rating?: number | null };
  if (rating !== 1 && rating !== -1 && rating !== null) {
    res.status(400).json({ error: 'Évaluation invalide.' });
    return;
  }

  const owned = db
    .prepare(
      `SELECT m.id FROM messages m
       INNER JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = ? AND c.user_id = ?`
    )
    .get(msgId, req.authUser!.id) as { id: number } | undefined;

  if (!owned) {
    res.status(404).json({ error: 'Message introuvable.' });
    return;
  }

  db.prepare('UPDATE messages SET rating = ? WHERE id = ?').run(rating, msgId);
  res.json({ ok: true });
});

// ---------- Chat Streaming (SSE) ----------
app.post('/api/chat/stream', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  const {
    conversationId,
    prompt,
    model,
    webSearch,
    modeHint,
    attachments,
    regenerateFromMessageId,
  } = req.body as {
    conversationId?: number;
    prompt?: string;
    model?: string;
    webSearch?: boolean;
    modeHint?: string;
    attachments?: ChatAttachmentInput[];
    regenerateFromMessageId?: number;
  };

  let convId = conversationId ? Number(conversationId) : null;
  const chosenModel = (model || getSetting('default_chat_model', 'nvidia/nemotron-3.5-lightning-30b-a3b')).trim();
  const cleanPrompt = (prompt || '').trim();
  const cleanAttachments = Array.isArray(attachments) ? attachments : [];

  if (!regenerateFromMessageId && !cleanPrompt && cleanAttachments.length === 0) {
    res.status(400).json({ error: 'Message ou pièce jointe requis.' });
    return;
  }

  if (convId) {
    const owned = db
      .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
      .get(convId, user.id) as { id: number } | undefined;
    if (!owned) {
      res.status(404).json({ error: 'Conversation introuvable.' });
      return;
    }
  } else {
    const initialTitle = cleanPrompt
      ? cleanPrompt.slice(0, 54) + (cleanPrompt.length > 54 ? '…' : '')
      : cleanAttachments[0]?.filename || 'Nouvelle conversation';
    const info = db
      .prepare('INSERT INTO conversations (user_id, title, model) VALUES (?, ?, ?)')
      .run(user.id, initialTitle, chosenModel);
    convId = Number(info.lastInsertRowid);
  }

  if (regenerateFromMessageId) {
    db.prepare(
      `DELETE FROM messages WHERE conversation_id = ? AND id >= ?`
    ).run(convId, Number(regenerateFromMessageId));
  } else {
    const storedAttMeta = cleanAttachments.map((a) => ({
      filename: a.filename,
      mimeType: a.mimeType,
      kind: a.kind,
      extractedText: a.extractedText?.slice(0, 12000) || '',
      previewDataUrl: a.kind === 'image' ? a.previewDataUrl : '',
    }));
    db.prepare(
      `INSERT INTO messages (conversation_id, role, content, attachments) VALUES (?, 'user', ?, ?)`
    ).run(convId, cleanPrompt || 'Analyse ces pièces jointes.', JSON.stringify(storedAttMeta));
  }

  // Load conversation context (last 18 messages for coherent memory)
  const rawHistory = db
    .prepare(
      `SELECT role, content, attachments FROM messages
       WHERE conversation_id = ? ORDER BY id DESC LIMIT 18`
    )
    .all(convId) as Array<{ role: 'user' | 'assistant' | 'system'; content: string; attachments: string }>;

  const history: ChatHistoryMessage[] = rawHistory.reverse().map((m) => ({
    role: m.role,
    content: m.content,
    attachments: JSON.parse(m.attachments || '[]'),
  }));

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('meta', { conversationId: convId });

  try {
    const useWeb = Boolean(webSearch) && getSetting('feature_web_search', 'true') !== 'false';
    const result = await streamNexoraChat({
      user,
      model: chosenModel,
      history,
      webSearch: useWeb,
      modeHint,
      onThinking: (active) => sendEvent('thinking', { active }),
      onDelta: (text) => sendEvent('delta', { text }),
      onSources: (sources) => sendEvent('sources', { sources }),
    });

    const assistantMsgInfo = db
      .prepare(
        `INSERT INTO messages (conversation_id, role, content, grounding_sources)
         VALUES (?, 'assistant', ?, ?)`
      )
      .run(convId, result.fullText, JSON.stringify(result.sources || []));

    db.prepare(
      `UPDATE conversations SET model = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(result.modelUsed, convId);

    sendEvent('done', {
      conversationId: convId,
      messageId: Number(assistantMsgInfo.lastInsertRowid),
      modelUsed: result.modelUsed,
      sources: result.sources,
    });
    res.end();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur de génération IA.';
    console.error('Chat stream error:', err);
    sendEvent('error', { error: message });
    res.end();
  }
});

// ---------- File Upload & Management ----------
app.post('/api/files/upload', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { filename, mimeType, base64Data, saveToLibrary } = req.body as {
      filename?: string;
      mimeType?: string;
      base64Data?: string;
      saveToLibrary?: boolean;
    };

    if (!filename || !base64Data) {
      res.status(400).json({ error: 'Nom de fichier et contenu requis.' });
      return;
    }

    const maxMb = Math.max(1, parseInt(getSetting('max_upload_mb', '15'), 10) || 15);
    const processed = await processUploadedFile({
      filename,
      mimeType: mimeType || 'application/octet-stream',
      base64Data,
      maxBytes: maxMb * 1024 * 1024,
    });

    const info = db
      .prepare(
        `INSERT INTO user_files (user_id, filename, mime_type, size_bytes, extracted_text, preview_url, in_library)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.authUser!.id,
        processed.filename,
        processed.mimeType,
        processed.sizeBytes,
        processed.extractedText,
        processed.previewDataUrl,
        saveToLibrary ? 1 : 0
      );

    res.status(201).json({
      file: {
        id: Number(info.lastInsertRowid),
        ...processed,
        inLibrary: Boolean(saveToLibrary),
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur lors du traitement du fichier.';
    res.status(400).json({ error: msg });
  }
});

app.get('/api/files', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, filename, mime_type, size_bytes, extracted_text, preview_url, in_library, created_at
       FROM user_files WHERE user_id = ? ORDER BY id DESC`
    )
    .all(req.authUser!.id);
  res.json({ files: rows });
});

app.patch('/api/files/:id/library', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const { inLibrary } = req.body as { inLibrary?: boolean };
  const result = db
    .prepare('UPDATE user_files SET in_library = ? WHERE id = ? AND user_id = ?')
    .run(inLibrary ? 1 : 0, id, req.authUser!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Fichier introuvable.' });
    return;
  }
  res.json({ ok: true });
});

app.delete('/api/files/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const result = db
    .prepare('DELETE FROM user_files WHERE id = ? AND user_id = ?')
    .run(id, req.authUser!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Fichier introuvable.' });
    return;
  }
  res.json({ ok: true });
});

// ---------- Image Generation Studio ----------
app.get('/api/images', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, status, prompt, params_json, result_url, in_library, error_message, created_at
       FROM generations
       WHERE user_id = ? AND generation_type = 'image'
       ORDER BY id DESC`
    )
    .all(req.authUser!.id);
  res.json({ images: rows });
});

app.post('/api/images/generate', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  if (getSetting('feature_image_gen', 'true') === 'false') {
    res.status(403).json({ error: 'La génération d’images est désactivée par l’administrateur.' });
    return;
  }

  try {
    const { prompt, aspectRatio, resolution, style } = req.body as {
      prompt?: string;
      aspectRatio?: '1:1' | '16:9' | '9:16';
      resolution?: 'standard' | 'hd' | 'ultra';
      style?: string;
    };

    if (!prompt || prompt.trim().length < 3) {
      res.status(400).json({ error: 'Veuillez décrire l’image à générer.' });
      return;
    }

    const result = await generateNexoraImage({
      userId: req.authUser!.id,
      prompt: prompt.trim(),
      aspectRatio: aspectRatio || '1:1',
      resolution: resolution || 'hd',
      style: style || 'realiste',
    });

    const row = db.prepare('SELECT * FROM generations WHERE id = ?').get(result.generationId);
    res.status(201).json({ image: row, finalPrompt: result.finalPrompt });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur de génération d’image.';
    res.status(502).json({ error: message });
  }
});

app.patch('/api/images/:id/library', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const { inLibrary } = req.body as { inLibrary?: boolean };
  const result = db
    .prepare(
      `UPDATE generations SET in_library = ?
       WHERE id = ? AND user_id = ? AND generation_type = 'image'`
    )
    .run(inLibrary ? 1 : 0, id, req.authUser!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Image introuvable.' });
    return;
  }
  res.json({ ok: true });
});

app.delete('/api/images/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT result_url FROM generations WHERE id = ? AND user_id = ? AND generation_type = 'image'`
    )
    .get(id, req.authUser!.id) as { result_url: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Image introuvable.' });
    return;
  }
  if (row.result_url.startsWith('/api/media/images/')) {
    const file = row.result_url.replace('/api/media/images/', '');
    const safePath = resolveConfinedPath(IMAGES_DIR, file);
    if (safePath && fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
  }
  db.prepare('DELETE FROM generations WHERE id = ? AND user_id = ?').run(id, req.authUser!.id);
  res.json({ ok: true });
});

// ---------- Credits & NVIDIA Cosmos 3 Nano Video Studio ----------
app.get('/api/credits', requireAuth, (req: AuthRequest, res) => {
  const balanceRow = db
    .prepare('SELECT balance, updated_at FROM video_credits WHERE user_id = ?')
    .get(req.authUser!.id) as { balance: number; updated_at: string } | undefined;

  const transactions = db
    .prepare(
      `SELECT id, amount, operation_type, description, generation_id, status, created_at
       FROM credit_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 60`
    )
    .all(req.authUser!.id);

  res.json({
    balance: balanceRow?.balance ?? 0,
    updatedAt: balanceRow?.updated_at ?? null,
    transactions,
  });
});

app.get('/api/videos', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, status, prompt, params_json, result_url, in_library, error_message, created_at
       FROM generations
       WHERE user_id = ? AND generation_type = 'video'
       ORDER BY id DESC`
    )
    .all(req.authUser!.id);
  res.json({ videos: rows });
});

app.post('/api/videos/generate', requireAuth, aiLimiter, (req: AuthRequest, res) => {
  if (getSetting('feature_video_gen', 'true') === 'false') {
    res.status(403).json({ error: 'La génération vidéo est désactivée par l’administrateur.' });
    return;
  }

  const { confirmed, wizard } = req.body as {
    confirmed?: boolean;
    wizard?: VideoWizardParams;
  };

  if (!confirmed || !wizard || !wizard.subject || !wizard.detailedPrompt) {
    res.status(400).json({
      error: 'Vous devez compléter l’assistant vidéo et confirmer le résumé du projet avant la génération.',
    });
    return;
  }

  const uid = req.authUser!.id;
  const genInfo = db
    .prepare(
      `INSERT INTO generations (user_id, generation_type, status, prompt, params_json)
       VALUES (?, 'video', 'processing', ?, ?)`
    )
    .run(
      uid,
      wizard.detailedPrompt,
      JSON.stringify({
        videoType: wizard.videoType,
        subject: wizard.subject,
        duration: wizard.duration,
        aspectRatio: wizard.aspectRatio,
        visualStyle: wizard.visualStyle,
        voice: wizard.voice,
        soundAmbience: wizard.soundAmbience,
        hasReferenceImage: Boolean(wizard.referenceImageDataUrl),
      })
    );
  const generationId = Number(genInfo.lastInsertRowid);

  try {
    const { balanceAfter } = reserveVideoCreditTx(
      uid,
      generationId,
      `Réservation 1 crédit vidéo (#${generationId} - ${wizard.subject.slice(0, 48)})`
    );

    // Run Cosmos 3 Nano generation asynchronously so client can track live progress
    void runCosmosVideoGeneration({
      userId: uid,
      generationId,
      wizard,
    });

    const genRow = db.prepare('SELECT * FROM generations WHERE id = ?').get(generationId);
    res.status(202).json({
      generation: genRow,
      balanceAfter,
    });
  } catch (err: unknown) {
    db.prepare(
      `UPDATE generations SET status = 'failed', error_message = ? WHERE id = ?`
    ).run('Crédits vidéo insuffisants.', generationId);

    const msg = err instanceof Error ? err.message : '';
    if (msg === 'INSUFFICIENT_CREDITS') {
      res.status(402).json({
        error: 'Solde de crédits vidéo insuffisant (1 crédit requis par génération).',
      });
      return;
    }
    res.status(500).json({ error: 'Erreur lors de la réservation du crédit vidéo.' });
  }
});

app.get('/api/videos/status/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const gen = db
    .prepare(
      `SELECT id, status, prompt, params_json, result_url, in_library, error_message, created_at
       FROM generations WHERE id = ? AND user_id = ? AND generation_type = 'video'`
    )
    .get(id, req.authUser!.id);

  if (!gen) {
    res.status(404).json({ error: 'Génération vidéo introuvable.' });
    return;
  }

  const creditRow = db
    .prepare('SELECT balance FROM video_credits WHERE user_id = ?')
    .get(req.authUser!.id) as { balance: number } | undefined;

  res.json({ video: gen, balance: creditRow?.balance ?? 0 });
});

app.patch('/api/videos/:id/library', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const { inLibrary } = req.body as { inLibrary?: boolean };
  const result = db
    .prepare(
      `UPDATE generations SET in_library = ?
       WHERE id = ? AND user_id = ? AND generation_type = 'video'`
    )
    .run(inLibrary ? 1 : 0, id, req.authUser!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Vidéo introuvable.' });
    return;
  }
  res.json({ ok: true });
});

app.delete('/api/videos/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT result_url FROM generations WHERE id = ? AND user_id = ? AND generation_type = 'video'`
    )
    .get(id, req.authUser!.id) as { result_url: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Vidéo introuvable.' });
    return;
  }
  if (row.result_url.startsWith('/api/media/videos/')) {
    const file = row.result_url.replace('/api/media/videos/', '');
    const safePath = resolveConfinedPath(VIDEOS_DIR, file);
    if (safePath && fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
  }
  db.prepare('DELETE FROM generations WHERE id = ? AND user_id = ?').run(id, req.authUser!.id);
  res.json({ ok: true });
});

// ---------- Confined Media Endpoints ----------
app.get('/api/media/images/:filename', (req, res) => {
  const safePath = resolveConfinedPath(IMAGES_DIR, req.params.filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).json({ error: 'Média introuvable.' });
    return;
  }
  res.sendFile(safePath);
});

app.get('/api/media/videos/:filename', (req, res) => {
  const safePath = resolveConfinedPath(VIDEOS_DIR, req.params.filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).json({ error: 'Vidéo introuvable.' });
    return;
  }
  res.sendFile(safePath);
});

// ---------- Admin Console (Server-Side Role Protection Only) ----------
app.get('/api/admin/overview', requireAdmin, (_req: AuthRequest, res) => {
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const activeUsers = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'active'").get() as { c: number }
  ).c;
  const totalConversations = (
    db.prepare('SELECT COUNT(*) as c FROM conversations').get() as { c: number }
  ).c;
  const imagesGenerated = (
    db
      .prepare("SELECT COUNT(*) as c FROM generations WHERE generation_type = 'image' AND status = 'completed'")
      .get() as { c: number }
  ).c;
  const videosGenerated = (
    db
      .prepare("SELECT COUNT(*) as c FROM generations WHERE generation_type = 'video' AND status = 'completed'")
      .get() as { c: number }
  ).c;
  const creditsConsumed = (
    db
      .prepare(
        "SELECT COALESCE(SUM(ABS(amount)), 0) as s FROM credit_transactions WHERE amount < 0 AND status != 'refunded'"
      )
      .get() as { s: number }
  ).s;
  const creditsDistributed = (
    db
      .prepare("SELECT COALESCE(SUM(amount), 0) as s FROM credit_transactions WHERE amount > 0 AND operation_type != 'refund'")
      .get() as { s: number }
  ).s;

  const dailyActivity = db
    .prepare(
      `SELECT date(created_at) as day, COUNT(*) as messages
       FROM messages
       WHERE created_at >= datetime('now', '-14 days')
       GROUP BY date(created_at)
       ORDER BY day ASC`
    )
    .all();

  const loginLogs = db
    .prepare(
      `SELECT id, user_id, email, success, ip_address, user_agent, created_at
       FROM login_logs ORDER BY id DESC LIMIT 30`
    )
    .all();

  const adminLogs = db
    .prepare(
      `SELECT l.id, l.action, l.target_user_id, l.details, l.created_at, u.username as admin_name
       FROM admin_logs l
       LEFT JOIN users u ON u.id = l.admin_id
       ORDER BY l.id DESC LIMIT 40`
    )
    .all();

  const recentErrors = db
    .prepare(
      `SELECT g.id, g.generation_type, g.prompt, g.error_message, g.created_at, u.email as user_email
       FROM generations g
       LEFT JOIN users u ON u.id = g.user_id
       WHERE g.status = 'failed'
       ORDER BY g.id DESC LIMIT 25`
    )
    .all();

  res.json({
    stats: {
      totalUsers,
      activeUsers,
      totalConversations,
      imagesGenerated,
      videosGenerated,
      creditsConsumed,
      creditsDistributed,
    },
    dailyActivity,
    loginLogs,
    adminLogs,
    recentErrors,
  });
});

app.get('/api/admin/users', requireAdmin, (req: AuthRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const where = q ? 'WHERE u.username LIKE ? OR u.email LIKE ?' : '';
  const params = q ? [`%${q}%`, `%${q}%`] : [];

  const users = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.role, u.status, u.email_verified,
              u.language, u.theme, u.created_at,
              COALESCE(vc.balance, 0) as credits_balance,
              (SELECT COUNT(*) FROM conversations c WHERE c.user_id = u.id) as conversation_count,
              (SELECT COUNT(*) FROM generations g WHERE g.user_id = u.id) as generation_count
       FROM users u
       LEFT JOIN video_credits vc ON vc.user_id = u.id
       ${where}
       ORDER BY u.id DESC`
    )
    .all(...params);

  res.json({ users });
});

app.patch('/api/admin/users/:id/status', requireAdmin, (req: AuthRequest, res) => {
  const targetId = Number(req.params.id);
  const { status } = req.body as { status?: 'active' | 'suspended' };
  if (status !== 'active' && status !== 'suspended') {
    res.status(400).json({ error: 'Statut invalide.' });
    return;
  }
  if (targetId === req.authUser!.id) {
    res.status(400).json({ error: 'Vous ne pouvez pas suspendre votre propre compte administrateur.' });
    return;
  }

  const result = db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, targetId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Utilisateur introuvable.' });
    return;
  }

  db.prepare(
    `INSERT INTO admin_logs (admin_id, action, target_user_id, details)
     VALUES (?, ?, ?, ?)`
  ).run(
    req.authUser!.id,
    status === 'suspended' ? 'user_suspend' : 'user_reactivate',
    targetId,
    `Statut modifié en ${status}`
  );

  res.json({ ok: true });
});

app.delete('/api/admin/users/:id', requireAdmin, (req: AuthRequest, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.authUser!.id) {
    res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte administrateur.' });
    return;
  }
  const target = db.prepare('SELECT email FROM users WHERE id = ?').get(targetId) as
    | { email: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable.' });
    return;
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  db.prepare(
    `INSERT INTO admin_logs (admin_id, action, target_user_id, details)
     VALUES (?, 'user_delete', NULL, ?)`
  ).run(req.authUser!.id, `Compte supprimé : ${target.email}`);

  res.json({ ok: true });
});

app.post('/api/admin/credits/adjust', requireAdmin, (req: AuthRequest, res) => {
  const { targetUserId, mode, amount, reason } = req.body as {
    targetUserId?: number;
    mode?: 'add' | 'deduct' | 'set' | 'gift';
    amount?: number;
    reason?: string;
  };

  if (!targetUserId || !mode || !['add', 'deduct', 'set', 'gift'].includes(mode)) {
    res.status(400).json({ error: 'Paramètres d’ajustement invalides.' });
    return;
  }
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount < 0) {
    res.status(400).json({ error: 'Montant de crédits invalide.' });
    return;
  }

  const target = db.prepare('SELECT id FROM users WHERE id = ?').get(Number(targetUserId));
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable.' });
    return;
  }

  const result = adminAdjustCreditsTx({
    adminId: req.authUser!.id,
    targetUserId: Number(targetUserId),
    mode,
    amount: numAmount,
    reason: (reason || '').trim().slice(0, 160),
  });

  res.json({ ok: true, balanceAfter: result.balanceAfter });
});

app.get('/api/admin/credits/transactions', requireAdmin, (_req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT ct.*, u.username, u.email
       FROM credit_transactions ct
       LEFT JOIN users u ON u.id = ct.user_id
       ORDER BY ct.id DESC LIMIT 100`
    )
    .all();
  res.json({ transactions: rows });
});

app.get('/api/admin/settings', requireAdmin, (_req: AuthRequest, res) => {
  res.json({
    settings: getAllSettings(),
    readiness: getProviderReadiness(),
  });
});

app.patch('/api/admin/settings', requireAdmin, (req: AuthRequest, res) => {
  const updates = req.body as Record<string, string | number | boolean>;
  const allowedKeys = new Set([
    'welcome_credits',
    'max_upload_mb',
    'default_chat_model',
    'temperature',
    'top_p',
    'max_tokens',
    'reasoning_budget',
    'enable_thinking',
    'feature_web_search',
    'feature_image_gen',
    'feature_video_gen',
    'feature_voice_mode',
    'image_model',
    'video_endpoint',
  ]);

  const applied: string[] = [];
  for (const [key, val] of Object.entries(updates || {})) {
    if (!allowedKeys.has(key)) continue;
    setSetting(key, String(val));
    applied.push(`${key}=${String(val)}`);
  }

  db.prepare(
    `INSERT INTO admin_logs (admin_id, action, target_user_id, details)
     VALUES (?, 'update_settings', NULL, ?)`
  ).run(req.authUser!.id, applied.join(', ').slice(0, 300));

  res.json({ ok: true, settings: getAllSettings() });
});

app.post('/api/admin/backup', requireAdmin, (req: AuthRequest, res) => {
  try {
    const filename = createDatabaseBackup();
    db.prepare(
      `INSERT INTO admin_logs (admin_id, action, target_user_id, details)
       VALUES (?, 'database_backup', NULL, ?)`
    ).run(req.authUser!.id, `Sauvegarde créée : ${filename}`);
    res.json({ ok: true, filename });
  } catch (err) {
    console.error('Backup error:', err);
    res.status(500).json({ error: 'Erreur lors de la sauvegarde.' });
  }
});

// ---------- Vite / Static Production Serving ----------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nexora IA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
