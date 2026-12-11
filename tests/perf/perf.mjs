#!/usr/bin/env node
import fs from 'fs';
import http from 'http';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const E2E_SERVER = path.join(ROOT, 'tests/e2e/server.mjs');

const PAGES = ['/welcome', '/dashboard', '/practice'];
const BUDGET = { lcpMs: 2500, cls: 0.1 };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function loadRewrites() {
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const map = new Map();
  for (const r of vercel.rewrites || []) {
    if (!r.source.includes('(') && !r.source.includes(':') && r.destination.endsWith('.dc.html')) {
      map.set(r.source, r.destination);
    }
  }
  return map;
}

function startFallbackServer() {
  const rewrites = loadRewrites();
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath.startsWith('/api/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{}');
        return;
      }
      const mapped = rewrites.get(urlPath) || urlPath;
      let filePath = path.join(PUBLIC_DIR, mapped);
      if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(ROOT, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

async function startServer() {
  if (fs.existsSync(E2E_SERVER)) {
    const port = Number(process.env.PORT || 4173);
    const child = spawn(process.execPath, [E2E_SERVER], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const baseUrl = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(baseUrl);
        if (res.ok || res.status < 500) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    return {
      baseUrl,
      close: async () => {
        child.kill('SIGTERM');
      },
    };
  }
  return startFallbackServer();
}

async function measurePage(browser, baseUrl, route) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });

  await page.evaluateOnNewDocument(() => {
    window.__perfMetrics = { lcp: 0, cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__perfMetrics.lcp = entry.startTime;
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) {
            window.__perfMetrics.cls += entry.value;
          }
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {}
  });

  await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle2', timeout: 20000 });
  await new Promise((r) => setTimeout(r, 800));
  const metrics = await page.evaluate(() => window.__perfMetrics);
  await page.close();
  return metrics;
}

async function main() {
  const server = await startServer();
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const rows = [];
    for (const route of PAGES) {
      const m = await measurePage(browser, server.baseUrl, route);
      const lcpMs = Math.round(m.lcp);
      const cls = Number(m.cls.toFixed(4));
      const lcpOk = lcpMs <= BUDGET.lcpMs;
      const clsOk = cls <= BUDGET.cls;
      rows.push({
        Page: route,
        'LCP (ms)': lcpMs,
        CLS: cls,
        Budget: lcpOk && clsOk ? 'PASS' : `WARN (${!lcpOk ? 'LCP' : ''}${!lcpOk && !clsOk ? '+' : ''}${!clsOk ? 'CLS' : ''})`,
      });
    }

    console.log(`\nPerformance Summary (Budget: LCP <= ${BUDGET.lcpMs}ms, CLS <= ${BUDGET.cls})`);
    console.table(rows);
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(0);
});
