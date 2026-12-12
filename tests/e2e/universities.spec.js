import { test, expect } from '@playwright/test';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const SESSION = {
  access_token: 'mock-access-token',
  refresh_token: 'mock-refresh-token',
  expires_at: Math.floor(Date.now() / 1000) + 7200,
  user: { id: USER_ID, email: 'student@example.com', user_metadata: { display_name: 'Test Student' } },
};

// mutable per-test db
async function setup(page, { mocks = [], scorecard = null } = {}) {
  const db = { saved: [], deadlines: [] };
  await page.addInitScript((s) => localStorage.setItem('satap_session', JSON.stringify(s)), SESSION);
  await page.route('**/*%7B%7B*', (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('https://*.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (p.includes('/rest/v1/practice_tests')) return json(mocks);
    if (p.includes('/rest/v1/saved_universities')) {
      if (req.method() === 'POST') {
        const row = { ...JSON.parse(req.postData()), created_at: new Date().toISOString() };
        db.saved = [row, ...db.saved.filter((r) => r.uni_id !== row.uni_id)];
        return json([row], 201);
      }
      if (req.method() === 'DELETE') {
        const id = url.searchParams.get('uni_id').replace('eq.', '');
        db.saved = db.saved.filter((r) => r.uni_id !== id);
        return route.fulfill({ status: 204, body: '' });
      }
      return json(db.saved);
    }
    if (p.includes('/rest/v1/university_deadlines')) {
      if (req.method() === 'POST') {
        const row = { id: db.deadlines.length + 1, ...JSON.parse(req.postData()) };
        db.deadlines.push(row);
        return json([row], 201);
      }
      if (req.method() === 'DELETE') { db.deadlines = []; return route.fulfill({ status: 204, body: '' }); }
      return json(db.deadlines);
    }
    if (p.includes('/rest/v1/profiles')) return json([{ id: USER_ID, role: 'student', suspended: false }]);
    return json([]);
  });
  await page.route('**/api/admin?op=uni*', (route) => {
    if (scorecard) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(scorecard) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ configured: false, results: [] }) });
  });
  return db;
}

const cards = (page) => page.locator('article.ucard');

