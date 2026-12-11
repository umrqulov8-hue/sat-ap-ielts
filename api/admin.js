/* Admin API: system health checks, weekly backups, and backup downloads.
   GET /api/admin?op=health[&refresh=1] — requires admin or owner role.
   GET /api/admin?op=backup              — requires CRON_SECRET Bearer token.
   GET /api/admin?op=backups             — requires owner role.
   GET /api/admin?op=backup-url&path=... — requires owner role.
   GET|POST /api/admin?op=calibrate      — requires owner role or CRON_SECRET Bearer token. */

import { gzipSync } from 'node:zlib';

export const config = { maxDuration: 60 };

const UA = 'SATAP-Admin/1.0 (https://satap.vercel.app)';
const CACHE_TTL_MS = 60_000;
const PING_TIMEOUT_MS = 6_000;
const BACKUP_TIMEOUT_MS = 20_000;
const BACKUP_KEEP_COUNT = 8;

const BACKUP_TABLES = [
  { name: 'profiles', select: '*' },
  { name: 'questions', select: '*' },
  { name: 'subjects', select: '*' },
  { name: 'practice_tests', select: '*' },
  { name: 'practice_progress', select: '*' },
  { name: 'user_scores', select: '*' },
  { name: 'user_total_scores', select: '*' },
  { name: 'user_activity', select: '*' },
  { name: 'login_streaks', select: '*' },
  { name: 'learning_progress', select: '*' },
  { name: 'mock_tests', select: '*' },
  { name: 'mock_test_questions', select: '*' },
  { name: 'videos', select: '*' },
  { name: 'articles', select: '*' },
  { name: 'vocab_words', select: '*' },
  { name: 'vocab_edits', select: '*' },
  { name: 'book_overrides', select: '*' },
  { name: 'admin_audit', select: '*' },
  { name: 'invites', select: '*' },
  { name: 'announcements', select: '*' },
  { name: 'announcement_views', select: '*' },
  { name: 'feedback', select: '*' },
  { name: 'ai_usage', select: '*' },
  { name: 'game_profiles', select: '*' },
  { name: 'game_runs', select: '*' },
  { name: 'friendships', select: '*' },
  { name: 'music_tracks', select: '*' },
  { name: 'chats', select: '*' },
  { name: 'chat_members', select: '*' },
  { name: 'chat_messages', select: 'id,chat_id,user_id,kind,body,created_at' },
  { name: 'chat_reports', select: '*' },
];

let healthCache = null;

function serviceHeaders(serviceKey) {
  const key = serviceKey.trim();
  const isSecret = key.startsWith('sb_secret_');
  return isSecret ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
}

async function pingService(target) {
  if (target.unconfigured) {
    return {
      name: target.name,
      group: target.group,
      url: target.url,
      status: 'unconfigured',
      ok: null,
      latencyMs: 0,
    };
  }
  const { name, group, url, fetchUrl, headers = {} } = target;
  const started = Date.now();
  try {
    const res = await fetch(fetchUrl || url, {
      method: 'GET',
      headers: { 'User-Agent': UA, ...headers },
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
      redirect: 'follow',
    });
    const latencyMs = Date.now() - started;
    const item = {
      name,
      group,
      url,
      ok: res.ok,
      status: res.status,
      latencyMs,
    };
    if (!res.ok) item.error = `HTTP ${res.status}`;
    return item;
  } catch (err) {
    const latencyMs = Date.now() - started;
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      name,
      group,
      url,
      ok: false,
      status: 0,
      latencyMs,
      error: isTimeout ? `Timeout (${PING_TIMEOUT_MS}ms)` : (err?.message || 'Request failed'),
    };
  }
}

/* Page through a table in a stable order so no row is skipped or repeated between pages.
   Tables without an "id" column fall back to "user_id", then to no order. */
const ORDER_TRY = ['id.asc', 'user_id.asc', ''];

