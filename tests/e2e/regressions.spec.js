// Guards for bugs found in the v4 review. They read source files, so they run in milliseconds and need no browser.
import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')

test('service worker opens pages and scripts from its saved copy at once and renews them in the background', () => {
  const sw = read('public/sw.js')
  expect(sw).toContain("'ufq-shell-v3'")
  expect(sw).toMatch(/const APP_ROUTE = .*universities/)
  const swr = sw.slice(sw.indexOf('if (isPage || isAsset)'))
  expect(swr.indexOf('cache.match(key)')).toBeGreaterThan(-1)
  expect(swr.indexOf('if (hit) return hit')).toBeGreaterThan(-1)
  expect(sw).toContain("'/dc/version.json'") // a new deploy empties the saved copies and tells the open pages
  expect(sw).toContain('ufq-new-version')
  expect(sw).toMatch(/!res\.redirected/)
  expect(read('public/dc/bridge.js')).toContain("type: 'ufq-warm'")
})

test('every admin tab script mounts when its pane appears (the Stories tab once never did)', () => {
  const files = fs.readdirSync(path.join(root, 'public/dc')).filter((f) => /^admin-.+\.js$/.test(f))
  expect(files.length).toBeGreaterThan(10)
  for (const f of files) expect(read('public/dc/' + f), f).toContain('MutationObserver')
})

test('every admin pane has a script and a tab entry', () => {
  const admin = read('public/dc/Admin.dc.html')
  const panes = [...admin.matchAll(/id="(ufq-admin-[a-z-]+)"/g)].map((m) => m[1])
  expect(panes.length).toBeGreaterThan(10)
  for (const id of panes) {
    const owner = fs.readdirSync(path.join(root, 'public/dc')).filter((f) => /^admin-.+\.js$/.test(f)).find((f) => read('public/dc/' + f).includes(id))
    expect(owner, 'no script mounts ' + id).toBeTruthy()
    expect(admin, 'script not loaded for ' + id).toContain('/dc/' + owner)
  }
})

test('the public SEO page asks only for columns that exist on questions', () => {
  const page = read('public/dc/SatTopic.dc.html')
  const select = page.match(/questions\?select=([a-z_,]+)/)[1].split(',')
  const real = ['id', 'question_text', 'options', 'skill', 'public_sample', 'hidden']
  for (const c of select) expect(real, c).toContain(c)
})

test('scheduled jobs that the code defines are on a schedule', () => {
  const cron = JSON.parse(read('vercel.json')).crons.map((c) => c.path)
  for (const p of ['/api/reminders?op=leagues', '/api/reminders?op=spam', '/api/reminders?op=admin-digest', '/api/admin?op=calibrate', '/api/admin?op=backup', '/api/reminders']) {
    expect(cron, p).toContain(p)
  }
})

test('fix migration locks the doors the review found open', () => {
  const sql = read('supabase/migrations/20261219_v4_fixes.sql')
  const xp = sql.slice(sql.indexOf('function public.xp_award'), sql.indexOf('-- 2. Certificates'))
  expect(xp).not.toMatch(/when 'referral'/)
  expect(sql).toMatch(/revoke insert, update, delete on public\.certificates/)
  expect(sql).toMatch(/revoke insert, update on public\.league_members/)
  expect(sql).toMatch(/revoke insert, update, delete on public\.assignment_status/)
  expect(sql).toMatch(/function public\.issue_certificates/)
  expect(sql).toMatch(/function public\.complete_assignment/)
  expect(sql).not.toMatch(/updated_at\s*=\s*now\(\)\s*\n\s*where id = p_id/) // feedback has no updated_at column
})

test('feedback_reply no longer writes a column that does not exist', () => {
  const sql = read('supabase/migrations/20261214_feedback_reply_fix.sql').replace(/^--.*$/gm, '')
  expect(sql).not.toMatch(/updated_at/)
})

test('every serverless function loads (a bad import takes the whole function, and its crons, down)', async () => {
  const files = []
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') && files.push(path.join(d, e.name))))
  walk(path.join(root, 'api'))
  expect(files.length).toBeGreaterThan(8)
  for (const f of files) {
    const mod = await import(f)
    expect(typeof mod.default, f).toBe('function')
  }
})

test('snow waits for <body>: a cached script that runs early crashed it in Safari, so the snow vanished after navigation', () => {
  const snow = read('public/dc/snow.js')
  expect(snow).toMatch(/if \(document\.body\) main\(\); else document\.addEventListener\('DOMContentLoaded', main\)/)
})

