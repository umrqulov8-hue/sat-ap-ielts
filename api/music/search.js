async function searchAudius(q) {
  try {
    const r = await fetch('https://api.audius.co/v1/tracks/search?app_name=ufq&limit=30&query=' + encodeURIComponent(q), {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.data || [])
      .filter((x) => x.is_streamable && !x.is_delete && !x.is_stream_gated && Number(x.duration || 0) >= 45)
      .map((x) => ({
        id: String(x.id),
        t: String(x.title || 'Untitled').slice(0, 120),
        a: String((x.user || {}).name || 'Audius Artist').slice(0, 80),
        d: Number(x.duration || 0),
        url: 'https://api.audius.co/v1/tracks/' + encodeURIComponent(String(x.id)) + '/stream?app_name=ufq',
        src: 'Full'
      }));
  } catch (e) {
    return [];
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=1200');
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(200).json({ results: [] });

  const results = await searchAudius(q);
  return res.status(200).json({ results });
}