async function exportTable(supabaseUrl, dbHeaders, table, select) {
  for (const order of ORDER_TRY) {
    const out = await exportTableOrdered(supabaseUrl, dbHeaders, table, select, order);
    if (out !== 'bad-order') return out;
  }
  throw new Error(`Export failed for ${table}`);
}

async function exportTableOrdered(supabaseUrl, dbHeaders, table, select, order) {
  const rows = [];
  let offset = 0;
  const pageSize = 1000;

  while (true) {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/${encodeURIComponent(table)}?select=${encodeURIComponent(select)}${order ? '&order=' + order : ''}`,
      {
        method: 'GET',
        headers: {
          ...dbHeaders,
          Range: `${offset}-${offset + pageSize - 1}`,
          'Range-Unit': 'items',
        },
        signal: AbortSignal.timeout(BACKUP_TIMEOUT_MS),
      }
    );

    if (res.status === 404) {
      return { rows: [], skipped: true };
    }
    /* asked past the last row (the table has an exact multiple of pageSize rows) */
    if (res.status === 416) break;
    /* the order column does not exist in this table: try the next one */
    if (res.status === 400 && order && offset === 0) return 'bad-order';
    if (!res.ok) {
      throw new Error(`Export failed for ${table} (${res.status})`);
    }

    const page = await res.json();
    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
  }

  return { rows, skipped: false };
}

async function listBackupFolders(supabaseUrl, dbHeaders) {
  const res = await fetch(`${supabaseUrl}/storage/v1/object/list/backups`, {
    method: 'POST',
    headers: {
      ...dbHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prefix: '',
      limit: 100,
      offset: 0,
      sortBy: { column: 'name', order: 'desc' },
    }),
    signal: AbortSignal.timeout(BACKUP_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Storage list failed (${res.status})`);
  }
  const items = await res.json();
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => item?.name)
    .filter((name) => typeof name === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(name))
    .sort((a, b) => b.localeCompare(a));
}

async function deleteBackupFolder(supabaseUrl, dbHeaders, folder) {
  const listRes = await fetch(`${supabaseUrl}/storage/v1/object/list/backups`, {
    method: 'POST',
    headers: {
      ...dbHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prefix: `${folder}/`,
      limit: 100,
      offset: 0,
    }),
    signal: AbortSignal.timeout(BACKUP_TIMEOUT_MS),
  });
  if (!listRes.ok) return;

  const files = await listRes.json();
  const prefixes = Array.isArray(files)
    ? files.map((f) => `${folder}/${f?.name}`).filter((p) => !p.endsWith('/'))
    : [];
  if (prefixes.length === 0) return;

  await fetch(`${supabaseUrl}/storage/v1/object/backups`, {
    method: 'DELETE',
    headers: {
      ...dbHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prefixes }),
    signal: AbortSignal.timeout(BACKUP_TIMEOUT_MS),
  });
}

