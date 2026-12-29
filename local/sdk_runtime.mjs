// Zero-dependency local shim for Telegram Serverless `sdk` and `sdk/db`
// Uses Node.js built-in fetch + node:sqlite (Node 22.5+ / 24 LTS).

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync, unlinkSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.LOCAL_DB_PATH || join(__dirname, 'bot.sqlite');
const mediaRoot = process.env.LOCAL_MEDIA_DIR || join(dirname(dbPath), 'media');
mkdirSync(dirname(dbPath), { recursive: true });
mkdirSync(mediaRoot, { recursive: true });

export { mediaRoot };

export const sqlite = new DatabaseSync(dbPath);
sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

// Bootstrap tables matching tgcloud/schema.js
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY,
    user_chat_id INTEGER NOT NULL,
    business_connection_id TEXT,
    is_enabled INTEGER NOT NULL DEFAULT 0,
    lang TEXT NOT NULL DEFAULT 'ru',
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
    plan TEXT NOT NULL DEFAULT 'free',
    subscription_started_at INTEGER,
    subscription_until INTEGER,
    expiry_reminded_until INTEGER,
    trial_used INTEGER NOT NULL DEFAULT 0,
    referred_by INTEGER,
    referral_rewarded INTEGER NOT NULL DEFAULT 0,
    min_edit_diff_chars INTEGER NOT NULL DEFAULT 3,
    nudge_sent INTEGER NOT NULL DEFAULT 0,
    notify_deleted INTEGER NOT NULL DEFAULT 1,
    notify_edited INTEGER NOT NULL DEFAULT 1,
    notify_bulk_delete INTEGER NOT NULL DEFAULT 1,
    notify_profile_change INTEGER NOT NULL DEFAULT 1,
    notify_self_deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_users_business_conn ON users (business_connection_id);

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_user_id INTEGER NOT NULL,
    business_connection_id TEXT NOT NULL,
    chat_id INTEGER NOT NULL,
    message_id INTEGER NOT NULL,
    reply_to_message_id INTEGER,
    sender_id INTEGER,
    sender_name TEXT,
    text TEXT,
    previous_text TEXT,
    media_type TEXT,
    file_id TEXT,
    timestamp INTEGER NOT NULL,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER,
    edited_count INTEGER NOT NULL DEFAULT 0,
    is_saved_media INTEGER NOT NULL DEFAULT 0,
    local_media_path TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_messages_owner_stats ON messages (owner_user_id, is_deleted, timestamp);
  CREATE INDEX IF NOT EXISTS idx_messages_owner_chat_ts ON messages (owner_user_id, chat_id, timestamp);
  CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages (timestamp);

  CREATE TABLE IF NOT EXISTS vip_chats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_user_id INTEGER NOT NULL,
    chat_id INTEGER NOT NULL,
    label TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX IF NOT EXISTS idx_vip_owner_chat ON vip_chats (owner_user_id, chat_id);

  CREATE TABLE IF NOT EXISTS contact_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_user_id INTEGER NOT NULL,
    contact_user_id INTEGER NOT NULL,
    first_name TEXT,
    last_name TEXT,
    username TEXT,
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX IF NOT EXISTS idx_contact_profiles_lookup ON contact_profiles (owner_user_id, contact_user_id);

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    plan_id TEXT NOT NULL,
    stars_amount INTEGER NOT NULL,
    days INTEGER NOT NULL,
    charge_id TEXT NOT NULL,
    paid_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_charge ON payments (charge_id);
  CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments (paid_at);

  CREATE TABLE IF NOT EXISTS trial_claims (
    user_id INTEGER PRIMARY KEY,
    trial_claimed_at INTEGER,
    referral_used_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS bot_state (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
`);

// Safe incremental column migrations for existing local bot.sqlite
for (const colDef of [
  'nudge_sent INTEGER NOT NULL DEFAULT 0',
  'subscription_started_at INTEGER',
  'expiry_reminded_until INTEGER',
  'referral_rewarded INTEGER NOT NULL DEFAULT 0',
  'notify_deleted INTEGER NOT NULL DEFAULT 1',
  'notify_edited INTEGER NOT NULL DEFAULT 1',
  'notify_bulk_delete INTEGER NOT NULL DEFAULT 1',
  'notify_profile_change INTEGER NOT NULL DEFAULT 1',
  'notify_self_deleted INTEGER NOT NULL DEFAULT 0',
]) {
  try {
    sqlite.exec(`ALTER TABLE users ADD COLUMN ${colDef}`);
  } catch {
    // Column already exists
  }
}

for (const colDef of [
  'previous_text TEXT',
  'is_saved_media INTEGER NOT NULL DEFAULT 0',
  'local_media_path TEXT',
]) {
  try {
    sqlite.exec(`ALTER TABLE messages ADD COLUMN ${colDef}`);
  } catch {
    // Column already exists
  }
}

// Safely deduplicate legacy message rows before enforcing uniqueness
try {
  sqlite.exec(`
    DELETE FROM messages
    WHERE id NOT IN (
      SELECT MAX(id) FROM messages
      GROUP BY business_connection_id, chat_id, message_id
    )
  `);
  sqlite.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_lookup ON messages (business_connection_id, chat_id, message_id)`);
} catch {
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_messages_lookup ON messages (business_connection_id, chat_id, message_id)`);
}

// --- Minimal schema DSL matching sdk/db ---
function makeCol(name, kind) {
  const col = { _col: name, _kind: kind, _table: null };
  const chain = {
    primaryKey() { return col; },
    notNull() { return col; },
    default() { return col; },
  };
  return Object.assign(col, chain);
}

export function integer(name) { return makeCol(name, 'integer'); }
export function text(name) { return makeCol(name, 'text'); }
export function index() {
  return { on() { return {}; } };
}

export function table(tableName, cols) {
  const meta = { _tableName: tableName, _cols: cols, _colToProp: {} };
  for (const [prop, col] of Object.entries(cols)) {
    col._table = tableName;
    meta._colToProp[col._col] = prop;
  }
  return Object.assign(meta, cols);
}

// --- Query expressions ---
export function eq(col, val) {
  return { _expr: 'eq', col, val };
}

export function and(...exprs) {
  return { _expr: 'and', exprs: exprs.filter(Boolean) };
}

export function desc(col) {
  return { _order: 'DESC', col };
}

export function sql(strings, ...values) {
  return { _expr: 'sql', strings, values };
}

function compileExpr(expr, params) {
  if (!expr) return '';
  if (expr._expr === 'eq') {
    params.push(expr.val);
    return `${expr.col._col} = ?`;
  }
  if (expr._expr === 'and') {
    const parts = expr.exprs.map((e) => compileExpr(e, params)).filter(Boolean);
    return parts.length ? `(${parts.join(' AND ')})` : '';
  }
  if (expr._expr === 'sql') {
    let out = '';
    for (let i = 0; i < expr.strings.length; i++) {
      out += expr.strings[i];
      if (i < expr.values.length) {
        const v = expr.values[i];
        if (v && v._col) {
          out += v._col;
        } else {
          params.push(v);
          out += '?';
        }
      }
    }
    return out;
  }
  return '';
}

function mapRow(tbl, row) {
  if (!row) return undefined;
  const out = {};
  for (const [colName, val] of Object.entries(row)) {
    const prop = tbl._colToProp[colName] || colName;
    out[prop] = val;
  }
  return out;
}

// --- Minimal query builder matching sdk db ---
export const db = {
  select(projection = null) {
    let tbl = null;
    let whereExpr = null;
    let orderExpr = null;
    let limitVal = null;
    const compileSelect = (params) => {
      if (!projection || typeof projection !== 'object') return '*';
      const parts = [];
      for (const [alias, expr] of Object.entries(projection)) {
        if (expr && expr._col) {
          parts.push(`${expr._col} AS ${alias}`);
        } else {
          parts.push(`${compileExpr(expr, params)} AS ${alias}`);
        }
      }
      return parts.join(', ');
    };
    const builder = {
      from(t) { tbl = t; return builder; },
      where(e) { whereExpr = e; return builder; },
      orderBy(o) { orderExpr = o; return builder; },
      limit(n) { limitVal = Number.isFinite(Number(n)) ? Math.max(0, Math.floor(Number(n))) : null; return builder; },
      async get() {
        const params = [];
        let q = `SELECT ${compileSelect(params)} FROM ${tbl._tableName}`;
        const w = compileExpr(whereExpr, params);
        if (w) q += ` WHERE ${w}`;
        if (orderExpr) q += ` ORDER BY ${orderExpr.col._col} ${orderExpr._order}`;
        q += ' LIMIT 1';
        const row = sqlite.prepare(q).get(...params);
        return projection ? row : mapRow(tbl, row);
      },
      async all() {
        const params = [];
        let q = `SELECT ${compileSelect(params)} FROM ${tbl._tableName}`;
        const w = compileExpr(whereExpr, params);
        if (w) q += ` WHERE ${w}`;
        if (orderExpr) q += ` ORDER BY ${orderExpr.col._col} ${orderExpr._order}`;
        if (limitVal !== null) q += ` LIMIT ${limitVal}`;
        const rows = sqlite.prepare(q).all(...params);
        return projection ? rows : rows.map((r) => mapRow(tbl, r));
      },
    };
    return builder;
  },

  insert(tbl) {
    let vals = {};
    const builder = {
      values(v) { vals = v; return builder; },
      async run() {
        const cols = [];
        const placeholders = [];
        const params = [];
        for (const [prop, val] of Object.entries(vals)) {
          const colMeta = tbl._cols[prop];
          if (!colMeta) continue;
          cols.push(colMeta._col);
          placeholders.push('?');
          params.push(val === undefined ? null : val);
        }
        const q = `INSERT INTO ${tbl._tableName} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`;
        return sqlite.prepare(q).run(...params);
      },
    };
    return builder;
  },

  update(tbl) {
    let vals = {};
    let whereExpr = null;
    const builder = {
      set(v) { vals = v; return builder; },
      where(e) { whereExpr = e; return builder; },
      async run() {
        const sets = [];
        const params = [];
        for (const [prop, val] of Object.entries(vals)) {
          const colMeta = tbl._cols[prop];
          if (!colMeta) continue;
          sets.push(`${colMeta._col} = ?`);
          params.push(val === undefined ? null : val);
        }
        let q = `UPDATE ${tbl._tableName} SET ${sets.join(', ')}`;
        const w = compileExpr(whereExpr, params);
        if (w) q += ` WHERE ${w}`;
        return sqlite.prepare(q).run(...params);
      },
    };
    return builder;
  },

  delete(tbl) {
    let whereExpr = null;
    const builder = {
      where(e) { whereExpr = e; return builder; },
      async run() {
        const params = [];
        let q = `DELETE FROM ${tbl._tableName}`;
        const w = compileExpr(whereExpr, params);
        if (w) q += ` WHERE ${w}`;
        return sqlite.prepare(q).run(...params);
      },
    };
    return builder;
  },
};

// --- Bot API proxy via built-in fetch ---
const MEDIA_METHOD_MAP = {
  photo: { method: 'sendPhoto', field: 'photo', ext: 'jpg', mime: 'image/jpeg' },
  video: { method: 'sendVideo', field: 'video', ext: 'mp4', mime: 'video/mp4' },
  audio: { method: 'sendAudio', field: 'audio', ext: 'mp3', mime: 'audio/mpeg' },
  animation: { method: 'sendAnimation', field: 'animation', ext: 'mp4', mime: 'video/mp4' },
  document: { method: 'sendDocument', field: 'document', ext: 'bin', mime: 'application/octet-stream' },
  voice: { method: 'sendVoice', field: 'voice', ext: 'ogg', mime: 'audio/ogg' },
  video_note: { method: 'sendVideoNote', field: 'video_note', ext: 'mp4', mime: 'video/mp4' },
  sticker: { method: 'sendSticker', field: 'sticker', ext: 'webp', mime: 'image/webp' },
};

async function callBotApi(method, payload = {}) {
  const token = process.env.BOT_TOKEN;
  if (!token) throw new Error('BOT_TOKEN environment variable is not set');
  const isForm = typeof FormData !== 'undefined' && payload instanceof FormData;
  const res = await fetch(`https://api.telegram.org/bot${token}/${String(method)}`, {
    method: 'POST',
    headers: isForm ? undefined : { 'Content-Type': 'application/json' },
    body: isForm ? payload : JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) {
    const err = new Error(data.description || `Bot API error on ${String(method)}`);
    err.error_code = data.error_code;
    err.description = data.description;
    err.parameters = data.parameters;
    throw err;
  }
  return data.result;
}

