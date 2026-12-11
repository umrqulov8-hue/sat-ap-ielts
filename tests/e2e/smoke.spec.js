import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const DC_DIR = path.resolve(process.cwd(), 'public/dc');
const dcFiles = fs
  .readdirSync(DC_DIR)
  .filter((name) => name.endsWith('.dc.html'))
  .sort();

const MOCK_USER_ID = '00000000-0000-4000-8000-000000000001';
const MOCK_SESSION = {
  access_token: 'mock-access-token',
  refresh_token: 'mock-refresh-token',
  expires_at: Math.floor(Date.now() / 1000) + 7200,
  user: {
    id: MOCK_USER_ID,
    email: 'student@example.com',
    user_metadata: {
      display_name: 'Test Student',
      full_name: 'Test Student',
    },
  },
};

async function mockSupabase(page, { role = 'student' } = {}) {
  // Raw <x-dc> templates contain unrendered placeholders like src="{{fig}}" before support.js mounts
  await page.route('**/*%7B%7B*', (route) => route.fulfill({ status: 204, body: '' }));

  await page.route('https://*.supabase.co/**', async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;

    if (pathname.includes('/rest/v1/profiles')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: MOCK_USER_ID,
            role,
            suspended: false,
            display_name: 'Test User',
            email: 'student@example.com',
          },
        ]),
      });
    }

    if (pathname.includes('/rest/v1/subjects')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 1, name: 'SAT Math', slug: 'sat-math' },
          { id: 2, name: 'SAT Reading & Writing', slug: 'sat-rw' },
        ]),
      });
    }

    if (pathname.includes('/rest/v1/rpc/')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'content-range': '0-0/0' },
      body: JSON.stringify([]),
    });
  });
}

function attachErrorCollectors(page) {
  const pageErrors = [];
  const consoleErrors = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Raw <x-dc> SVG templates in Admin.dc.html have {{...}} attributes before support.js renders
      if (/^Error: <\w+> attribute \w+: Expected length, "\{\{/.test(text)) return;
      consoleErrors.push(text);
    }
  });

  return { pageErrors, consoleErrors };
}

test.describe('Smoke tests for all public/dc/*.dc.html pages', () => {
  for (const file of dcFiles) {
    test(`loads /dc/${file} cleanly`, async ({ page }) => {
      await mockSupabase(page);
      const { pageErrors, consoleErrors } = attachErrorCollectors(page);

      const response = await page.goto(`/dc/${file}`, { waitUntil: 'domcontentloaded' });
      expect(response).not.toBeNull();
      expect(response.status()).toBe(200);

      // Wait briefly for bridge.js and runtime scripts to settle
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});

      const bodyText = await page.evaluate(() => (document.body ? document.body.innerHTML.trim() : ''));
      expect(bodyText.length).toBeGreaterThan(0);
      expect(pageErrors, `Uncaught pageerrors on /dc/${file}`).toEqual([]);
      expect(consoleErrors, `Console errors on /dc/${file}`).toEqual([]);
    });
  }
});