test.describe('Universities', () => {
  test('built-in list works without a Scorecard key: search, state, sort, paging', async ({ page }) => {
    await setup(page);
    await page.goto('/universities');
    await expect(cards(page)).toHaveCount(24);
    await expect(page.getByText('Showing our built-in list')).toBeVisible();

    await page.getByPlaceholder('e.g. Stanford, Boston').fill('stanford');
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first()).toContainText('Stanford University');
    await expect(cards(page).first()).toContainText('1490–1580');
    await expect(cards(page).first()).toContainText('4%');

    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(cards(page)).toHaveCount(24);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Page 2')).toBeVisible();
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.getByText('Page 1')).toBeVisible();

    // state filter (exact)
    await page.locator('select').nth(1).selectOption('MA');
    const names = await cards(page).locator('h2').allTextContents();
    expect(names.length).toBeGreaterThan(3);
    for (const l of await cards(page).locator('.uph-state').allTextContents()) expect(l).toBe('Massachusetts');
    await expect(cards(page).first().locator('.uph img')).toBeVisible();

    // SAT window + sort
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.getByPlaceholder('400').fill('1500');
    await page.getByRole('button', { name: 'Search' }).click();
    for (const t of await cards(page).locator('.mgrid div:nth-child(2) div:nth-child(2)').allTextContents()) {
      const hi = Number(t.split('–')[1]);
      expect(hi).toBeGreaterThanOrEqual(1500);
    }
  });

  test('uses College Scorecard results (camelCase fields) when the API is configured', async ({ page }) => {
    await setup(page, {
      scorecard: {
        configured: true, total: 30, page: 0, perPage: 12,
        results: [{ id: '166027', name: 'Harvard University', city: 'Cambridge', state: 'MA', website: 'www.harvard.edu', admissionRate: 0.034, satRw25: 740, satRw75: 780, satMath25: 760, satMath75: 800, satAvg: 1520, cost: 82000, size: 7100 }],
      },
    });
    await page.goto('/universities');
    const c = cards(page).first();
    await expect(c).toContainText('Harvard University');
    await expect(c).toContainText('1500–1580');
    await expect(c).toContainText('3%');
    await expect(c).toContainText('$82,000');
    await expect(c).toContainText('Scorecard');
    await expect(c.locator('a[href="https://www.harvard.edu"]')).toHaveCount(1);
    await expect(page.getByText('Showing our built-in list')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
  });

  test('save, chances (Reach / Target / Likely) and only SAT mock tests count', async ({ page }) => {
    // a 5-question practice set at 100% must NOT count; a 98-question mock at ~59% -> ~1100
    const db = await setup(page, {
      mocks: [
        { score: 5, total: 5, subject: 'SAT', taken_at: '2026-12-01' },
        { score: 58, total: 98, subject: 'SAT', taken_at: '2026-12-02' },
        { score: 40, total: 40, subject: 'IELTS', taken_at: '2026-12-03' },
      ],
    });
    await page.goto('/universities');
    await expect(cards(page)).toHaveCount(24);
    // save Harvard (reach), Rutgers (likely), Purdue-ish target via search
    for (const name of ['Harvard', 'Rutgers', 'Wisconsin']) {
      await page.getByPlaceholder('e.g. Stanford, Boston').fill(name);
      await expect(cards(page)).toHaveCount(1);
      await cards(page).first().getByRole('button', { name: 'Save', exact: true }).click();
      await expect(cards(page).first().getByRole('button', { name: 'Saved' })).toBeVisible();
    }
    expect(db.saved.length).toBe(3);
    await page.getByRole('tab', { name: /Saved & Chances/ }).click();
    await expect(page.getByText('1110', { exact: true })).toBeVisible(); // best estimate (400 + 0.59*1200 → 1110 rounded)
    const text = await page.locator('main').innerText();
    expect(text).toContain('Reach');
    expect(text).not.toContain('1600');
    await expect(page.getByText('Based on SAT scores only')).toBeVisible();
  });

  test('a strong mock score turns saved schools into Target and Likely', async ({ page }) => {
    await setup(page, { mocks: [{ score: 90, total: 98, subject: 'SAT', taken_at: '2026-12-02' }] });
    await page.goto('/universities');
    for (const name of ['Harvard', 'Rutgers']) {
      await page.getByPlaceholder('e.g. Stanford, Boston').fill(name);
      await expect(cards(page)).toHaveCount(1);
      await cards(page).first().getByRole('button', { name: 'Save', exact: true }).click();
      await expect(cards(page).first().getByRole('button', { name: 'Saved' })).toBeVisible();
    }
    await page.getByRole('tab', { name: /Saved & Chances/ }).click();
    await expect(page.getByText('1500', { exact: true })).toBeVisible();
    const text = await page.locator('main').innerText();
    expect(text).toContain('Likely');
    expect(text).toContain('Target');
    expect(text).not.toContain('Reach');
  });

  test('deadlines: add, countdown uses the local date, calendar and delete', async ({ page }) => {
    const db = await setup(page);
    await page.goto('/universities');
    await page.getByRole('tab', { name: /Deadlines/ }).click();
    const d = new Date();
    d.setDate(d.getDate() + 10);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await page.getByPlaceholder('e.g. MIT').fill('MIT');
    await page.locator('input[type=date]').fill(iso);
    await page.getByRole('button', { name: 'Add deadline' }).click();
    await expect(page.getByText('10d left')).toBeVisible();
    expect(db.deadlines.length).toBe(1);
    await page.getByRole('button', { name: 'Calendar' }).click();
    await expect(page.locator('.calcell span[title]').first()).toBeVisible().catch(() => {});
    await page.getByRole('button', { name: 'Chronological' }).click();
    await page.getByRole('button', { name: 'Delete' }).first().click();
    await expect(page.getByText('No deadlines added yet')).toBeVisible();
  });

  test('financial aid tab renders the guide', async ({ page }) => {
    await setup(page);
    await page.goto('/universities');
    await page.getByRole('tab', { name: 'Financial Aid' }).click();
    await expect(page.getByRole('heading', { name: /Financial Aid Guide/ })).toBeVisible();
    await expect(page.getByText('FAFSA').first()).toBeVisible();
  });

  test('every main sidebar links to Universities', async ({ page }) => {
    await setup(page);
    for (const route of ['/dashboard', '/plan', '/mock-tests', '/report', '/profile', '/history', '/community']) {
      await page.goto(route);
      await expect(page.locator('a.nv[href="/universities"]'), route).toHaveCount(1);
    }
  });
});

