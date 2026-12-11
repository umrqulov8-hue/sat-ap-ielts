/* Daily study reminder + Sunday report (Brevo), Web Push (F50), Spam detection (F61),
   League promotion/relegation, and Weekly Admin Digest (F63).
   Run by Vercel cron in vercel.json.
   Server env: CRON_SECRET, SUPABASE_SERVICE_ROLE_KEY, BREVO_API_KEY, REMINDER_FROM_EMAIL,
   VITE_SUPABASE_URL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT. */
import * as webpush from 'web-push'

const SITE = 'https://ufq-sat.vercel.app'
const MAX_SENDS = 280 // Brevo's free plan allows 300 a day
const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum']

// Calendar day in Tashkent (UTC+5), as YYYY-MM-DD
const day = (d) => new Date(d.getTime() + 5 * 3600000).toISOString().slice(0, 10)
const tashkentHour = (d) => new Date(d.getTime() + 5 * 3600000).getUTCHours()
const tashkentDayStartIso = (d) => {
  const ymd = day(d)
  return new Date(`${ymd}T00:00:00+05:00`).toISOString()
}

function mail(title, body, link, label) {
  return `<div style="font-family:Arial,sans-serif;color:#003049;max-width:480px;margin:auto;padding:24px">
<p style="font-size:28px;font-style:italic;margin:0 0 18px">Ufq.</p>
<h2 style="margin:0 0 10px;font-size:22px">${title}</h2>
<p style="font-size:15px;line-height:1.55">${body}</p>
<p><a href="${SITE}${link}" style="display:inline-block;background:#C1121F;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold">${label}</a></p>
<p style="font-size:12px;color:#7a8a96;margin-top:26px">You get this because email reminders are on. <a href="${SITE}/settings" style="color:#7a8a96">Turn them off in Settings</a>.</p></div>`
}

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

async function sendBrevo(brevo, from, toList, subject, htmlContent) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': brevo, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { email: from, name: 'Ufq' },
      to: toList.map((email) => ({ email })),
      subject,
      htmlContent,
    }),
    signal: AbortSignal.timeout(15000),
  })
  return r
}

async function listAllUsers(db) {
  const all = []
  for (let page = 1; page <= 20; page++) {
    const data = await db(`/auth/v1/admin/users?page=${page}&per_page=200`)
    const users = data?.users || []
    all.push(...users)
    if (users.length < 200) break
  }
  return all
}

async function sendPushBatch(db, now) {
  const pub = process.env.VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  const subj = process.env.VAPID_SUBJECT || 'mailto:admin@ufq-sat.vercel.app'
  if (!pub || !priv) return { skipped: 'VAPID keys not configured', sent: 0, deleted: 0 }

  const hr = tashkentHour(now)
  if (hr >= 22 || hr < 7) {
    return { skipped: 'quiet_hours', tashkentHour: hr, sent: 0, deleted: 0 }
  }

  webpush.setVapidDetails(subj, pub, priv)

  const subs = (await db('/rest/v1/push_subscriptions?select=id,user_id,endpoint,keys')) || []
  if (!subs.length) return { sent: 0, deleted: 0, totalSubs: 0 }

  const dayStart = tashkentDayStartIso(now)
  const sentTodayRows =
    (await db(
      `/rest/v1/user_activity?select=user_id&action=eq.Push%20sent&created_at=gte.${encodeURIComponent(dayStart)}`
    ).catch(() => [])) || []

  const pushCountByUser = {}
  for (const r of sentTodayRows) {
    pushCountByUser[r.user_id] = (pushCountByUser[r.user_id] || 0) + 1
  }

  const todayStr = day(now)
  const recentTests =
    (await db(
      `/rest/v1/practice_tests?select=user_id,taken_at&taken_at=gte.${encodeURIComponent(dayStart)}`
    ).catch(() => [])) || []
  const practisedToday = new Set(
    recentTests.filter((t) => day(new Date(t.taken_at)) === todayStr).map((t) => t.user_id)
  )

  let sent = 0
  let deleted = 0
  let skippedCap = 0

  for (const sub of subs) {
    if ((pushCountByUser[sub.user_id] || 0) >= 2) {
      skippedCap++
      continue
    }
    if (practisedToday.has(sub.user_id)) continue

    const payload = JSON.stringify({
      title: 'Time to study on Ufq',
      body: 'Ten questions take about 15 minutes. Keep your streak alive.',
      data: { url: '/practice' },
    })

    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: sub.keys || {} },
        payload,
        { TTL: 3600 }
      )
      sent++
      pushCountByUser[sub.user_id] = (pushCountByUser[sub.user_id] || 0) + 1
      await db('/rest/v1/user_activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          user_id: sub.user_id,
          action: 'Push sent',
          detail: 'Daily study reminder',
        }),
      }).catch(() => {})
    } catch (err) {
      const code = err?.statusCode
      if (code === 404 || code === 410) {
        deleted++
        await db(`/rest/v1/push_subscriptions?id=eq.${encodeURIComponent(sub.id)}`, {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' },
        }).catch(() => {})
      } else {
        console.error('web-push send error:', code || err?.message)
      }
    }
  }

  return { sent, deleted, skippedCap, totalSubs: subs.length }
}

