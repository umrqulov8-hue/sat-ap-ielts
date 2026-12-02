const PORN_QUERY = /\b(porn|porno|pornography|pornhub|xvideos|xnxx|hentai|jav|brazzers|bangbros|onlyfans|erotica|softcore|xxx|milf|bdsm|fetish|nsfw|incest|chaturbate|redtube|youporn)\b/i;
const PORN_TEXT = /\b(porn|porno|pornographic|pornography|hentai|jav|erotica|softcore|xxx|brazzers|onlyfans|fetish|bdsm|explicit sex|hardcore sex|adult film|adult video)\b/i;
function isPorn(item) {
  if (!item) return true;
  if (item.adult === true) return true;
  return PORN_TEXT.test(String(item.title || item.name || '') + ' ' + String(item.overview || ''));
}

function mapTmdb(item, forcedType) {
  const type = forcedType || (item.media_type === 'tv' ? 'tv' : 'movie');
  const title = item.title || item.name || 'Untitled';
  const rawDate = item.release_date || item.first_air_date || '';
  return {
    id: String(item.id),
    type,
    title,
    year: rawDate ? rawDate.slice(0, 4) : '',
    releaseDate: rawDate || '',
    rating: item.vote_average ? Number(item.vote_average).toFixed(1) : '',
    poster: item.poster_path ? 'https://image.tmdb.org/t/p/w500' + item.poster_path : '',
    overview: item.overview || ''
  };
}

async function fallbackSearch(q, type) {
  const clean = q.trim().toLowerCase();
  const first = (/^[a-z0-9]/.exec(clean) || ['a'])[0];
  const url = `https://v3.sg.media-imdb.com/suggestion/${first}/${encodeURIComponent(clean)}.json`;
  const r = await fetch(url);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.d || [])
    .filter((x) => x.id && /^tt\d+/.test(x.id) && (x.qid === 'movie' || x.qid === 'tvSeries' || x.qid === 'tvMiniSeries'))
    .map((x) => ({
      id: x.id,
      type: x.qid === 'movie' ? 'movie' : 'tv',
      title: x.l || 'Untitled',
      year: x.y ? String(x.y) : '',
      rating: '',
      poster: x.i && x.i.imageUrl ? x.i.imageUrl.replace(/\._V1_.*\./, '._V1_SX500.') : '',
      overview: x.s || ''
    }))
    .filter((x) => type === 'all' || x.type === type);
}

export default async function handler(req, res) {
  const q = String(req.query.q || '').trim();
  const rawType = req.query.type;
  const type = rawType === 'movie' || rawType === 'tv' || rawType === 'anime' ? rawType : 'all';
  const page = Math.max(1, Number(req.query.page) || 1);
  if (!q) return res.status(200).json({ results: [], page, hasMore: false });
  if (PORN_QUERY.test(q)) return res.status(200).json({ results: [], page, hasMore: false, blocked: true });

  const apiKey = (process.env.TMDB_API_KEY || '').trim();
  if (!apiKey) {
    try {
      const results = await fallbackSearch(q, type === 'anime' ? 'all' : type);
      return res.status(200).json({ results: page === 1 ? results : [], page, hasMore: false, fallback: true });
    } catch (err) {
      return res.status(200).json({ results: [], page, hasMore: false, fallback: true, error: err.message });
    }
  }

  try {
    const path = (type === 'all' || type === 'anime') ? 'multi' : type;
    const url = `https://api.themoviedb.org/3/search/${path}?api_key=${encodeURIComponent(apiKey)}&language=en-US&include_adult=false&page=${page}&query=${encodeURIComponent(q)}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error('TMDB ' + r.status);
    const j = await r.json();
    const raw = (j.results || []).filter((x) => x.media_type !== 'person' && !isPorn(x));
    const filtered = type === 'anime'
      ? raw.filter((x) => (Array.isArray(x.genre_ids) && x.genre_ids.indexOf(16) > -1) || x.original_language === 'ja')
      : raw;
    const seen = {};
    const results = (filtered.length ? filtered : raw).map((x) => mapTmdb(x, (type === 'all' || type === 'anime') ? null : type))
      .filter((x) => { var k = x.type + ':' + x.id; if (seen[k]) return false; seen[k] = 1; return true; });
    return res.status(200).json({ results, page, hasMore: page < Math.min(20, Number(j.total_pages || 1)), fallback: false });
  } catch (err) {
    try {
      const results = await fallbackSearch(q, type === 'anime' ? 'all' : type);
      return res.status(200).json({ results: page === 1 ? results : [], page, hasMore: false, fallback: true });
    } catch (e2) {
      return res.status(500).json({ error: err.message });
    }
  }
}