async function handleBackup(req, res) {
  const cronSecret = process.env.CRON_SECRET || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');

  if (!cronSecret || !serviceKey || !supabaseUrl) {
    return res.status(503).json({ error: 'Backup is not configured' });
  }
  if (req.headers?.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const dbHeaders = serviceHeaders(serviceKey);
  try {
    const exportedTables = {};
    const tableStats = {};
    let totalRows = 0;

    for (const { name, select } of BACKUP_TABLES) {
      const { rows, skipped } = await exportTable(supabaseUrl, dbHeaders, name, select);
      if (skipped) {
        tableStats[name] = { count: 0, skipped: true };
      } else {
        exportedTables[name] = rows;
        tableStats[name] = { count: rows.length, skipped: false };
        totalRows += rows.length;
      }
    }

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const createdAt = now.toISOString();
    const gzBuffer = gzipSync(Buffer.from(JSON.stringify({ createdAt, tables: exportedTables })));
    const manifest = {
      date: dateStr,
      createdAt,
      totalRows,
      sizeBytes: gzBuffer.length,
      tables: tableStats,
    };

    const uploadDataRes = await fetch(
      `${supabaseUrl}/storage/v1/object/backups/${dateStr}/db.json.gz`,
      {
        method: 'POST',
        headers: {
          ...dbHeaders,
          'Content-Type': 'application/gzip',
          'x-upsert': 'true',
        },
        body: gzBuffer,
        signal: AbortSignal.timeout(BACKUP_TIMEOUT_MS),
      }
    );
    if (!uploadDataRes.ok) {
      throw new Error(`Failed to upload db.json.gz (${uploadDataRes.status})`);
    }

    const uploadManifestRes = await fetch(
      `${supabaseUrl}/storage/v1/object/backups/${dateStr}/manifest.json`,
      {
        method: 'POST',
        headers: {
          ...dbHeaders,
          'Content-Type': 'application/json',
          'x-upsert': 'true',
        },
        body: JSON.stringify(manifest),
        signal: AbortSignal.timeout(BACKUP_TIMEOUT_MS),
      }
    );
    if (!uploadManifestRes.ok) {
      throw new Error(`Failed to upload manifest.json (${uploadManifestRes.status})`);
    }

    const folders = await listBackupFolders(supabaseUrl, dbHeaders);
    const staleFolders = folders.slice(BACKUP_KEEP_COUNT);
    for (const folder of staleFolders) {
      await deleteBackupFolder(supabaseUrl, dbHeaders, folder);
    }

    return res.status(200).json({
      ok: true,
      date: dateStr,
      totalRows,
      sizeBytes: gzBuffer.length,
      pruned: staleFolders.length,
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Backup failed' });
  }
}

async function verifyAdminRole(supabaseUrl, anonKey, token) {
  const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(PING_TIMEOUT_MS),
  });
  if (authRes.status !== 200) {
    return { status: 401, error: 'Invalid or expired session' };
  }

  const user = await authRes.json();
  const uid = user?.id;
  if (!uid) {
    return { status: 401, error: 'Invalid user payload' };
  }

  const roleRes = await fetch(
    `${supabaseUrl}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(uid)}`,
    {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    }
  );
  if (!roleRes.ok) {
    return { status: 403, error: 'Unable to verify admin role' };
  }

  const rows = await roleRes.json();
  const role = Array.isArray(rows) ? rows[0]?.role : rows?.role;
  if (role !== 'admin' && role !== 'owner') {
    return { status: 403, error: 'Admin or owner role required' };
  }

  return { status: 200, role };
}

async function handleHealth(req, res, supabaseUrl, anonKey) {
  const refresh = req.query?.refresh === '1';
  if (!refresh && healthCache && Date.now() < healthCache.expiresAt) {
    return res.status(200).json({
      ...healthCache.data,
      cached: true,
    });
  }

  const tmdbKey = (process.env.TMDB_API_KEY || '').trim();
  const host = (req.headers?.host || '').trim();

  const targets = [
    {
      name: 'Supabase Auth',
      group: 'Platform',
      url: `${supabaseUrl}/auth/v1/health`,
      headers: { apikey: anonKey },
    },
    {
      name: 'OpenLibrary',
      group: 'Books',
      url: 'https://openlibrary.org/search.json?q=test&limit=1',
    },
    {
      name: 'Gutendex',
      group: 'Books',
      url: 'https://gutendex.com/books/?search=test',
    },
    {
      name: 'Project Gutenberg OPDS',
      group: 'Books',
      url: 'https://www.gutenberg.org/ebooks/search.opds/?sort_order=downloads',
    },
    {
      name: 'Wikisource API',
      group: 'Books',
      url: 'https://wikisource.org/w/api.php?action=query&meta=siteinfo&format=json',
    },
    {
      name: 'Wikipedia EN',
      group: 'Books',
      url: 'https://en.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json',
    },
    {
      name: 'Wikipedia UZ',
      group: 'Books',
      url: 'https://uz.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json',
    },
    {
      name: 'MangaDex',
      group: 'Media',
      url: 'https://api.mangadex.org/ping',
    },
    {
      name: 'Pepper&Carrot',
      group: 'Media',
      url: 'https://www.peppercarrot.com/0_sources/episodes-v1.json',
    },
    tmdbKey
      ? {
          name: 'TMDB',
          group: 'Media',
          url: 'https://api.themoviedb.org/3/configuration',
          fetchUrl: `https://api.themoviedb.org/3/configuration?api_key=${encodeURIComponent(tmdbKey)}`,
        }
      : {
          name: 'TMDB',
          group: 'Media',
          url: 'https://api.themoviedb.org/3/configuration',
          unconfigured: true,
        },
    {
      name: 'Music / iTunes',
      group: 'Media',
      url: 'https://itunes.apple.com/search?term=test&limit=1',
    },
    {
      name: 'OpenRouter',
      group: 'AI',
      url: 'https://openrouter.ai/api/v1/models',
    },
  ];

  if (host) {
    targets.push(
      {
        name: 'Site Books API',
        group: 'Books',
        url: `https://${host}/api/books?op=popular&kind=books`,
      },
      {
        name: 'Site Manga API',
        group: 'Media',
        url: `https://${host}/api/manga?op=popular`,
      }
    );
  }

  const services = await Promise.all(targets.map(pingService));
  const payload = {
    ok: true,
    checkedAt: new Date().toISOString(),
    cached: false,
    services,
  };

  healthCache = {
    data: payload,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  return res.status(200).json(payload);
}

async function handleBackupsList(res, supabaseUrl) {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!serviceKey) {
    return res.status(503).json({ error: 'Backup storage is not configured' });
  }
  const dbHeaders = serviceHeaders(serviceKey);
  const folders = await listBackupFolders(supabaseUrl, dbHeaders);
  const backups = await Promise.all(
    folders.map(async (folder) => {
      try {
        const mRes = await fetch(
          `${supabaseUrl}/storage/v1/object/backups/${folder}/manifest.json`,
          {
            method: 'GET',
            headers: dbHeaders,
            signal: AbortSignal.timeout(PING_TIMEOUT_MS),
          }
        );
        if (!mRes.ok) return { folder, manifest: null };
        const manifest = await mRes.json();
        return { folder, manifest };
      } catch {
        return { folder, manifest: null };
      }
    })
  );
  return res.status(200).json({ ok: true, backups });
}

async function handleBackupUrl(req, res, supabaseUrl) {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!serviceKey) {
    return res.status(503).json({ error: 'Backup storage is not configured' });
  }
  const rawPath = String(req.query?.path || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}\/(db\.json\.gz|manifest\.json)$/.test(rawPath)) {
    return res.status(400).json({ error: 'Invalid backup path' });
  }

  const dbHeaders = serviceHeaders(serviceKey);
  const signRes = await fetch(
    `${supabaseUrl}/storage/v1/object/sign/backups/${rawPath}`,
    {
      method: 'POST',
      headers: {
        ...dbHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresIn: 600 }),
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    }
  );
  if (!signRes.ok) {
    return res.status(signRes.status).json({ error: `Could not sign backup URL (${signRes.status})` });
  }

  const data = await signRes.json();
  const signedPath = data?.signedURL || data?.signedUrl || '';
  if (!signedPath) {
    return res.status(502).json({ error: 'Missing signed URL from storage' });
  }

  let fullUrl = signedPath;
  if (signedPath.startsWith('/object/')) {
    fullUrl = `${supabaseUrl}/storage/v1${signedPath}`;
  } else if (signedPath.startsWith('/')) {
    fullUrl = `${supabaseUrl}${signedPath}`;
  }

  return res.status(200).json({ ok: true, url: fullUrl, expiresIn: 600 });
}

