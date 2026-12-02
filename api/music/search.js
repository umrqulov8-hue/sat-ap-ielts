async function searchAudius(q) {
  try {
    const r = await fetch('https://api.audius.co/v1/tracks/search?app_name=ufq&limit=15&query=' + encodeURIComponent(q), {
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
        url: 'https://api.audius.co/v1/tracks/' + encodeURIComponent(String(x.id)) + '/stream?app_name=ufq',
        src: 'Audius'
      }));
  } catch (e) {
    return [];
  }
}

async function searchItunes(q) {
  try {
    const r = await fetch('https://itunes.apple.com/search?term=' + encodeURIComponent(q) + '&media=music&limit=15', {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.results || [])
      .filter((x) => x.previewUrl && x.trackName)
      .map((x) => ({
        id: 'it_' + String(x.trackId),
        t: String(x.trackName).slice(0, 120),
        a: String(x.artistName || 'Artist').slice(0, 80),
        d: 30,
        url: x.previewUrl,
        src: 'Preview'
      }));
  } catch (e) {
    return [];
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=1200');
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(200).json({ results: [] });

  const [audius, itunes] = await Promise.all([searchAudius(q), searchItunes(q)]);
  return res.status(200).json({ results: audius.concat(itunes) });
}