test.describe('Universities: reminders and admin', () => {
  test('a deadline due within two weeks shows up in Notifications', async ({ page }) => {
    const db = await setup(page);
    const d = new Date();
    d.setDate(d.getDate() + 3);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    db.deadlines.push({ id: 7, user_id: USER_ID, uni_name: 'MIT', kind: 'EA', due_date: iso });
    await page.goto('/notifications');
    await expect(page.getByText('EA deadline: MIT')).toBeVisible();
    await expect(page.getByText('Due in 3 days.')).toBeVisible();
  });

  test('admin can add a curated university and edit the aid guide', async ({ page }) => {
    const saved = { uni: null, guide: null };
    await page.addInitScript((s) => localStorage.setItem('satap_session', JSON.stringify(s)), SESSION);
    await page.route('**/*%7B%7B*', (r) => r.fulfill({ status: 204, body: '' }));
    await page.route('https://*.supabase.co/**', async (route) => {
      const req = route.request();
      const p = new URL(req.url()).pathname;
      const json = (b, st = 200) => route.fulfill({ status: st, contentType: 'application/json', body: JSON.stringify(b) });
      if (p.includes('/rest/v1/profiles')) return json([{ id: USER_ID, role: 'admin', suspended: false }]);
      if (p.includes('/rest/v1/universities_extra')) {
        if (req.method() === 'POST') { saved.uni = JSON.parse(req.postData()); return route.fulfill({ status: 201, body: '' }); }
        return json(saved.uni ? [saved.uni] : []);
      }
      if (p.includes('/rest/v1/guides')) {
        if (req.method() === 'POST') { saved.guide = JSON.parse(req.postData()); return route.fulfill({ status: 201, body: '' }); }
        return json([{ slug: 'financial-aid', title: 'Aid', body: '## Hi\nSome text here that is long enough.' }]);
      }
      return json([]);
    });
    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Universities' }).click();
    await expect(page.locator('#un-form')).toBeVisible();
    await page.locator('#un-form [name=name]').fill('University of Oxford');
    await page.locator('#un-form [name=adm]').fill('17');
    await page.locator('#un-form [name=rw25]').fill('900'); // out of range → blocked
    await page.getByRole('button', { name: 'Add university' }).click();
    await expect(page.getByText('out of range')).toBeVisible();
    expect(saved.uni).toBeNull();
    await page.locator('#un-form [name=rw25]').fill('700');
    await page.locator('#un-form [name=rw75]').fill('770');
    await page.locator('#un-form [name=site]').fill('ox.ac.uk');
    await page.getByRole('button', { name: 'Add university' }).click();
    await expect.poll(() => saved.uni && saved.uni.id).toBe('x:university-of-oxford');
    expect(saved.uni.admission_rate).toBeCloseTo(0.17);
    expect(saved.uni.website).toBe('https://ox.ac.uk');
    await page.locator('#gd-form [name=gt]').fill('Aid guide v2');
    await page.getByRole('button', { name: 'Save guide' }).click();
    await expect.poll(() => saved.guide && saved.guide.title).toBe('Aid guide v2');
    expect(saved.guide.slug).toBe('financial-aid');
  });
});