async function handleCalibrate(res, supabaseUrl) {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!serviceKey) {
    return res.status(503).json({ error: 'Service role key is not configured' });
  }
  const dbHeaders = serviceHeaders(serviceKey);
  const { rows } = await exportTable(supabaseUrl, dbHeaders, 'practice_tests', 'answers');
  const stats = Object.create(null);

  for (const row of rows) {
    const answers = Array.isArray(row?.answers) ? row.answers : [];
    for (const a of answers) {
      const qid = a?.question?.id || a?.question_id;
      if (!qid || typeof a?.correct !== 'boolean') continue;
      const cur = stats[qid] || (stats[qid] = { attempts: 0, correct: 0 });
      cur.attempts += 1;
      if (a.correct) cur.correct += 1;
    }
  }

  const eligible = Object.entries(stats)
    .filter(([, s]) => s.attempts >= 30)
    .map(([id, s]) => ({ id, attempts: s.attempts, acc: s.correct / s.attempts }));

  eligible.sort((a, b) => b.acc - a.acc);

  const updates = eligible.map((item, idx) => {
    let tier;
    if (eligible.length < 3) {
      tier = item.acc >= 0.75 ? 'easy' : item.acc >= 0.45 ? 'medium' : 'hard';
    } else {
      const pct = idx / eligible.length;
      tier = pct < 1 / 3 ? 'easy' : pct < 2 / 3 ? 'medium' : 'hard';
    }
    return { id: item.id, tier };
  });

  let updated = 0;
  const BATCH = 10;
  for (let i = 0; i < updates.length; i += BATCH) {
    const chunk = updates.slice(i, i + BATCH);
    const results = await Promise.all(
      chunk.map(async ({ id, tier }) => {
        const pRes = await fetch(
          `${supabaseUrl}/rest/v1/questions?id=eq.${encodeURIComponent(id)}`,
          {
            method: 'PATCH',
            headers: {
              ...dbHeaders,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            },
            body: JSON.stringify({ calibrated_difficulty: tier }),
            signal: AbortSignal.timeout(PING_TIMEOUT_MS),
          }
        );
        return pRes.ok ? 1 : 0;
      })
    );
    updated += results.reduce((a, b) => a + b, 0);
  }

  return res.status(200).json({
    ok: true,
    scannedAttempts: rows.length,
    eligible: eligible.length,
    calibrated: updated,
  });
}