async function reuploadByFileId(mediaType, chatId, fileId, caption = null, parseMode = 'HTML') {
  const token = process.env.BOT_TOKEN;
  if (!token) throw new Error('BOT_TOKEN environment variable is not set');
  const spec = MEDIA_METHOD_MAP[mediaType];
  if (!spec) throw new Error(`Unsupported media type: ${mediaType}`);

  const fileInfo = await callBotApi('getFile', { file_id: fileId });
  if (!fileInfo?.file_path) {
    throw new Error('getFile returned no file_path');
  }

  const dlRes = await fetch(`https://api.telegram.org/file/bot${token}/${fileInfo.file_path}`);
  if (!dlRes.ok) {
    throw new Error(`File download failed: HTTP ${dlRes.status}`);
  }
  const bytes = await dlRes.arrayBuffer();
  const extMatch = fileInfo.file_path.split('.').pop();
  const filename = `media.${extMatch && extMatch.length <= 5 ? extMatch : spec.ext}`;

  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append(spec.field, new Blob([bytes], { type: spec.mime }), filename);
  if (caption && ['photo', 'video', 'audio', 'animation', 'document', 'voice'].includes(mediaType)) {
    form.append('caption', caption);
    form.append('parse_mode', parseMode);
  }
  return callBotApi(spec.method, form);
}

