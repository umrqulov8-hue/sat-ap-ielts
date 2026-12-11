const CURATED_TRENDING = [
  { id: '299534', type: 'movie', title: 'Avengers: Endgame', year: '2019', rating: '8.3', poster: 'https://image.tmdb.org/t/p/w500/or06FN3Dka5tukK1e9sl16pB3iy.jpg', overview: 'After the devastating events of Infinity War, the Avengers assemble once more to reverse Thanos\' actions and restore balance to the universe.' },
  { id: '569094', type: 'movie', title: 'Spider-Man: Across the Spider-Verse', year: '2023', rating: '8.4', poster: 'https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg', overview: 'Miles Morales catapults across the Multiverse, where he encounters a team of Spider-People charged with protecting its very existence.' },
  { id: '1022789', type: 'movie', title: 'Inside Out 2', year: '2024', rating: '7.6', poster: 'https://image.tmdb.org/t/p/w500/vpnVM9B6NMmQpWeZvzLvDESb2QY.jpg', overview: 'Teenager Riley\'s mind headquarters is undergoing a sudden demolition to make room for something entirely unexpected: new Emotions.' },
  { id: '157336', type: 'movie', title: 'Interstellar', year: '2014', rating: '8.4', poster: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg', overview: 'A team of explorers travel through a wormhole in space in an attempt to ensure humanity\'s survival.' },
  { id: '693134', type: 'movie', title: 'Dune: Part Two', year: '2024', rating: '8.2', poster: 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg', overview: 'Paul Atreides unites with Chani and the Fremen while on a warpath of revenge against the conspirators who destroyed his family.' },
  { id: '533535', type: 'movie', title: 'Deadpool & Wolverine', year: '2024', rating: '7.7', poster: 'https://image.tmdb.org/t/p/w500/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg', overview: 'A listless Wade Wilson toils away in civilian life until his homeworld faces an existential threat, forcing him to suit up alongside Wolverine.' },
  { id: '1241982', type: 'movie', title: 'Moana 2', year: '2024', rating: '7.1', poster: 'https://image.tmdb.org/t/p/w500/aLVkiINlIeCkcZIzb7XHzPYgO6L.jpg', overview: 'After receiving an unexpected call from her wayfinding ancestors, Moana journeys to the far seas of Oceania and into dangerous waters.' },
  { id: '872585', type: 'movie', title: 'Oppenheimer', year: '2023', rating: '8.1', poster: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg', overview: 'The story of J. Robert Oppenheimer\'s role in the development of the atomic bomb during World War II.' },
  { id: '1429', type: 'tv', title: 'Attack on Titan', year: '2013', rating: '8.7', poster: 'https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg', overview: 'After his hometown is destroyed and his mother is killed, young Eren Jaeger vows to cleanse the earth of the giant humanoid Titans.' },
  { id: '127532', type: 'tv', title: 'Solo Leveling', year: '2024', rating: '8.5', poster: 'https://image.tmdb.org/t/p/w500/geCRueV3ElhRTr0xtJuEWJt6dJ1.jpg', overview: 'In a world of gifted hunters and monsters, a weak hunter Sung Jinwoo gains extraordinary abilities through a mysterious program.' },
  { id: '66732', type: 'tv', title: 'Stranger Things', year: '2016', rating: '8.6', poster: 'https://image.tmdb.org/t/p/w500/uOOtwVbSr4QDjAGIifLDwpb2Pdl.jpg', overview: 'When a young boy vanishes, a small town uncovers a mystery involving secret experiments, terrifying supernatural forces, and one strange little girl.' },
  { id: '1396', type: 'tv', title: 'Breaking Bad', year: '2008', rating: '8.9', poster: 'https://image.tmdb.org/t/p/w500/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg', overview: 'A chemistry teacher diagnosed with inoperable lung cancer turns to manufacturing and selling methamphetamine with a former student.' },
  { id: '94605', type: 'tv', title: 'Arcane', year: '2021', rating: '8.8', poster: 'https://image.tmdb.org/t/p/w500/fqldf2t8ztc93wn3kMx76v.jpg', overview: 'Amid the stark discord of twin cities Piltover and Zaun, two sisters fight on rival sides of a war between magic technologies and clashing convictions.' },
  { id: '85937', type: 'tv', title: 'Demon Slayer: Kimetsu no Yaiba', year: '2019', rating: '8.7', poster: 'https://image.tmdb.org/t/p/w500/xUfRZu2mi8jH6SzQEJGP6tjBuYj.jpg', overview: 'A family is attacked by demons and only two members survive — Tanjiro and his sister Nezuko, who is turning into a demon slowly.' },
  { id: '93405', type: 'tv', title: 'Squid Game', year: '2021', rating: '7.8', poster: 'https://image.tmdb.org/t/p/w500/dDlEmu3EZ0Pgg93K2SVNLCjCSvE.jpg', overview: 'Hundreds of cash-strapped players accept a strange invitation to compete in children\'s games for a tempting prize with deadly high stakes.' },
  { id: '37854', type: 'tv', title: 'One Piece', year: '1999', rating: '8.7', poster: 'https://image.tmdb.org/t/p/w500/cMD9Ygz11zjJzAovURpO75Qg7rT.jpg', overview: 'Monkey D. Luffy sets off on an adventure with his pirate crew in hopes of finding the greatest treasure ever, known as the "One Piece."' }
];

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

function mapAnilist(m) {
  const title = (m.title && (m.title.english || m.title.romaji || m.title.native)) || 'Untitled';
  const y = m.seasonYear || (m.startDate && m.startDate.year) || '';
  const desc = String(m.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    id: String(m.id),
    anilistId: String(m.id),
    type: 'anime',
    title,
    year: y ? String(y) : '',
    releaseDate: y ? y + '-01-01' : '',
    rating: m.averageScore ? (Number(m.averageScore) / 10).toFixed(1) : '',
    poster: (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)) || '',
    overview: desc,
    episodes: Number(m.episodes) || 24
  };
}