async function runSpamScan(db, now) {
  const dayAgo = new Date(now.getTime() - 24 * 3600000).toISOString()
  const weekAgoMs = now.getTime() - 7 * 86400000

  const [messages, reports, openFlags, users] = await Promise.all([
    db(
      `/rest/v1/chat_messages?select=id,user_id,body,created_at&created_at=gte.${encodeURIComponent(dayAgo)}&order=created_at.asc&limit=2000`
    ).catch(() => []),
    db('/rest/v1/chat_reports?select=id,reported_user_id,target_user_id,status,created_at&limit=500').catch(() => []),
    db('/rest/v1/spam_flags?select=user_id,reason&status=eq.open').catch(() => []),
    listAllUsers(db).catch(() => []),
  ])

  const existingOpen = new Set((openFlags || []).map((f) => `${f.user_id}:${f.reason}`))
  const userCreatedAt = new Map()
  for (const u of users || []) {
    if (u.id && u.created_at) userCreatedAt.set(u.id, new Date(u.created_at).getTime())
  }

  const byUser = new Map()
  for (const m of messages || []) {
    if (!m.user_id) continue
    if (!byUser.has(m.user_id)) byUser.set(m.user_id, [])
    byUser.get(m.user_id).push(m)
  }

  const toInsert = []
  const queueFlag = (userId, reason, evidence) => {
    const k = `${userId}:${reason}`
    if (existingOpen.has(k)) return
    existingOpen.add(k)
    toInsert.push({ user_id: userId, reason, evidence, status: 'open' })
  }

  const urlRegex = /(https?:\/\/\S+|www\.\S+)/i

  for (const [userId, list] of byUser.entries()) {
    // 1. High message rate (>= 10 messages in 60 seconds)
    let maxInMinute = 0
    let left = 0
    const times = list.map((m) => new Date(m.created_at).getTime())
    for (let right = 0; right < times.length; right++) {
      while (times[right] - times[left] > 60000) left++
      maxInMinute = Math.max(maxInMinute, right - left + 1)
    }
    if (maxInMinute >= 10) {
      queueFlag(userId, 'high_message_rate', { messages_per_minute: maxInMinute, total_24h: list.length })
    }

    // 2. Repeated identical messages (>= 4 identical normalized messages in 24h)
    const bodyCounts = new Map()
    for (const m of list) {
      const norm = String(m.body || '').trim().toLowerCase()
      if (norm.length < 4) continue
      bodyCounts.set(norm, (bodyCounts.get(norm) || 0) + 1)
    }
    for (const [sample, count] of bodyCounts.entries()) {
      if (count >= 4) {
        queueFlag(userId, 'repeated_messages', { count, sample: sample.slice(0, 120) })
        break
      }
    }

    // 3. Links in first messages from new accounts (< 7 days old)
    const createdMs = userCreatedAt.get(userId)
    if (createdMs && createdMs >= weekAgoMs) {
      const firstMsgs = list.slice(0, 5)
      const linkMsg = firstMsgs.find((m) => urlRegex.test(String(m.body || '')))
      if (linkMsg) {
        queueFlag(userId, 'new_account_links', {
          account_created_at: new Date(createdMs).toISOString(),
          sample: String(linkMsg.body || '').slice(0, 140),
        })
      }
    }
  }

  // 4. Many reports against one user (>= 3 open/recent reports)
  const reportCounts = new Map()
  for (const r of reports || []) {
    const target = r.reported_user_id || r.target_user_id
    if (!target) continue
    reportCounts.set(target, (reportCounts.get(target) || 0) + 1)
  }
  for (const [userId, count] of reportCounts.entries()) {
    if (count >= 3) {
      queueFlag(userId, 'many_reports', { report_count: count })
    }
  }

  if (toInsert.length) {
    await db('/rest/v1/spam_flags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(toInsert),
    })
  }

  return { ok: true, op: 'spam', scannedMessages: (messages || []).length, flagged: toInsert.length }
}

