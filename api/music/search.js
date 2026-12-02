const PIPED = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de'];
const INVIDIOUS = ['https://inv.nadeko.net', 'https://yt.artemislena.eu'];

function parseDuration(str) {
  if (!str) return 0;
  const parts = String(str).split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.reduce((acc, v) => acc * 60 + v, 0);
}

async function fetchTimeout(url, opts, ms = 3500) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, Object.assign({}, opts, { signal: ctrl.signal }));
  } finally {
    clearTimeout(tid);
  }
}

async function searchPipedInvidious(q) {
  for (const base of PIPED) {
    try {
      const r = await fetchTimeout(`${base}/search?q=${encodeURIComponent(q)}&filter=music_songs`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) continue;
      const j = await r.json();
      const items = (j.items || []).filter((x) => x.url && /v=([A-Za-z0-9_-]{11})/.test(x.url));
      if (items.length) {
        return items.slice(0, 18).map((x) => {
          const vid = /v=([A-Za-z0-9_-]{11})/.exec(x.url)[1];
          return { id: 'yt_' + vid, ytId: vid, t: String(x.title || '').slice(0, 120), a: String(x.uploaderName || 'Music').slice(0, 80), d: Number(x.duration || 0), thumb: x.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`, src: 'yt' };
        });
      }
    } catch (e) { /* try next */ }
  }
  for (const base of INVIDIOUS) {
    try {
      const r = await fetchTimeout(`${base}/api/v1/search?q=${encodeURIComponent(q + ' audio')}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) continue;
      const j = await r.json();
      const items = (Array.isArray(j) ? j : []).filter((x) => x.videoId && Number(x.lengthSeconds || 0) >= 45 && Number(x.lengthSeconds || 0) <= 3600);
      if (items.length) {
        return items.slice(0, 18).map((x) => ({
          id: 'yt_' + x.videoId, ytId: x.videoId, t: String(x.title || '').slice(0, 120), a: String(x.author || 'Music').slice(0, 80),
          d: Number(x.lengthSeconds || 0), thumb: `https://i.ytimg.com/vi/${x.videoId}/hqdefault.jpg`, src: 'yt'
        }));
      }
    } catch (e) { /* try next */ }
  }
  return null;
}

async function searchYouTubeFallback(q) {
  try {
    const r = await fetchTimeout('https://www.youtube.com/results?search_query=' + encodeURIComponent(q + ' audio'), {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36', 'Accept-Language': 'en-US,en;q=0.9' }
    }, 5000);
    if (!r.ok) return [];
    const html = await r.text();
    const m = /var ytInitialData = (\{.*?\});<\/script>/.exec(html);
    if (!m) return [];
    const data = JSON.parse(m[1]);
    const secs = (((data.contents || {}).twoColumnSearchResultsRenderer || {}).primaryContents || {}).sectionListRenderer?.contents || [];
    const out = [];
    for (const s of secs) {
      for (const it of (s.itemSectionRenderer || {}).contents || []) {
        const v = it.videoRenderer;
        if (!v || !v.videoId) continue;
        const title = ((v.title || {}).runs || []).map((x) => x.text || '').join('');
        const artist = (((v.ownerText || {}).runs || [])[0] || {}).text || 'Music';
        const dur = parseDuration((v.lengthText || {}).simpleText || '');
        if (!title || dur < 45 || dur > 3600) continue;
        out.push({
          id: 'yt_' + v.videoId, ytId: v.videoId, t: title.slice(0, 120), a: artist.slice(0, 80),
          d: dur, thumb: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`, src: 'yt'
        });
        if (out.length >= 18) return out;
      }
    }
    return out;
  } catch (e) {
    return [];
  }
}

async function searchAudius(q) {
  try {
    const r = await fetchTimeout('https://api.audius.co/v1/tracks/search?app_name=ufq&limit=10&query=' + encodeURIComponent(q), {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    }, 4000);
    if (!r.ok) return [];
    const j = await r.json();
    return (j.data || [])
      .filter((x) => x.is_streamable && !x.is_delete && !x.is_stream_gated && Number(x.duration || 0) >= 45)
      .map((x) => ({
        id: String(x.id), t: String(x.title || 'Untitled').slice(0, 120), a: String((x.user || {}).name || 'Artist').slice(0, 80),
        d: Number(x.duration || 0), thumb: (x.artwork || {})['150x150'] || '',
        url: 'https://api.audius.co/v1/tracks/' + encodeURIComponent(String(x.id)) + '/stream?app_name=ufq', src: 'audius'
      }));
  } catch (e) {
    return [];
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=1200');
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(200).json({ results: [] });

  const [audius, pi] = await Promise.all([searchAudius(q), searchPipedInvidious(q)]);
  const yt = pi && pi.length ? pi : await searchYouTubeFallback(q);
  return res.status(200).json({ results: audius.concat(yt) });
}