export default async function handler(req, res) {
  const op = req.query?.op;
  if (req.method && req.method !== 'GET' && !(op === 'calibrate' && req.method === 'POST')) {
    res.setHeader('Allow', op === 'calibrate' ? 'GET, POST' : 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (op === 'backup') {
    return handleBackup(req, res);
  }

  if (op !== 'health' && op !== 'backups' && op !== 'backup-url' && op !== 'calibrate') {
    return res.status(400).json({ error: 'Unknown or missing op' });
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || '';
  if (!supabaseUrl || !anonKey) {
    return res.status(503).json({ error: 'Supabase configuration is missing' });
  }

  const token = req.headers?.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token' });
  }

  const cronSecret = process.env.CRON_SECRET || '';
  if (op === 'calibrate' && cronSecret && token === cronSecret) {
    try {
      return await handleCalibrate(res, supabaseUrl);
    } catch (err) {
      return res.status(500).json({ error: err?.message || 'Calibration failed' });
    }
  }

  try {
    const auth = await verifyAdminRole(supabaseUrl, anonKey, token);
    if (auth.status !== 200) {
      return res.status(auth.status).json({ error: auth.error });
    }

    if (op === 'health') {
      return await handleHealth(req, res, supabaseUrl, anonKey);
    }

    if (auth.role !== 'owner') {
      return res.status(403).json({ error: 'Owner role required' });
    }

    if (op === 'calibrate') {
      return await handleCalibrate(res, supabaseUrl);
    }

    if (op === 'backups') {
      return await handleBackupsList(res, supabaseUrl);
    }

    return await handleBackupUrl(req, res, supabaseUrl);
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Admin request failed' });
  }
}