const MAX_MEDIA_BYTES = 15 * 1024 * 1024; // 15 MB safety cap per saved file
// Keep only lightweight media on the VPS disk; heavy media (video, GIF, documents)
// are forwarded directly to the user's private chat with the bot instead.
const DISK_MEDIA_TYPES = new Set(['photo', 'voice', 'video_note', 'sticker']);

function sanitizeSegment(val) {
  return String(val ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
}

async function saveMediaFile(ownerUserId, fileKey, fileId, mediaType) {
  const token = process.env.BOT_TOKEN;
  if (!token || !fileId || !mediaType) return null;
  if (!DISK_MEDIA_TYPES.has(mediaType)) return null;
  const spec = MEDIA_METHOD_MAP[mediaType];
  if (!spec) return null;

  const safeOwner = sanitizeSegment(ownerUserId);
  const safeKey = sanitizeSegment(fileKey);
  if (!safeOwner || !safeKey) return null;

  const fileInfo = await callBotApi('getFile', { file_id: fileId });
  if (!fileInfo?.file_path) return null;
  if (fileInfo.file_size && Number(fileInfo.file_size) > MAX_MEDIA_BYTES) return null;

  const dlRes = await fetch(`https://api.telegram.org/file/bot${token}/${fileInfo.file_path}`);
  if (!dlRes.ok) return null;

  const bytes = Buffer.from(await dlRes.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_MEDIA_BYTES) return null;

  const extMatch = fileInfo.file_path.split('.').pop();
  const ext = extMatch && /^[a-zA-Z0-9]{1,5}$/.test(extMatch) ? extMatch.toLowerCase() : spec.ext;
  const relPath = `${safeOwner}/${safeKey}.${ext}`;
  const sep = process.platform === 'win32' ? '\\' : '/';
  const fullPath = resolve(mediaRoot, relPath);
  if (!fullPath.startsWith(resolve(mediaRoot) + sep)) return null;

  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, bytes);
  return relPath;
}