test('every app page shows the same side menu, in the same order, so buttons never jump between pages', () => {
  const dir = path.join(root, 'public/dc')
  const lists = {}
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.dc.html') && n !== 'Teacher.dc.html')) {
    const m = /<aside class="side[^"]*"[^>]*>([\s\S]*?)<\/aside>/.exec(fs.readFileSync(path.join(dir, f), 'utf8'))
    if (!m || !/class="nv"/.test(m[1])) continue
    lists[f] = [...m[1].matchAll(/<a class="nv" href="([^"]+)"/g)].map((x) => x[1]).filter((h) => h !== '/help').join(' ')
  }
  const names = Object.keys(lists)
  expect(names.length).toBeGreaterThan(20)
  const first = lists[names[0]]
  expect(first).toContain('/universities')
  for (const n of names) expect(lists[n], n).toBe(first)
})

test('snow holder in the side menu takes no auto margin (it lifted Profile off the bottom)', () => {
  const snow = read('public/dc/snow.js')
  expect(snow).not.toMatch(/'bottom:0;height:0;margin-top:auto/)
})

test('push_subscriptions repair migration adds the columns the code writes and reads', () => {
  const sql = read('supabase/migrations/20261220_push_subscriptions_fix.sql')
  expect(sql).toMatch(/add column if not exists endpoint/)
  expect(sql).toMatch(/add column if not exists keys/)
  expect(sql).toMatch(/create unique index if not exists push_subscriptions_endpoint_key/) // on_conflict=endpoint needs it
  expect(read('public/dc/app-extras.js')).toContain('push_subscriptions?on_conflict=endpoint')
})

test('card frost waits for the card to be seen and plays slowly; background snow fades in on every page', () => {
  const js = read('public/dc/snow.js')
  expect(js).toMatch(/ufq-snow-host:not\(\.ufq-in\)[^']*animation-play-state:paused/)
  expect(js).toMatch(/ufqFrostIn 2\.2s/)
  expect(js).not.toMatch(/ufq-snow-seen'\)\) \{ fall\.style/) // no skipping of the fade on later pages
  expect(js).toContain("fall.style.transition = 'opacity 1.4s ease'")
})

test('data pages are held back until their first requests settle, and empty script placeholders take no gap', () => {
  const js = read('public/dc/bridge.js')
  expect(js).toContain('html.ufq-wait main{opacity:0!important}')
  expect(js).toMatch(/setTimeout\(gRelease,\s*(500|950)\)/) // never longer than 1.3 s
  expect(js).toMatch(/#ufq-announcements:empty,#ufq-live-mock-card:empty,#ufq-homework-card:empty/)
})

test('Friends survives an empty or odd answer from the server', () => {
  const html = read('public/dc/Friends.dc.html')
  expect(html).toContain("!Array.isArray(s.d)")
  expect(html).toContain("['friends', 'incoming', 'outgoing'].forEach")
})

test('only mocks get a SAT score: practice shows a percentage, a mock is 200-800 or 400-1600', async ({ page }) => {
  expect(read('public/dc/Practice.dc.html')).toContain('const isPctPractice = !this._mock;')
  await page.goto('/help')
  const r = await page.evaluate(() => {
    const U = window.Ufq
    return {
      perfect: U.satSection(27, 27, 'hard'), none: U.satSection(0, 27, 'hard'), easyCap: U.satSection(27, 27, 'easy'),
      saved: U.mockScaled({ t: 'Mock 1', sc: 50, max: 98, mock: { s: 1280, max: 1600 } }),
      fullGuess: U.mockScaled({ t: 'Mock 1', sc: 98, max: 98 }),
      sectionGuess: U.mockScaled({ t: 'Mock 1 (Math)', sc: 44, max: 44 }),
    }
  })
  expect(r.perfect).toBe(800)
  expect(r.none).toBe(200)
  expect(r.easyCap).toBe(630)
  expect(r.saved).toMatchObject({ score: 1280, max: 1600 })
  expect(r.fullGuess).toMatchObject({ score: 1600, max: 1600 })
  expect(r.sectionGuess).toMatchObject({ score: 800, max: 800 })
})

test('entrance animations are paused while the page gate hides main, so they play at reveal', () => {
  const js = read('public/dc/bridge.js')
  expect(js).toMatch(/html\.ufq-wait main \*[^`'"]*animation-play-state:paused/)
})

const SESSION = (token, refresh) => ({
  access_token: token, refresh_token: refresh, expires_at: Math.floor(Date.now() / 1000) + 3000,
  user: { id: '00000000-0000-4000-8000-000000000001', email: 's@example.com', user_metadata: {} },
})

async function stubExpiring(page, { refreshWorks }) {
  const seen = { tokens: [], refreshed: 0 }
  await page.route('**/*%7B%7B*', (r) => r.fulfill({ status: 204, body: '' }))
  await page.route('https://*.supabase.co/**', async (route) => {
    const req = route.request(), u = new URL(req.url())
    if (u.pathname.includes('/auth/v1/token')) {
      seen.refreshed++
      if (!refreshWorks) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }) })
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...SESSION('fresh-token', 'r2'), expires_in: 3600 }) })
    }
    const bearer = (req.headers().authorization || '').replace('Bearer ', '')
    if (u.pathname.includes('/rest/v1/questions')) {
      seen.tokens.push(bearer)
      if (bearer !== 'fresh-token') return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST301', message: 'JWT expired' }) })
      return route.fulfill({ status: 206, contentType: 'application/json', headers: { 'content-range': '0-0/123', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }, body: '[]' })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/0' }, body: '[]' })
  })
  return seen
}

test('an expired token is refreshed and the request retried, so counts are real and never a fake "Coming soon" zero', async ({ page }) => {
  const seen = await stubExpiring(page, { refreshWorks: true })
  await page.addInitScript((s) => localStorage.setItem('satap_session', JSON.stringify(s)), SESSION('old-token', 'r1'))
  await page.goto('/help')
  const n = await page.evaluate(() => window.Ufq.restCount('/rest/v1/questions?select=id'))
  expect(n).toBe(123)
  expect(seen.tokens).toEqual(['old-token', 'fresh-token'])
  expect(seen.refreshed).toBe(1)
  const rows = await page.evaluate(() => window.Ufq.rest('/rest/v1/questions?select=id&limit=1'))
  expect(rows).toEqual([])
})

test('a dead sign-in sends the person to the login page instead of leaving empty pages', async ({ page }) => {
  await stubExpiring(page, { refreshWorks: false })
  await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('satap_session', JSON.stringify(s)) } }, SESSION('old-token', 'r1'))
  await page.goto('/dashboard')
  await page.evaluate(() => window.Ufq.restCount('/rest/v1/questions?select=id')).catch(() => {})
  await page.waitForURL('**/auth', { timeout: 5000 })
  expect(await page.evaluate(() => localStorage.getItem('satap_session'))).toBeNull()
})

test('a failed question count is an error, not zero', async ({ page }) => {
  await page.route('**/*%7B%7B*', (r) => r.fulfill({ status: 204, body: '' }))
  await page.route('https://*.supabase.co/**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }))
  await page.goto('/help')
  const out = await page.evaluate(() => window.Ufq.restCount('/rest/v1/questions?select=id').then(() => 'ok', (e) => e.message))
  expect(out).toMatch(/Count failed \(500\)/)
})

test('the loading gate ignores writes, rpc and side checks, and the role check no longer waits for the invite', () => {
  const js = read('public/dc/bridge.js')
  expect(js).toMatch(/gm === 'GET' && !\/\\\/rpc\\\//)
  expect(js).toContain('var checkMe = function ()')
  expect(js).not.toMatch(/claim\.then\(function \(\) \{ return Ufq\.rest\('\/rest\/v1\/profiles\?select=role,suspended/)
})

test('book text: every HTML entity is decoded on the server (named, decimal, hex, twice-encoded)', () => {
  const src = read('api/books.js')
  const a = src.indexOf('const LATIN1'), b = src.indexOf('function pgCover')
  const run = new Function(src.slice(a, b) + '; return { decode, entities }')
  const { decode, entities } = run()
  expect(decode('I&#039;m here')).toBe("I'm here")
  expect(decode('La G&eacute;nisse, la Ch&egrave;vre')).toBe('La Génisse, la Chèvre')
  expect(decode('It&amp;#039;s &quot;ok&quot; &mdash; &#x27;hi&#x27;')).toBe('It\'s "ok" — \'hi\'')
  expect(entities('AT&T and R&D; &unknown;')).toBe('AT&T and R&D; &unknown;')
  expect(read('public/dc/learn.js')).toContain('textContent = plain(text)')
})

test('every built-in university has a campus photo with its credit and licence, and the page loads them', () => {
  const w = {}
  new Function('window', read('public/dc/universities-media.js'))(w)
  const media = w.UFQ_UNI_MEDIA
  const slugs = [...read('public/dc/universities-data.js').matchAll(/^\['([a-z0-9]+)'/gm)].map((m) => m[1])
  expect(slugs.length).toBeGreaterThan(60)
  for (const slug of slugs) {
    const m = media[slug]
    expect(m, slug).toBeTruthy()
    expect(m.img, slug).toMatch(/^https:\/\/thumb\.wikimedia\.org\//)
    expect(m.license, slug).toBeTruthy()
    expect(m.desc.length, slug).toBeGreaterThan(5)
  }
  expect(read('public/dc/Universities.dc.html')).toContain('universities-media.js')
})