async function runAdminDigest(db, url, dbHeaders, brevo, from, now) {
  const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString()

  const [users, adminProfiles, tests7d, errors7d, openReports, openFlags, ai7d] = await Promise.all([
    listAllUsers(db).catch(() => []),
    db('/rest/v1/profiles?select=id,email,role&role=in.(owner,admin)').catch(() => []),
    db(`/rest/v1/practice_tests?select=user_id,subject,title,taken_at&taken_at=gte.${encodeURIComponent(weekAgo)}`).catch(() => []),
    db(`/rest/v1/client_errors?select=message,page,created_at&created_at=gte.${encodeURIComponent(weekAgo)}&limit=500`).catch(() => []),
    db('/rest/v1/chat_reports?select=id&status=eq.open').catch(() => []),
    db('/rest/v1/spam_flags?select=id&status=eq.open').catch(() => []),
    db(`/rest/v1/ai_usage?select=id,user_id&created_at=gte.${encodeURIComponent(weekAgo)}&limit=1000`).catch(() => []),
  ])

  const emailById = new Map()
  let newUsersCount = 0
  const weekAgoMs = now.getTime() - 7 * 86400000
  for (const u of users || []) {
    if (u.id && u.email) emailById.set(u.id, u.email)
    if (u.created_at && new Date(u.created_at).getTime() >= weekAgoMs) newUsersCount++
  }

  const adminEmails = Array.from(
    new Set(
      (adminProfiles || [])
        .map((p) => p.email || emailById.get(p.id))
        .filter(Boolean)
    )
  )
  if (!adminEmails.length) return { ok: true, op: 'admin-digest', sent: 0, reason: 'No owner/admin emails found' }

  const activeUsers = new Set((tests7d || []).map((t) => t.user_id).filter(Boolean)).size
  const mocksCount = (tests7d || []).filter(
    (t) => t.subject === 'SAT' || /mock/i.test(String(t.title || ''))
  ).length

  const errCounts = new Map()
  for (const e of errors7d || []) {
    const msg = String(e.message || 'Unknown error').slice(0, 120)
    errCounts.set(msg, (errCounts.get(msg) || 0) + 1)
  }
  const topErrors = Array.from(errCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)

  let backupStatus = 'No backups found'
  try {
    const bRes = await fetch(`${url}/storage/v1/object/list/backups`, {
      method: 'POST',
      headers: { ...dbHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit: 10, sortBy: { column: 'name', order: 'desc' } }),
      signal: AbortSignal.timeout(10000),
    })
    if (bRes.ok) {
      const items = await bRes.json()
      if (Array.isArray(items) && items.length) {
        const latest = items[0]
        backupStatus = `Latest: ${latest.name || 'unknown'}`
      }
    }
  } catch {
    backupStatus = 'Could not check backup bucket'
  }

  const errListHtml = topErrors.length
    ? `<ul>${topErrors.map(([m, c]) => `<li><code>${escHtml(m)}</code> (${c})</li>`).join('')}</ul>`
    : '<p>No client errors in the last 7 days.</p>'

  const html = `<div style="font-family:Arial,sans-serif;color:#003049;max-width:560px;margin:auto;padding:24px">
<p style="font-size:28px;font-style:italic;margin:0 0 12px">Ufq.</p>
<h2 style="margin:0 0 14px">Weekly Admin Digest (${day(now)})</h2>
<table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px">
<tr><td style="padding:6px 0;border-bottom:1px solid #e5eaee">New users (7d)</td><td style="text-align:right;font-weight:bold;border-bottom:1px solid #e5eaee">${newUsersCount}</td></tr>
<tr><td style="padding:6px 0;border-bottom:1px solid #e5eaee">Active users (7d)</td><td style="text-align:right;font-weight:bold;border-bottom:1px solid #e5eaee">${activeUsers}</td></tr>
<tr><td style="padding:6px 0;border-bottom:1px solid #e5eaee">Mock tests taken (7d)</td><td style="text-align:right;font-weight:bold;border-bottom:1px solid #e5eaee">${mocksCount}</td></tr>
<tr><td style="padding:6px 0;border-bottom:1px solid #e5eaee">Open reports / spam flags</td><td style="text-align:right;font-weight:bold;border-bottom:1px solid #e5eaee">${(openReports || []).length} / ${(openFlags || []).length}</td></tr>
<tr><td style="padding:6px 0;border-bottom:1px solid #e5eaee">AI requests (7d)</td><td style="text-align:right;font-weight:bold;border-bottom:1px solid #e5eaee">${(ai7d || []).length}</td></tr>
<tr><td style="padding:6px 0">Backup status</td><td style="text-align:right;font-weight:bold">${escHtml(backupStatus)}</td></tr>
</table>
<h3 style="margin:12px 0 6px;font-size:15px">Top Client Errors (7d)</h3>
${errListHtml}
<p style="margin-top:20px"><a href="${SITE}/admin" style="display:inline-block;background:#003049;color:#fff;text-decoration:none;padding:10px 20px;border-radius:999px;font-weight:bold">Open Admin Panel</a></p>
</div>`

  const r = await sendBrevo(brevo, from, adminEmails, `Ufq Weekly Digest — ${day(now)}`, html)
  if (!r.ok) throw new Error(`Brevo digest failed (${r.status})`)

  return { ok: true, op: 'admin-digest', recipients: adminEmails.length, newUsersCount, activeUsers, mocksCount }
}