async function anilistTrending(page) {
  const query = `query ($page: Int) {
    Page(page: $page, perPage: 20) {
      pageInfo { hasNextPage }
      media(type: ANIME, sort: TRENDING_DESC, isAdult: false) {
        id
        title { romaji english native }
        description(asHtml: false)
        seasonYear
        startDate { year }
        episodes
        averageScore
        coverImage { large extraLarge }
      }
    }
  }`;
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { page } })
  });
  if (!r.ok) throw new Error('AniList ' + r.status);
  const j = await r.json();
  const p = (j.data && j.data.Page) || {};
  return {
    results: (p.media || []).map(mapAnilist),
    hasMore: !!(p.pageInfo && p.pageInfo.hasNextPage)
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');
  const rawType = req.query.type;
  const type = rawType === 'movie' || rawType === 'tv' || rawType === 'anime' ? rawType : 'all';
  const page = Math.max(1, Number(req.query.page) || 1);
  const apiKey = (process.env.TMDB_API_KEY || '').trim();

  if (type === 'anime') {
    try {
      const ani = await anilistTrending(page);
      return res.status(200).json({ results: ani.results, page, hasMore: ani.hasMore, fallback: false });
    } catch (err) {
      const list = CURATED_TRENDING.filter((x) => /titan|solo|one piece|demon/i.test(x.title));
      return res.status(200).json({ results: page === 1 ? list : [], page, hasMore: false, fallback: true, error: err.message });
    }
  }

  if (!apiKey) {
    const list = type === 'all' ? CURATED_TRENDING : CURATED_TRENDING.filter((x) => x.type === type);
    return res.status(200).json({ results: page === 1 ? list : [], page, hasMore: false, fallback: true });
  }

  try {

    const endpoint = `https://api.themoviedb.org/3/trending/${type}/week?api_key=${encodeURIComponent(apiKey)}&language=en-US&page=${page}`;
    const r = await fetch(endpoint);
    if (!r.ok) throw new Error('TMDB ' + r.status);
    const j = await r.json();
    const results = (j.results || [])
      .filter((x) => x.media_type !== 'person' && !isPorn(x))
      .map((x) => mapTmdb(x, type === 'all' ? null : type));
    return res.status(200).json({ results, page, hasMore: page < Math.min(20, Number(j.total_pages || 1)), fallback: false });
  } catch (err) {
    const list = type === 'all' ? CURATED_TRENDING : CURATED_TRENDING.filter((x) => x.type === type);
    return res.status(200).json({ results: page === 1 ? list : [], page, hasMore: false, fallback: true, error: err.message });
  }
}
