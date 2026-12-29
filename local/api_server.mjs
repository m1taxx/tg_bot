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

const ENDPOINTS = {
  getArchive: () => import('../tgcloud/endpoints/getArchive.js'),
  getStats: () => import('../tgcloud/endpoints/getStats.js'),
  toggleSetting: () => import('../tgcloud/endpoints/toggleSetting.js'),
  createProInvoice: () => import('../tgcloud/endpoints/createProInvoice.js'),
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

const server = http.createServer(async (req, res) => {
  const pathname = (req.url || '/').split('?')[0];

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

  if (req.method === 'GET' && pathname === '/health') {
    return sendJson(res, 200, { ok: true });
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
      return sendJson(res, 200, result);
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
