export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=7200');
  const id = String(req.query.id || '').trim();
  if (!id) return res.status(400).json({ error: 'Missing id' });

  const apiKey = (process.env.TMDB_API_KEY || '').trim();
  if (apiKey && /^\d+$/.test(id)) {
    try {
      const url = `https://api.themoviedb.org/3/tv/${encodeURIComponent(id)}?api_key=${encodeURIComponent(apiKey)}&language=en-US`;
      const r = await fetch(url);
      if (r.ok) {
        const j = await r.json();
        const seasons = (j.seasons || [])
          .filter((s) => s.season_number >= 1 && s.episode_count > 0)
          .map((s) => ({ season_number: s.season_number, name: s.name || ('Season ' + s.season_number), episode_count: s.episode_count }));
        return res.status(200).json({
          id: String(j.id),
          title: j.name || '',
          overview: j.overview || '',
          rating: j.vote_average ? Number(j.vote_average).toFixed(1) : '',
          seasons: seasons.length ? seasons : [{ season_number: 1, name: 'Season 1', episode_count: 12 }]
        });
      }
    } catch (e) { /* fall through */ }
  }

  /* Fallback via TVMaze lookup (works for IMDb tt... IDs without any API key) */
  if (/^tt\d+$/.test(id)) {
    try {
      const look = await fetch(`https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(id)}`);
      if (look.ok) {
        const show = await look.json();
        const epsR = await fetch(`https://api.tvmaze.com/shows/${show.id}/episodes`);
        if (epsR.ok) {
          const eps = await epsR.json();
          const bySeason = {};
          (eps || []).forEach((ep) => {
            if (ep.season >= 1) bySeason[ep.season] = Math.max(bySeason[ep.season] || 0, ep.number || 1);
          });
          const seasons = Object.keys(bySeason).sort((a, b) => Number(a) - Number(b)).map((sn) => ({
            season_number: Number(sn),
            name: 'Season ' + sn,
            episode_count: bySeason[sn]
          }));
          if (seasons.length) return res.status(200).json({ id, title: show.name || '', seasons });
        }
      }
    } catch (e) { /* fall through */ }
  }

  return res.status(200).json({
    id,
    seasons: [
      { season_number: 1, name: 'Season 1', episode_count: 24 },
      { season_number: 2, name: 'Season 2', episode_count: 24 },
      { season_number: 3, name: 'Season 3', episode_count: 24 },
      { season_number: 4, name: 'Season 4', episode_count: 24 }
    ]
  });
}