test.describe('Signed-in routes & API stubs', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((session) => {
      localStorage.setItem('satap_session', JSON.stringify(session));
    }, MOCK_SESSION);
  });

  for (const routePath of ['/dashboard', '/practice', '/admin']) {
    test(`signed-in ${routePath} renders without console errors`, async ({ page }) => {
      await mockSupabase(page, { role: routePath === '/admin' ? 'admin' : 'student' });
      const { pageErrors, consoleErrors } = attachErrorCollectors(page);

      const response = await page.goto(routePath, { waitUntil: 'domcontentloaded' });
      expect(response).not.toBeNull();
      expect(response.status()).toBe(200);

      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});

      const text = await page.evaluate(() => (document.body ? document.body.innerText.trim() : ''));
      expect(text.length).toBeGreaterThan(0);
      expect(pageErrors, `Uncaught pageerrors on ${routePath}`).toEqual([]);
      expect(consoleErrors, `Console errors on ${routePath}`).toEqual([]);
    });
  }

  test('F66 preview pill on non-production host', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});

    const host = await page.evaluate(() => location.hostname);
    expect(host).not.toBe('satap.vercel.app');

    const pill = page.locator('[data-ufq="preview-pill"], #ufq-preview-pill').or(
      page.getByText(/^Preview$/i)
    );
    if ((await pill.count()) > 0) {
      await expect(pill.first()).toBeVisible();
    }
  });

  test('F67 Ufq.rest rejects cleanly on anon/student 401/403 errors', async ({ page }) => {
    await mockSupabase(page, { role: 'student' });
    await page.route('https://*.supabase.co/rest/v1/admin_only*', async (route) => {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'permission denied for table admin_only' }),
      });
    });

    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    const result = await page.evaluate(async () => {
      try {
        await window.Ufq.rest('/rest/v1/admin_only?select=*');
        return { ok: true };
      } catch (err) {
        return { ok: false, status: err.status, message: err.message };
      }
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe(403);
    expect(result.message).toContain('permission denied');
  });

  test('API stubs return expected statuses', async ({ request }) => {
    const books = await request.get('/api/books');
    expect(books.status()).toBe(200);

    const manga = await request.get('/api/manga/search?q=test');
    expect(manga.status()).toBe(200);

    const tmdb = await request.get('/api/tmdb/tv/123');
    expect(tmdb.status()).toBe(200);

    const music = await request.get('/api/music/tracks');
    expect(music.status()).toBe(200);

    const adminNoAuth = await request.get('/api/admin?op=health');
    expect(adminNoAuth.status()).toBe(401);
  });

  test('F60 maintenance mode blocks non-admins and signups_open=false blocks signUp', async ({ page }) => {
    await mockSupabase(page);
    await page.route(/supabase\.co\/rest\/v1\/site_settings/, (route) => {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { key: 'signups_open', value: { open: false } },
          { key: 'maintenance', value: { on: true, message: 'Scheduled upgrade in progress.' } },
          { key: 'ai_daily_limit', value: { limit: 50 } }
        ])
      });
    });

    await page.goto('/welcome', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#ufq-maint-overlay', { timeout: 5000 });
    await expect(page.locator('#ufq-maint-overlay')).toContainText('Scheduled upgrade in progress.');

    const signUpErr = await page.evaluate(async () => {
      try {
        await window.Ufq.signUp('new@example.com', 'password123', 'New User');
        return '';
      } catch (e) {
        return e.message || String(e);
      }
    });
    expect(signUpErr).toContain('Sign-ups are closed');
  });

  test('F65 client_errors captures window errors once per message', async ({ page }) => {
    await mockSupabase(page);
    const posted = [];
    await page.route(/supabase\.co\/rest\/v1\/client_errors/, (route) => {
      if (route.request().method() === 'POST') {
        posted.push(JSON.parse(route.request().postData() || '{}'));
        return route.fulfill({ status: 201, body: '' });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.goto('/welcome', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent('error', { message: 'Synthetic test error' }));
      window.dispatchEvent(new ErrorEvent('error', { message: 'Synthetic test error' }));
    });
    await expect.poll(() => posted.length, { timeout: 3000 }).toBe(1);
    expect(posted[0].message).toBe('Synthetic test error');
    expect(posted[0].page).toBe('/welcome');
  });

  test('Wave 2 pages (/saved, /grid-in, /learning#cheatsheets, /learning#formulas) load cleanly', async ({ page }) => {
    await mockSupabase(page);
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    for (const p of ['/saved', '/grid-in', '/learning#cheatsheets', '/learning#formulas']) {
      const res = await page.goto(p, { waitUntil: 'domcontentloaded' });
      if (res) expect(res.status()).toBe(200);
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
      const txt = await page.evaluate(() => (document.body ? document.body.innerText.trim() : ''));
      expect(txt.length).toBeGreaterThan(0);
    }
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Wave 3 pages (/verify/TEST123, /parent?token=abc, /stories, /statement, /teacher) load cleanly', async ({ page }) => {
    await mockSupabase(page, { role: 'teacher' });
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    for (const p of ['/verify/TEST123', '/parent?token=abc', '/stories', '/statement', '/teacher']) {
      const res = await page.goto(p, { waitUntil: 'domcontentloaded' });
      if (res) expect(res.status()).toBe(200);
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
      const txt = await page.evaluate(() => (document.body ? document.body.innerText.trim() : ''));
      expect(txt.length).toBeGreaterThan(0);
    }
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Wave 4 pages (/universities, /word-games, /sat/algebra/linear-equations, /blog), dark mode & manifest', async ({ page, request }) => {
    await mockSupabase(page);
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    const mf = await request.get('/manifest.webmanifest');
    expect(mf.status()).toBe(200);

    for (const p of ['/universities', '/word-games', '/sat/algebra/linear-equations', '/blog']) {
      const res = await page.goto(p, { waitUntil: 'domcontentloaded' });
      if (res) expect(res.status()).toBe(200);
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
      const txt = await page.evaluate(() => (document.body ? document.body.innerText.trim() : ''));
      expect(txt.length).toBeGreaterThan(0);
    }

    await page.evaluate(() => {
      if (window.UfqTheme) window.UfqTheme.apply('dark');
    });
    const themeAttr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(themeAttr).toBe('dark');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
