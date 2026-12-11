import { MANGA } from '@consumet/extensions';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MD = 'https://api.mangadex.org';
const memory = new Map();

export function remember(key, value, ms) {
  memory.set(key, { value, until: Date.now() + ms });
  if (memory.size > 150) memory.delete(memory.keys().next().value);
  return value;
}

export function recall(key) {
  const hit = memory.get(key);
  if (!hit) return undefined;
  if (hit.until < Date.now()) { memory.delete(key); return undefined; }
  return hit.value;
}

export function sendJson(res, code, body, cacheSec = 0) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheSec > 0 ? `public, s-maxage=${cacheSec}, stale-while-revalidate=${cacheSec * 2}` : 'no-store');
  res.status(code).send(JSON.stringify(body));
}

export async function fetchJson(url, ms = 9000) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctrl.signal });
    if (!r.ok) throw new Error('upstream ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(tid);
  }
}

export function normTitle(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function parseChNum(chStr, titleStr) {
  const raw = String(chStr || '').trim();
  if (raw !== '' && /^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  const m = /(?:ch(?:apter)?\.?\s*|#)(\d+(?:\.\d+)?)/i.exec(String(titleStr || raw));
  if (m) return Number(m[1]);
  const m2 = /(\d+(?:\.\d+)?)/.exec(raw);
  return m2 ? Number(m2[1]) : NaN;
}

export function sortAndDedupeEnglishChapters(list) {
  const byKey = new Map();
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.lang && String(c.lang).toLowerCase() !== 'en') continue;
    const num = Number.isFinite(c.num) ? c.num : parseChNum(c.ch, c.title);
    const key = Number.isFinite(num) ? `n:${num}` : `t:${normTitle(c.title || c.id || i)}`;
    const prev = byKey.get(key);
    if (!prev || (c.pages || 0) > (prev.pages || 0)) {
      byKey.set(key, {
        id: c.id,
        ch: Number.isFinite(num) ? String(num) : (c.ch || String(i + 1)),
        num: Number.isFinite(num) ? num : 999999 + i,
        title: c.title || '',
        lang: 'en',
        pages: Number(c.pages || 0),
        provider: c.provider
      });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.num - b.num);
}

export function proxyImgUrl(url, referer) {
  let u = '/api/manga/image-proxy?url=' + encodeURIComponent(url);
  if (referer) u += '&ref=' + encodeURIComponent(referer);
  return u;
}

/* ---------- Provider 1: MangaDex (strict EN + full pagination) ---------- */
export async function mdChaptersAll(id) {
  const ckey = 'mdch_en:' + id;
  const hit = recall(ckey);
  if (hit) return hit;

  const collected = [];
  let offset = 0;
  const limit = 500;
  for (let page = 0; page < 10; page++) {
    const url = `${MD}/manga/${encodeURIComponent(id)}/feed?limit=${limit}&offset=${offset}&translatedLanguage%5B%5D=en&order%5Bchapter%5D=asc&contentRating%5B%5D=safe&contentRating%5B%5D=suggestive&includeExternalUrl=0`;
    const j = await fetchJson(url, 9000);
    const rows = j.data || [];
    for (const c of rows) {
      const a = c.attributes || {};
      if (a.translatedLanguage !== 'en' || a.externalUrl || Number(a.pages || 0) <= 0) continue;
      collected.push({
        id: c.id,
        ch: a.chapter || '',
        num: parseChNum(a.chapter, a.title),
        title: a.title || '',
        lang: 'en',
        pages: Number(a.pages || 0),
        provider: 'md'
      });
    }
    const total = Number(j.total || 0);
    offset += limit;
    if (rows.length < limit || offset >= total) break;
  }
  return remember(ckey, sortAndDedupeEnglishChapters(collected), 3600 * 1000);
}

/* ---------- Provider 2: WeebCentral (English full archive) ---------- */
function pickBestTitleMatch(results, targetTitle) {
  if (!Array.isArray(results) || !results.length) return null;
  const want = normTitle(targetTitle);
  const exact = results.find((r) => normTitle(r.title) === want);
  if (exact) return exact;
  const pref = results.find((r) => normTitle(r.title).startsWith(want) || want.startsWith(normTitle(r.title)));
  return pref || results[0];
}

export async function wcChaptersByTitle(title, directId) {
  const ckey = 'wcch:' + (directId || normTitle(title));
  const hit = recall(ckey);
  if (hit) return hit;

  const wc = new MANGA.WeebCentral();
  let mangaId = directId;
  if (!mangaId) {
    const sr = await Promise.race([wc.search(title), new Promise((_, rej) => setTimeout(() => rej(new Error('wc search timeout')), 8000))]);
    const match = pickBestTitleMatch(sr && sr.results, title);
    if (!match) return [];
    mangaId = match.id;
  }
  const info = await Promise.race([wc.fetchMangaInfo(mangaId), new Promise((_, rej) => setTimeout(() => rej(new Error('wc info timeout')), 9000))]);
  const chs = (info && info.chapters) || [];
  const mapped = chs.map((c, idx) => {
    const num = parseChNum(c.chapterNumber, c.title);
    return {
      id: c.id,
      ch: Number.isFinite(num) ? String(num) : (c.title || String(idx + 1)),
      num,
      title: c.title && !/^chapter\s+\d/i.test(c.title) ? c.title : '',
      lang: 'en',
      pages: 0,
      provider: 'wc'
    };
  });
  return remember(ckey, sortAndDedupeEnglishChapters(mapped), 3600 * 1000);
}

/* ---------- Provider 3: ComicK (filtered strictly to en) ---------- */
export async function ckChaptersByTitle(title, directId) {
  const ckey = 'ckch:' + (directId || normTitle(title));
  const hit = recall(ckey);
  if (hit) return hit;

  const ck = new MANGA.ComicK();
  let mangaId = directId;
  if (!mangaId) {
    const sr = await Promise.race([ck.search(title), new Promise((_, rej) => setTimeout(() => rej(new Error('ck search timeout')), 8000))]);
    const match = pickBestTitleMatch(sr && sr.results, title);
    if (!match) return [];
    mangaId = match.id;
  }
  const info = await Promise.race([ck.fetchMangaInfo(mangaId), new Promise((_, rej) => setTimeout(() => rej(new Error('ck info timeout')), 9000))]);
  const chs = (info && info.chapters) || [];
  const mapped = chs
    .filter((c) => !c.lang || String(c.lang).toLowerCase() === 'en')
    .map((c, idx) => {
      const num = parseChNum(c.chapterNumber, c.title);
      return {
        id: c.id,
        ch: Number.isFinite(num) ? String(num) : (c.title || String(idx + 1)),
        num,
        title: c.title || '',
        lang: 'en',
        pages: 0,
        provider: 'ck'
      };
    });
  return remember(ckey, sortAndDedupeEnglishChapters(mapped), 3600 * 1000);
}

export async function getUnifiedChapters({ id, src = 'md', title = '' }) {
  const ckey = `uni:${src}:${id}:${normTitle(title)}`;
  const hit = recall(ckey);
  if (hit) return hit;

  let mdTitle = title;
  if (!mdTitle && src === 'md' && /^[0-9a-f-]{36}$/.test(id)) {
    try {
      const j = await fetchJson(`${MD}/manga/${encodeURIComponent(id)}`, 6000);
      const tObj = j && j.data && j.data.attributes && j.data.attributes.title;
      mdTitle = (tObj && (tObj.en || Object.values(tObj)[0])) || '';
    } catch {}
  }

  if (src === 'wc') {
    const chapters = await wcChaptersByTitle(mdTitle, id).catch(() => []);
    return remember(ckey, { provider: 'wc', title: mdTitle, chapters }, 3600 * 1000);
  }
  if (src === 'ck') {
    const ckCh = await ckChaptersByTitle(mdTitle, id).catch(() => []);
    if (ckCh.length >= 10 || !mdTitle) {
      return remember(ckey, { provider: 'ck', title: mdTitle, chapters: ckCh }, 3600 * 1000);
    }
    const wcCh = await wcChaptersByTitle(mdTitle).catch(() => []);
    const best = wcCh.length > ckCh.length ? { provider: 'wc', chapters: wcCh } : { provider: 'ck', chapters: ckCh };
    return remember(ckey, { title: mdTitle, ...best }, 3600 * 1000);
  }

  const mdCh = /^[0-9a-f-]{36}$/.test(id) ? await mdChaptersAll(id).catch(() => []) : [];
  if (mdCh.length >= 15 || !mdTitle) {
    return remember(ckey, { provider: 'md', title: mdTitle, chapters: mdCh }, 3600 * 1000);
  }

  /* Fallback to WeebCentral + ComicK when MangaDex has 0 or few English chapters (e.g., licensed/DMCA) */
  const [wcCh, ckCh] = await Promise.all([
    wcChaptersByTitle(mdTitle).catch(() => []),
    ckChaptersByTitle(mdTitle).catch(() => [])
  ]);
  const candidates = [
    { provider: 'md', chapters: mdCh },
    { provider: 'wc', chapters: wcCh },
    { provider: 'ck', chapters: ckCh }
  ].sort((a, b) => b.chapters.length - a.chapters.length);

  return remember(ckey, { title: mdTitle, provider: candidates[0].provider, chapters: candidates[0].chapters }, 3600 * 1000);
}

export async function getChapterPages({ cid, provider = 'md' }) {
  const ckey = `pg:${provider}:${cid}`;
  const hit = recall(ckey);
  if (hit) return hit;

  if (provider === 'wc') {
    const wc = new MANGA.WeebCentral();
    const raw = await Promise.race([wc.fetchChapterPages(cid), new Promise((_, rej) => setTimeout(() => rej(new Error('wc pages timeout')), 9000))]);
    const pages = (raw || []).map((p) => {
      const url = typeof p === 'string' ? p : p.img;
      const ref = (p && p.headerForImage && p.headerForImage.Referer) || 'https://weebcentral.com';
      return proxyImgUrl(url, ref);
    });
    return remember(ckey, pages, 1800 * 1000);
  }

  if (provider === 'ck') {
    const ck = new MANGA.ComicK();
    const raw = await Promise.race([ck.fetchChapterPages(cid), new Promise((_, rej) => setTimeout(() => rej(new Error('ck pages timeout')), 9000))]);
    const pages = (raw || []).map((p) => {
      const url = typeof p === 'string' ? p : p.img;
      const ref = (p && p.headerForImage && p.headerForImage.Referer) || 'https://comick.io';
      return proxyImgUrl(url, ref);
    });
    return remember(ckey, pages, 1800 * 1000);
  }

  const j = await fetchJson(`${MD}/at-home/server/${encodeURIComponent(cid)}`, 9000);
  const base = String(j.baseUrl || '');
  const ch = j.chapter || {};
  const hash = String(ch.hash || '');
  const useSaver = Array.isArray(ch.dataSaver) && ch.dataSaver.length > 0;
  const files = useSaver ? ch.dataSaver : (ch.data || []);
  const mode = useSaver ? 'data-saver' : 'data';
  if (!/^https:\/\/[a-z0-9.-]+/i.test(base) || !/^[a-zA-Z0-9_-]{8,80}$/.test(hash)) return [];
  const pages = files
    .filter((f) => /^[\w.-]+$/.test(f))
    .map((f) => proxyImgUrl(`${base}/${mode}/${hash}/${f}`, 'https://mangadex.org'));
  return remember(ckey, pages, 900 * 1000);
}
