function parseDuration(str) {
  if (!str) return 0;
  const parts = String(str).split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.reduce((acc, v) => acc * 60 + v, 0);
}

async function searchAudius(q) {
  try {
    const r = await fetch('https://api.audius.co/v1/tracks/search?app_name=ufq&limit=10&query=' + encodeURIComponent(q), {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.data || [])
      .filter((x) => x.is_streamable && !x.is_delete && !x.is_stream_gated)
      .map((x) => ({
        id: String(x.id),
        t: String(x.title || 'Untitled').slice(0, 120),
        a: String((x.user || {}).name || 'Audius Artist').slice(0, 80),
        d: Number(x.duration || 0),
        src: 'audius'
      }));
  } catch (e) {
    return [];
  }
}

async function searchYouTube(q) {
  try {
    const r = await fetch('https://www.youtube.com/results?search_query=' + encodeURIComponent(q + ' audio'), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (!r.ok) return [];
    const html = await r.text();
    const m = /var ytInitialData = (\{.*?\});<\/script>/.exec(html);
    if (!m) return [];
    const data = JSON.parse(m[1]);
    const secs = (((data.contents || {}).twoColumnSearchResultsRenderer || {}).primaryContents || {}).sectionListRenderer?.contents || [];
    const out = [];
    for (const s of secs) {
      const items = (s.itemSectionRenderer || {}).contents || [];
      for (const it of items) {
        const v = it.videoRenderer;
        if (!v || !v.videoId) continue;
        const title = ((v.title || {}).runs || []).map((x) => x.text || '').join('');
        const artist = (((v.ownerText || {}).runs || [])[0] || {}).text || 'YouTube';
        const dur = parseDuration((v.lengthText || {}).simpleText || '');
        if (!title || dur > 1800) continue;
        out.push({
          id: 'yt_' + v.videoId,
          ytId: v.videoId,
          t: title.slice(0, 120),
          a: artist.slice(0, 80),
          d: dur,
          src: 'youtube'
        });
        if (out.length >= 16) return out;
      }
    }
    return out;
  } catch (e) {
    return [];
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=1200');
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(200).json({ results: [] });

  const [audius, yt] = await Promise.all([searchAudius(q), searchYouTube(q)]);
  return res.status(200).json({ results: audius.concat(yt) });
}