function deleteMediaFile(relPath) {
  if (!relPath) return;
  try {
    const sep = process.platform === 'win32' ? '\\' : '/';
    const fullPath = resolve(mediaRoot, relPath);
    if (!fullPath.startsWith(resolve(mediaRoot) + sep)) return;
    if (existsSync(fullPath)) unlinkSync(fullPath);
  } catch {
    // Best-effort cleanup
  }
}

function deleteUserMedia(ownerUserId) {
  const safeOwner = sanitizeSegment(ownerUserId);
  if (!safeOwner) return;
  try {
    const sep = process.platform === 'win32' ? '\\' : '/';
    const userDir = resolve(mediaRoot, safeOwner);
    if (!userDir.startsWith(resolve(mediaRoot) + sep)) return;
    if (existsSync(userDir)) rmSync(userDir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup
  }
}

export const api = new Proxy(
  {},
  {
    get(_target, method) {
      if (method === '__reuploadByFileId') {
        return reuploadByFileId;
      }
      if (method === '__saveMediaFile') {
        return saveMediaFile;
      }
      if (method === '__deleteMediaFile') {
        return deleteMediaFile;
      }
      if (method === '__deleteUserMedia') {
        return deleteUserMedia;
      }
      return async (payload = {}) => callBotApi(method, payload);
    },
  }
);

// --- Background task queue shim (uses setTimeout locally) ---
const MAX_TIMEOUT_MS = 2_147_483_647; // ~24.85 days (32-bit signed int limit for setTimeout)

export const tasks = {
  async enqueue(name, input = {}, opts = {}) {
    const nowSec = Math.floor(Date.now() / 1000);
    let delayMs = 0;
    if (typeof opts.delay === 'number') {
      delayMs = Math.max(0, opts.delay * 1000);
    } else if (opts.at) {
      const targetSec = opts.at instanceof Date ? opts.at.getTime() / 1000 : Number(opts.at);
      delayMs = Math.max(0, (targetSec - nowSec) * 1000);
    }

    // Long-horizon tasks (e.g. 30/180-day expiry reminders) exceed setTimeout's 32-bit limit
    // and are swept periodically from SQLite by local/run.mjs instead.
    if (delayMs > MAX_TIMEOUT_MS) {
      return;
    }

    setTimeout(async () => {
      try {
        const mod = await import(`../tgcloud/tasks/${name}.js`);
        if (typeof mod.default === 'function') {
          await mod.default(input, {
            task: { name, enqueued_at: nowSec, run_at: Math.floor(Date.now() / 1000) },
          });
        }
      } catch (err) {
        console.error(`[local task:${name}] error:`, err?.message || err);
      }
    }, delayMs);
  },
};
