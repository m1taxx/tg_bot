import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Auto-load optional root .env (BOT_TOKEN, LOCAL_DB_PATH, PORT, etc.)
const envPath = path.join(ROOT, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('BOT_TOKEN is missing');
  process.exit(1);
}

const PORT = Number(process.env.PORT || 3000);
const HTML_PATH = path.join(ROOT, 'miniapp', 'index.html');
const ADMIN_HTML_PATH = path.join(ROOT, 'miniapp', 'admin.html');

const ENDPOINTS = {
  getAllChats: () => import('../tgcloud/endpoints/getAllChats.js'),
  deleteChatData: () => import('../tgcloud/endpoints/deleteChatData.js'),
  getArchive: () => import('../tgcloud/endpoints/getArchive.js'),
  getChatHistory: () => import('../tgcloud/endpoints/getChatHistory.js'),
  getStats: () => import('../tgcloud/endpoints/getStats.js'),
  toggleSetting: () => import('../tgcloud/endpoints/toggleSetting.js'),
  createProInvoice: () => import('../tgcloud/endpoints/createProInvoice.js'),
  getAdminDashboard: () => import('../tgcloud/endpoints/getAdminDashboard.js'),
};

function verifyInitData(rawInitData) {
  if (!rawInitData || typeof rawInitData !== 'string') {
    return { user: null, error: 'missing initData header' };
  }
  const params = new URLSearchParams(rawInitData);
  const hash = params.get('hash');
  if (!hash) return { user: null, error: 'missing hash in initData' };
  params.delete('hash');

  const pairs = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const computed = crypto.createHmac('sha256', secretKey).update(pairs).digest('hex');

  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { user: null, error: 'HMAC signature mismatch (check BOT_TOKEN in .env)' };
  }

  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) {
    return { user: null, error: `expired auth_date (${authDate})` };
  }

  try {
    const user = JSON.parse(params.get('user') || 'null');
    if (!user?.id) return { user: null, error: 'missing user.id' };
    return { user, error: null };
  } catch {
    return { user: null, error: 'invalid user JSON' };
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 100_000) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const MIME_BY_EXT = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  pdf: 'application/pdf',
};

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
  const pathname = urlObj.pathname;

  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    const html = fs.readFileSync(HTML_PATH, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
    res.end(html);
    return;
  }

  if (req.method === 'GET' && (pathname === '/admin' || pathname === '/admin.html')) {
    const html = fs.readFileSync(ADMIN_HTML_PATH, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
    res.end(html);
    return;
  }

  if (req.method === 'GET' && pathname === '/health') {
    return sendJson(res, 200, { ok: true });
  }

  const STATIC_ASSETS = {
    '/cat_mascot.webp': { file: 'cat_mascot.webp', mime: 'image/webp' },
    '/snow_drift.webp': { file: 'snow_drift.webp', mime: 'image/webp' },
  };
  if (req.method === 'GET' && Object.prototype.hasOwnProperty.call(STATIC_ASSETS, pathname)) {
    const asset = STATIC_ASSETS[pathname];
    const assetPath = path.join(ROOT, 'miniapp', asset.file);
    if (!fs.existsSync(assetPath)) {
      res.writeHead(404);
      res.end();
      return;
    }
    const stat = fs.statSync(assetPath);
    res.writeHead(200, {
      'Content-Type': asset.mime,
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=604800',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(assetPath).pipe(res);
    return;
  }

  if (req.method === 'GET' && pathname.startsWith('/api/media/')) {
    const msgId = Number(pathname.slice('/api/media/'.length));
    if (!Number.isInteger(msgId) || msgId <= 0) {
      return sendJson(res, 400, { ok: false, error: 'Invalid media ID' });
    }

    const authHeader = String(req.headers['authorization'] || '');
    const tmaToken = authHeader.toLowerCase().startsWith('tma ') ? authHeader.slice(4).trim() : '';
    const rawInitData =
      req.headers['x-telegram-init-data'] ||
      tmaToken ||
      urlObj.searchParams.get('initData') ||
      '';

    const { user: tgUser, error: authErr } = verifyInitData(rawInitData);
    if (!tgUser?.id) {
      return sendJson(res, 401, { ok: false, error: authErr || 'Invalid Telegram initData' });
    }

    try {
      const [{ api, db, mediaRoot }, { and, eq }, { messages }, { getUserById, isProActive }] =
        await Promise.all([
          import('sdk'),
          import('sdk/db'),
          import('../tgcloud/schema.js'),
          import('../tgcloud/lib/db_helpers.js'),
        ]);

      const user = await getUserById(tgUser.id);
      if (!isProActive(user)) {
        return sendJson(res, 403, { ok: false, error: 'Pro required' });
      }

      const row = await db
        .select()
        .from(messages)
        .where(and(eq(messages.id, msgId), eq(messages.ownerUserId, tgUser.id)))
        .get();
      if (!row || !row.mediaType) {
        return sendJson(res, 404, { ok: false, error: 'Media not found' });
      }

      let relPath = row.localMediaPath;
      let fullPath = relPath ? path.resolve(mediaRoot, relPath) : null;
      const safeRoot = path.resolve(mediaRoot) + path.sep;

      if ((!fullPath || !fullPath.startsWith(safeRoot) || !fs.existsSync(fullPath)) && row.fileId && typeof api.__saveMediaFile === 'function') {
        const cached = await api.__saveMediaFile(tgUser.id, `msg_${row.id}`, row.fileId, row.mediaType).catch(() => null);
        if (cached) {
          relPath = cached;
          fullPath = path.resolve(mediaRoot, cached);
          await db
            .update(messages)
            .set({ localMediaPath: cached })
            .where(and(eq(messages.id, row.id), eq(messages.ownerUserId, tgUser.id)))
            .run()
            .catch(() => {});
        }
      }

      if (!fullPath || !fullPath.startsWith(safeRoot) || !fs.existsSync(fullPath)) {
        return sendJson(res, 404, { ok: false, error: 'Media file unavailable' });
      }

      const ext = path.extname(fullPath).slice(1).toLowerCase();
      const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
      const stat = fs.statSync(fullPath);
      const totalSize = stat.size;
      const rangeHeader = req.headers['range'];

      if (rangeHeader) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
        if (m) {
          const start = m[1] ? Number(m[1]) : 0;
          const end = m[2] ? Math.min(totalSize - 1, Number(m[2])) : totalSize - 1;
          if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end >= start && start < totalSize) {
            res.writeHead(206, {
              'Content-Type': mime,
              'Content-Range': `bytes ${start}-${end}/${totalSize}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': end - start + 1,
              'Cache-Control': 'private, max-age=86400',
              'X-Content-Type-Options': 'nosniff',
            });
            fs.createReadStream(fullPath, { start, end }).pipe(res);
            return;
          }
        }
      }

      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': totalSize,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      });
      fs.createReadStream(fullPath).pipe(res);
      return;
    } catch (err) {
      console.error('API media error:', err?.message || err);
      return sendJson(res, 500, { ok: false, error: 'Failed to load media' });
    }
  }

  if (req.method === 'GET' && pathname.startsWith('/api/avatar/')) {
    const targetUserId = Number(pathname.slice('/api/avatar/'.length));
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return sendJson(res, 400, { ok: false, error: 'Invalid user ID' });
    }

    const authHeader = String(req.headers['authorization'] || '');
    const tmaToken = authHeader.toLowerCase().startsWith('tma ') ? authHeader.slice(4).trim() : '';
    const rawInitData =
      req.headers['x-telegram-init-data'] ||
      tmaToken ||
      urlObj.searchParams.get('initData') ||
      '';

    const { user: tgUser, error: authErr } = verifyInitData(rawInitData);
    if (!tgUser?.id) {
      return sendJson(res, 401, { ok: false, error: authErr || 'Invalid Telegram initData' });
    }

    try {
      const [{ api, db, mediaRoot }, { and, eq, sql }, { messages, contactProfiles }] =
        await Promise.all([
          import('sdk'),
          import('sdk/db'),
          import('../tgcloud/schema.js'),
        ]);

      // Authorize: own avatar or a contact present in this owner's isolated archive/profiles
      if (Number(targetUserId) !== Number(tgUser.id)) {
        const [msgHit, profileHit] = await Promise.all([
          db
            .select({ id: messages.id })
            .from(messages)
            .where(
              and(
                eq(messages.ownerUserId, tgUser.id),
                sql`(${messages.senderId} = ${targetUserId} OR ${messages.chatId} = ${targetUserId})`
              )
            )
            .limit(1)
            .get(),
          db
            .select({ id: contactProfiles.id })
            .from(contactProfiles)
            .where(
              and(
                eq(contactProfiles.ownerUserId, tgUser.id),
                eq(contactProfiles.contactUserId, targetUserId)
              )
            )
            .limit(1)
            .get(),
        ]);
        if (!msgHit && !profileHit) {
          return sendJson(res, 403, { ok: false, error: 'Forbidden' });
        }
      }

      const avatarDir = path.join(mediaRoot, 'avatars');
      const avatarPath = path.resolve(avatarDir, `${targetUserId}.jpg`);
      const safeAvatarDir = path.resolve(avatarDir) + path.sep;
      if (!avatarPath.startsWith(safeAvatarDir)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid path' });
      }

      const AVATAR_TTL_MS = 7 * 86400 * 1000;
      if (fs.existsSync(avatarPath)) {
        const st = fs.statSync(avatarPath);
        if (st.size > 0 && Date.now() - st.mtimeMs < AVATAR_TTL_MS) {
          res.writeHead(200, {
            'Content-Type': 'image/jpeg',
            'Content-Length': st.size,
            'Cache-Control': 'private, max-age=86400',
            'X-Content-Type-Options': 'nosniff',
          });
          fs.createReadStream(avatarPath).pipe(res);
          return;
        }
      }

      globalThis.__avatarMissCache = globalThis.__avatarMissCache || new Map();
      const missTs = globalThis.__avatarMissCache.get(targetUserId);
      if (missTs && Date.now() - missTs < 6 * 3600 * 1000) {
        res.writeHead(404, { 'Cache-Control': 'private, max-age=3600' });
        res.end();
        return;
      }

      const token = process.env.BOT_TOKEN;
      if (!token) {
        res.writeHead(404);
        res.end();
        return;
      }

      const photos = await api.getUserProfilePhotos({ user_id: targetUserId, limit: 1 }).catch(() => null);
      const sizes = photos?.photos?.[0];
      if (!Array.isArray(sizes) || sizes.length === 0) {
        globalThis.__avatarMissCache.set(targetUserId, Date.now());
        res.writeHead(404, { 'Cache-Control': 'private, max-age=3600' });
        res.end();
        return;
      }

      const chosen = sizes.find((s) => (s.width || 0) >= 160) || sizes[0];
      const fileInfo = await api.getFile({ file_id: chosen.file_id }).catch(() => null);
      if (!fileInfo?.file_path) {
        globalThis.__avatarMissCache.set(targetUserId, Date.now());
        res.writeHead(404);
        res.end();
        return;
      }

      const dlRes = await fetch(`https://api.telegram.org/file/bot${token}/${fileInfo.file_path}`);
      if (!dlRes.ok) {
        globalThis.__avatarMissCache.set(targetUserId, Date.now());
        res.writeHead(404);
        res.end();
        return;
      }

      const buf = Buffer.from(await dlRes.arrayBuffer());
      if (buf.length === 0 || buf.length > 512 * 1024) {
        globalThis.__avatarMissCache.set(targetUserId, Date.now());
        res.writeHead(404);
        res.end();
        return;
      }

      fs.mkdirSync(avatarDir, { recursive: true });
      fs.writeFileSync(avatarPath, buf);
      globalThis.__avatarMissCache.delete(targetUserId);

      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Content-Length': buf.length,
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(buf);
      return;
    } catch (err) {
      console.error('API avatar error:', err?.message || err);
      res.writeHead(404);
      res.end();
      return;
    }
  }

  if (req.method === 'POST' && pathname.startsWith('/api/')) {
    const name = pathname.slice(5);
    if (!ENDPOINTS[name]) return sendJson(res, 404, { ok: false, error: 'Unknown endpoint' });

    let payload = {};
    try {
      payload = await readJson(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: String(err?.message || 'Invalid JSON') });
    }

    const authHeader = String(req.headers['authorization'] || '');
    const tmaToken = authHeader.toLowerCase().startsWith('tma ') ? authHeader.slice(4).trim() : '';
    const rawInitData = req.headers['x-telegram-init-data'] || tmaToken || payload?.initData || '';

    const { user: tgUser, error: authErr } = verifyInitData(rawInitData);
    if (!tgUser?.id) {
      console.error(`API ${name} auth failed:`, authErr);
      return sendJson(res, 401, { ok: false, error: authErr || 'Invalid Telegram initData' });
    }

    try {
      const { initData: _ignore, ...endpointPayload } = payload || {};
      const mod = await ENDPOINTS[name]();
      const result = await mod.default(endpointPayload, { initData: { user: tgUser } });
      const httpStatus = Number.isInteger(result?.status) ? result.status : 200;
      return sendJson(res, httpStatus, result);
    } catch (err) {
      console.error(`API ${name} error:`, err?.message || err);
      return sendJson(res, 500, { ok: false, error: String(err?.message || 'Internal error') });
    }
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Mini App API listening on port ${PORT} (db=${process.env.LOCAL_DB_PATH || 'local/bot.sqlite'})`);
});