// Weekly summary email to a parent, only when the student made the link and switched the email on.
// The link in the email can switch it off again (/parent?token=...&unsub=1).
async function sendParentWeekly(db, brevo, from, weekAgo) {
  const links = (await db('/rest/v1/parent_links?select=token,user_id,parent_email&weekly_email=eq.true&revoked=eq.false&limit=200')) || []
  let sent = 0
  for (const l of links) {
    if (sent >= 100) break
    const email = String(l.parent_email || '').trim()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) continue
    const [prof, attempts] = await Promise.all([
      db(`/rest/v1/profiles?select=display_name&id=eq.${encodeURIComponent(l.user_id)}`).catch(() => []),
      db(`/rest/v1/practice_tests?select=score,total&user_id=eq.${encodeURIComponent(l.user_id)}&taken_at=gte.${weekAgo}`).catch(() => []),
    ])
    const name = escHtml((prof && prof[0] && prof[0].display_name) || 'Your child')
    const total = attempts.reduce((t, a) => t + (a.total || 0), 0)
    const right = attempts.reduce((t, a) => t + (a.score || 0), 0)
    const line = total
      ? `${name} finished ${attempts.length} practice set(s) this week: ${total} questions, ${Math.round((right / total) * 100)}% correct.`
      : `${name} has no saved practice this week.`
    const token = encodeURIComponent(l.token)
    const html = `<div style="font-family:Arial,sans-serif;color:#003049;max-width:480px;margin:auto;padding:24px">
<p style="font-size:28px;font-style:italic;margin:0 0 18px">Ufq.</p>
<h2 style="margin:0 0 10px;font-size:22px">${name}’s week</h2>
<p style="font-size:15px;line-height:1.55">${line}</p>
<p><a href="${SITE}/parent?token=${token}" style="display:inline-block;background:#C1121F;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold">See the full summary</a></p>
<p style="font-size:12px;color:#7a8a96;margin-top:26px">You get this because ${name} shared a progress link with you. <a href="${SITE}/parent?token=${token}&unsub=1" style="color:#7a8a96">Stop these weekly emails</a>.</p></div>`
    const r = await sendBrevo(brevo, from, [email], `${name}’s week on Ufq`, html)
    if (r.ok) sent++
    else console.error('brevo parent send failed:', r.status)
  }
  return sent
}

