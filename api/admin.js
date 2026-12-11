/* Admin API: system health checks for external dependencies and Supabase.
   GET /api/admin?op=health[&refresh=1] — requires admin or owner role. */

const UA = 'SATAP-Admin/1.0 (https://satap.vercel.app)';
const CACHE_TTL_MS = 60_000;
const PING_TIMEOUT_MS = 6_000;

let healthCache = null;

async function pingService({ name, url, fetchUrl, headers = {} }) {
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
      url,
      ok: false,
      status: 0,
      latencyMs,
      error: isTimeout ? `Timeout (${PING_TIMEOUT_MS}ms)` : (err?.message || 'Request failed'),
    };
  }
}

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const op = req.query?.op;
  if (op !== 'health') {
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

  try {
    const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    if (authRes.status !== 200) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }

    const user = await authRes.json();
    const uid = user?.id;
    if (!uid) {
      return res.status(401).json({ error: 'Invalid user payload' });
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
      return res.status(403).json({ error: 'Unable to verify admin role' });
    }

    const rows = await roleRes.json();
    const role = Array.isArray(rows) ? rows[0]?.role : rows?.role;
    if (role !== 'admin' && role !== 'owner') {
      return res.status(403).json({ error: 'Admin or owner role required' });
    }

    const refresh = req.query?.refresh === '1';
    if (!refresh && healthCache && Date.now() < healthCache.expiresAt) {
      return res.status(200).json({
        ...healthCache.data,
        cached: true,
      });
    }

    const tmdbKey = (process.env.TMDB_API_KEY || '').trim();
    const targets = [
      {
        name: 'Supabase Auth',
        url: `${supabaseUrl}/auth/v1/health`,
        headers: { apikey: anonKey },
      },
      {
        name: 'OpenLibrary',
        url: 'https://openlibrary.org/search.json?q=test&limit=1',
      },
      {
        name: 'Gutendex',
        url: 'https://gutendex.com/books/?search=test',
      },
      {
        name: 'MangaDex',
        url: 'https://api.mangadex.org/ping',
      },
      tmdbKey
        ? {
            name: 'TMDB',
            url: 'https://api.themoviedb.org/3/configuration',
            fetchUrl: `https://api.themoviedb.org/3/configuration?api_key=${encodeURIComponent(tmdbKey)}`,
          }
        : {
            name: 'TMDB',
            url: 'https://www.themoviedb.org',
          },
      {
        name: 'Music / iTunes',
        url: 'https://itunes.apple.com/search?term=test&limit=1',
      },
    ];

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
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Health check failed' });
  }
}
