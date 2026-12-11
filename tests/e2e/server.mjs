import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT || 4173);

const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const rewrites = Array.isArray(vercelConfig.rewrites) ? vercelConfig.rewrites : [];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function matchRewrite(pathname) {
  for (const rule of rewrites) {
    const src = rule.source;
    if (!src) continue;
    if (src === pathname) return rule.destination;
    // Handle :param segments like /meet/:roomId or /api/tmdb/tv/:id
    if (src.includes(':')) {
      const pattern = '^' + src.replace(/:[^/]+/g, '([^/]+)') + '$';
      if (new RegExp(pattern).test(pathname)) return rule.destination.split('?')[0];
    }
    // Handle regex-style Vercel routes like /((?!api/|assets/|dc/|...).*)
    if (src.includes('(')) {
      try {
        if (new RegExp('^' + src + '$').test(pathname)) return rule.destination.split('?')[0];
      } catch {
        // ignore invalid regex
      }
    }
  }
  return null;
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  if (pathname === '/api/admin') {
    const op = urlObj.searchParams.get('op');
    if (op === 'health') {
      const auth = req.headers.authorization || '';
      if (!auth.startsWith('Bearer ') || auth.length <= 7) {
        return sendJson(res, 401, { error: 'Unauthorized' });
      }
      return sendJson(res, 200, { ok: true, status: 'healthy' });
    }
    return sendJson(res, 200, { ok: true });
  }
  if (pathname === '/api/books') {
    return sendJson(res, 200, { ok: true, books: [], items: [] });
  }
  if (pathname === '/api/manga' || pathname.startsWith('/api/manga/')) {
    return sendJson(res, 200, { ok: true, results: [], chapters: [], pages: [] });
  }
  if (pathname.startsWith('/api/tmdb/')) {
    return sendJson(res, 200, { ok: true, results: [] });
  }
  if (pathname.startsWith('/api/music/')) {
    return sendJson(res, 200, { ok: true, tracks: [] });
  }
  return sendJson(res, 200, { ok: true });
}

function resolveStatic(relPath) {
  const cleanRel = relPath.replace(/^\/+/, '');
  for (const base of [PUBLIC_DIR, DIST_DIR]) {
    const candidate = path.resolve(base, cleanRel);
    if (!candidate.startsWith(base)) continue;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  let pathname = decodeURIComponent(urlObj.pathname);
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  if (pathname === '/dc/config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(
      `window.UFQ_CONFIG=${JSON.stringify({
        url: process.env.VITE_SUPABASE_URL || 'https://mock.supabase.co',
        key: process.env.VITE_SUPABASE_ANON_KEY || 'mock-anon-key',
        version: 'test',
      })};\n`
    );
    return;
  }

  if (pathname === '/dc/version.json') {
    return sendJson(res, 200, { version: 'test' });
  }

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return handleApi(req, res, urlObj);
  }

  // Direct file lookup first, then vercel.json rewrites
  let filePath = pathname === '/' ? null : resolveStatic(pathname);
  if (!filePath) {
    const dest = matchRewrite(pathname);
    if (dest) {
      if (dest.startsWith('/api/')) {
        const destUrl = new URL(dest, `http://127.0.0.1:${PORT}`);
        return handleApi(req, res, destUrl);
      }
      filePath = resolveStatic(dest);
    }
  }
  if (!filePath && pathname === '/') {
    filePath = resolveStatic('/dc/Main.dc.html') || resolveStatic('/index.html');
  }

  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`E2E static server listening on http://127.0.0.1:${PORT}`);
});