export default async function handler(request, response) {
  const op = String(request.query?.op || '').trim()

  if (op === 'vapid-key') {
    return response.status(200).json({ publicKey: process.env.VAPID_PUBLIC_KEY || '' })
  }

  const { CRON_SECRET, SUPABASE_SERVICE_ROLE_KEY: serviceKey, BREVO_API_KEY: brevo, REMINDER_FROM_EMAIL: from } = process.env
  const url = process.env.VITE_SUPABASE_URL
  if (!CRON_SECRET || !serviceKey || !url) return response.status(503).json({ error: 'Reminders are not configured yet.' })
  if (request.headers.authorization !== `Bearer ${CRON_SECRET}`) return response.status(401).json({ error: 'Not allowed.' })

  const key = serviceKey.trim()
  const kind = key.startsWith('sb_secret_') ? 'secret' : key.startsWith('sb_publishable_') ? 'publishable' : key.startsWith('eyJ') ? 'jwt' : 'unrecognised'
  const dbHeaders = kind === 'secret' ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` }

  const db = async (path, opts = {}) => {
    const r = await fetch(url + path, {
      ...opts,
      headers: { ...dbHeaders, ...(opts.headers || {}) },
      signal: AbortSignal.timeout(15000),
    })
    if (!r.ok) throw new Error('database ' + r.status)
    return r.status === 204 ? null : r.json()
  }

  if (op === 'leagues') {
    try {
      const now = new Date()
      const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString()
      const members = await db('/rest/v1/league_members?select=user_id,tier,cohort&opt_in=eq.true')
      const xpRows = await db(`/rest/v1/xp_events?select=user_id,amount&created_at=gte.${encodeURIComponent(weekAgo)}`)
      const xpByUser = {}
      for (const x of xpRows || []) {
        xpByUser[x.user_id] = (xpByUser[x.user_id] || 0) + (Number(x.amount) || 0)
      }
      const groups = new Map()
      for (const m of members || []) {
        const gKey = `${m.tier}:${m.cohort}`
        if (!groups.has(gKey)) groups.set(gKey, [])
        groups.get(gKey).push({ user_id: m.user_id, tier: m.tier, xp: xpByUser[m.user_id] || 0 })
      }
      let promoted = 0
      let relegated = 0
      const updates = []
      for (const group of groups.values()) {
        group.sort((a, b) => (b.xp - a.xp) || String(a.user_id).localeCompare(String(b.user_id)))
        const tierIdx = TIERS.indexOf(group[0].tier)
        if (tierIdx < 0) continue
        if (tierIdx < TIERS.length - 1) {
          for (const m of group.slice(0, 5)) {
            updates.push({ user_id: m.user_id, tier: TIERS[tierIdx + 1] })
            promoted++
          }
        }
        const bottomCount = Math.min(5, Math.max(0, group.length - 5))
        if (tierIdx > 0 && bottomCount > 0) {
          for (const m of group.slice(group.length - bottomCount)) {
            updates.push({ user_id: m.user_id, tier: TIERS[tierIdx - 1] })
            relegated++
          }
        }
      }
      const ts = now.toISOString()
      for (const u of updates) {
        await db(`/rest/v1/league_members?user_id=eq.${encodeURIComponent(u.user_id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ tier: u.tier, updated_at: ts }),
        })
      }
      return response.status(200).json({ ok: true, op: 'leagues', total: (members || []).length, promoted, relegated })
    } catch (error) {
      console.error('leagues cron failed:', error?.message || 'Error', '| database key type:', kind)
      return response.status(502).json({ error: 'League promotion/relegation failed.' })
    }
  }

  if (op === 'spam') {
    try {
      const res = await runSpamScan(db, new Date())
      return response.status(200).json(res)
    } catch (error) {
      console.error('spam cron failed:', error?.message || 'Error', '| database key type:', kind)
      return response.status(502).json({ error: 'Spam scan failed.' })
    }
  }

  if (op === 'admin-digest') {
    if (!brevo || !from) return response.status(503).json({ error: 'Email reminders are not configured yet.' })
    try {
      const res = await runAdminDigest(db, url, dbHeaders, brevo, from, new Date())
      return response.status(200).json(res)
    } catch (error) {
      console.error('admin-digest cron failed:', error?.message || 'Error', '| database key type:', kind)
      return response.status(502).json({ error: 'Admin digest failed.' })
    }
  }

  if (op === 'push') {
    try {
      const pushRes = await sendPushBatch(db, new Date())
      return response.status(200).json({ ok: true, op: 'push', ...pushRes })
    } catch (error) {
      console.error('push cron failed:', error?.message || 'Error')
      return response.status(502).json({ error: 'Push run failed.' })
    }
  }

  if (!brevo || !from) return response.status(503).json({ error: 'Email reminders are not configured yet.' })

  try {
    const allUsers = await listAllUsers(db)
    const people = allUsers.filter(
      (u) => u.email && (u.user_metadata?.email_remind === true || u.user_metadata?.email_weekly === true)
    )
    const now = new Date()
    const today = day(now)
    const sunday = new Date(now.getTime() + 5 * 3600000).getUTCDay() === 0
    const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString()

    let sent = 0
    let failed = 0
    for (const u of people) {
      if (sent >= MAX_SENDS) break
      const attempts = await db(`/rest/v1/practice_tests?select=score,total,taken_at&user_id=eq.${u.id}&taken_at=gte.${weekAgo}`)
      const outbox = []
      if (u.user_metadata.email_remind === true && !attempts.some((a) => day(new Date(a.taken_at)) === today)) {
        outbox.push(['Time to study', mail('Today’s set is waiting.', 'Ten questions take about 15 minutes.', '/practice', 'Start practising')])
      }
      if (sunday && u.user_metadata.email_weekly === true) {
        const total = attempts.reduce((t, a) => t + (a.total || 0), 0)
        const right = attempts.reduce((t, a) => t + (a.score || 0), 0)
        const line = total
          ? `${attempts.length} saved set(s), ${total} questions, ${Math.round((right / total) * 100)}% correct.`
          : 'No saved practice this week yet.'
        outbox.push(['Your week on Ufq', mail('Your week.', line, '/report', 'Open your report')])
      }
      for (const [subject, htmlContent] of outbox) {
        if (sent >= MAX_SENDS) break
        const r = await sendBrevo(brevo, from, [u.email], subject, htmlContent)
        if (r.ok) sent++
        else {
          failed++
          console.error('brevo send failed:', r.status)
        }
      }
    }

    // Sunday: the weekly summary for parents who were given a read-only link with the weekly email on
    let parentSent = 0
    if (sunday) {
      try { parentSent = await sendParentWeekly(db, brevo, from, weekAgo) } catch (error) { console.error('parent weekly failed:', error?.message || 'Error') }
    }
    const push = await sendPushBatch(db, now).catch((err) => ({ error: err?.message || 'Push failed' }))
    console.log('reminders done: optedIn', people.length, 'sent', sent, 'failed', failed, 'parents', parentSent, 'push', push)
    return response.status(200).json({ optedIn: people.length, sent, failed, push })
  } catch (error) {
    console.error('reminders failed:', error?.message || 'Error', '| database key type:', kind)
    return response.status(502).json({ error: 'Reminder run failed.' })
  }
}
