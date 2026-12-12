import { MANGA } from '@consumet/extensions';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MD = 'https://api.mangadex.org';
const MD_OK = 'contentRating%5B%5D=safe&contentRating%5B%5D=suggestive&includes%5B%5D=cover_art';
const memory = new Map();

function remember(key, value, ms) {
  memory.set(key, { value, until: Date.now() + ms });
  if (memory.size > 150) memory.delete(memory.keys().next().value);
  return value;
}

function recall(key) {
  const hit = memory.get(key);
  if (!hit) return undefined;
  if (hit.until < Date.now()) { memory.delete(key); return undefined; }
  return hit.value;
}

function sendJson(res, code, body, cacheSec = 0) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheSec > 0 ? `public, s-maxage=${cacheSec}, stale-while-revalidate=${cacheSec * 2}` : 'no-store');
  res.status(code).send(JSON.stringify(body));
}

async function fetchJson(url, ms = 9000) {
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

function normTitle(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function parseChNum(chStr, titleStr) {
  const raw = String(chStr || '').trim();
  if (raw !== '' && /^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  const m = /(?:ch(?:apter)?\.?\s*|#)(\d+(?:\.\d+)?)/i.exec(String(titleStr || raw));
  if (m) return Number(m[1]);
  const m2 = /(\d+(?:\.\d+)?)/.exec(raw);
  return m2 ? Number(m2[1]) : NaN;
}

function sortAndDedupeEnglishChapters(list) {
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

function proxyImgUrl(url, referer) {
  let u = '/api/manga/image-proxy?url=' + encodeURIComponent(url);
  if (referer) u += '&ref=' + encodeURIComponent(referer);
  return u;
}

function mdCover(m, size = 256) {
  const rel = (m.relationships || []).find((x) => x.type === 'cover_art');
  const f = rel && rel.attributes && rel.attributes.fileName;
  return f && /^[\w.-]+$/.test(f) ? `/api/books?op=cover&id=${m.id}&f=${encodeURIComponent(f)}&s=${size}` : '';
}

function mdText(o) { return o ? (o.en || Object.values(o)[0] || '') : ''; }

async function mdChaptersAll(id) {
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

function pickBestTitleMatch(results, targetTitle) {
  if (!Array.isArray(results) || !results.length) return null;
  const want = normTitle(targetTitle);
  const exact = results.find((r) => normTitle(r.title) === want);
  if (exact) return exact;
  const pref = results.find((r) => normTitle(r.title).startsWith(want) || want.startsWith(normTitle(r.title)));
  return pref || results[0];
}

async function fetchText(url, headers = {}, ms = 9000) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: ctrl.signal });
    if (!r.ok) throw new Error('upstream ' + r.status);
    return await r.text();
  } finally {
    clearTimeout(tid);
  }
}

async function wcChaptersByTitle(title, directId) {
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
  const cleanId = String(mangaId).split('/')[0];
  let mapped = [];
  try {
    const html = await fetchText(`https://weebcentral.com/series/${encodeURIComponent(cleanId)}/full-chapter-list`, {
      'HX-Request': 'true',
      'HX-Target': 'chapter-list',
      'HX-Current-URL': `https://weebcentral.com/series/${mangaId}`,
      Referer: `https://weebcentral.com/series/${mangaId}`
    }, 9000);
    const re = /href="[^"]*\/chapters\/([A-Za-z0-9_-]+)"[\s\S]*?<span[^>]*>\s*([^<]+?)\s*<\/span>/gi;
    let m;
    while ((m = re.exec(html))) {
      const cid = m[1], label = m[2].trim();
      const num = parseChNum(label, label);
      mapped.push({
        id: cid,
        ch: Number.isFinite(num) ? String(num) : label,
        num,
        title: /^chapter\s+\d/i.test(label) ? '' : label,
        lang: 'en',
        pages: 0,
        provider: 'wc'
      });
    }
  } catch (e) {
    const info = await Promise.race([wc.fetchMangaInfo(mangaId), new Promise((_, rej) => setTimeout(() => rej(new Error('wc info timeout')), 9000))]);
    const chs = (info && info.chapters) || [];
    mapped = chs.map((c, idx) => {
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
  }
  const res = sortAndDedupeEnglishChapters(mapped);
  if (res.length) remember(ckey, res, 3600 * 1000);
  return res;
}

async function mkSearch(text) {
  const searchUrl = `https://mangakatana.com/?search=${encodeURIComponent(text)}&search_by=book_name`;
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 8000);
  let r, html = '';
  try {
    r = await fetch(searchUrl, { headers: { 'User-Agent': UA }, signal: ctrl.signal, redirect: 'follow' });
    if (!r.ok) return [];
    html = await r.text();
  } finally { clearTimeout(tid); }

  if (r.url && /mangakatana\.com\/manga\/[^/?#]+/.test(r.url)) {
    const u = r.url.split('?')[0].replace(/\/+$/, '');
    const tM = /<h1[^>]*class="heading"[^>]*>([^<]+)<\/h1>/i.exec(html) || /<h1[^>]*>([^<]+)<\/h1>/i.exec(html);
    const imgM = /<div class="cover"[\s\S]*?<img[^>]+src="([^"]+)"/i.exec(html);
    return [{
      src: 'mk',
      id: u,
      title: (tM ? tM[1].trim() : text),
      cover: imgM ? proxyImgUrl(imgM[1], 'https://mangakatana.com/') : '',
      lang: 'en',
      note: 'MangaKatana · EN'
    }];
  }

  const out = [];
  const blockRe = /<div class="item"[\s\S]*?<div class="wrap_img"[\s\S]*?<img[^>]+src="([^"]+)"[\s\S]*?<h3 class="title"[\s\S]*?<a href="(https:\/\/mangakatana\.com\/manga\/[^"]+)"[^>]*>([^<]+)<\/a>/gi;
  let m;
  while ((m = blockRe.exec(html))) {
    out.push({
      src: 'mk',
      id: m[2].split('?')[0].replace(/\/+$/, ''),
      title: m[3].trim(),
      cover: proxyImgUrl(m[1], 'https://mangakatana.com/'),
      lang: 'en',
      note: 'MangaKatana · EN'
    });
    if (out.length >= 16) break;
  }
  return out;
}

async function mkInfo(seriesUrl) {
  const html = await fetchText(seriesUrl, {}, 9000);
  const tM = /<h1[^>]*class="heading"[^>]*>([^<]+)<\/h1>/i.exec(html) || /<h1[^>]*>([^<]+)<\/h1>/i.exec(html);
  const imgM = /<div class="cover"[\s\S]*?<img[^>]+src="([^"]+)"/i.exec(html);
  const sumM = /<div class="summary"[\s\S]*?<p>([\s\S]*?)<\/p>/i.exec(html);
  const authM = /class="author"[^>]*>([^<]+)</i.exec(html);
  const stM = /class="value status[^"]*"[^>]*>([^<]+)</i.exec(html);
  const genres = [...html.matchAll(/href="https:\/\/mangakatana\.com\/genre\/[^"]+"[^>]*>([^<]+)<\/a>/gi)].map((x) => x[1].trim()).slice(0, 10);
  return {
    src: 'mk',
    id: seriesUrl,
    title: tM ? tM[1].trim() : 'Untitled',
    author: authM ? authM[1].trim() : '',
    cover: imgM ? proxyImgUrl(imgM[1], 'https://mangakatana.com/') : '',
    language: 'English',
    summary: sumM ? sumM[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '',
    subjects: genres,
    facts: stM ? [stM[1].trim()] : []
  };
}

async function mkChaptersByTitle(title, directUrl) {
  const ckey = 'mkch:' + (directUrl || normTitle(title));
  const hit = recall(ckey);
  if (hit) return hit;

  let seriesUrl = directUrl || '';
  let html = '';
  if (!seriesUrl) {
    const searchUrl = `https://mangakatana.com/?search=${encodeURIComponent(title)}&search_by=book_name`;
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 9000);
    let r;
    try {
      r = await fetch(searchUrl, { headers: { 'User-Agent': UA }, signal: ctrl.signal, redirect: 'follow' });
      html = await r.text();
    } finally { clearTimeout(tid); }
    if (r.url && /mangakatana\.com\/manga\/[^/?#]+/.test(r.url)) {
      seriesUrl = r.url.split('?')[0].replace(/\/+$/, '');
    } else {
      const m = /href="(https:\/\/mangakatana\.com\/manga\/[^"]+)"[^>]*>([^<]+)<\/a>/gi;
      const cands = [];
      let hitM;
      while ((hitM = m.exec(html))) {
        if (!/\/c\d/.test(hitM[1])) cands.push({ id: hitM[1], title: hitM[2].trim() });
      }
      const best = pickBestTitleMatch(cands, title);
      if (!best) return [];
      seriesUrl = best.id;
      html = await fetchText(seriesUrl, {}, 9000);
    }
  } else {
    html = await fetchText(seriesUrl, {}, 9000);
  }

  const slug = seriesUrl.replace(/^https?:\/\/mangakatana\.com/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`href="(https://mangakatana\\.com${slug}/c[^"]+)"[^>]*>([^<]+)<`, 'gi');
  const mapped = [];
  let cm;
  while ((cm = re.exec(html))) {
    const chUrl = cm[1], label = cm[2].trim();
    const num = parseChNum(label, label);
    mapped.push({
      id: chUrl,
      ch: Number.isFinite(num) ? String(num) : label,
      num,
      title: /^chapter\s+\d/i.test(label) ? '' : label,
      lang: 'en',
      pages: 0,
      provider: 'mk'
    });
  }
  const res = sortAndDedupeEnglishChapters(mapped);
  if (res.length) remember(ckey, res, 3600 * 1000);
  return res;
}

async function ckFetchInfo(slug) {
  const html = await fetchText(`https://comick.art/comic/${encodeURIComponent(slug)}`, { Referer: 'https://comick.art' }, 9000);
  const m = /<script[^>]+id=["']comic-data["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!m) throw new Error('Comic not found.');
  const d = JSON.parse(m[1]);
  const genres = Array.isArray(d.md_comic_md_genres)
    ? d.md_comic_md_genres.map((g) => g && g.md_genres && g.md_genres.name).filter(Boolean)
    : [];
  const authors = Array.isArray(d.authors) ? d.authors.map((a) => a && a.name).filter(Boolean) : [];
  const cover = d.default_thumbnail ? proxyImgUrl(d.default_thumbnail, 'https://comick.art') : '';
  return {
    src: 'ck',
    id: d.slug || slug,
    title: d.title || 'Untitled',
    author: authors.slice(0, 3).join(', '),
    cover,
    language: 'English',
    summary: d.desc || '',
    subjects: genres.slice(0, 10),
    facts: [d.status === 1 ? 'Ongoing' : d.status === 2 ? 'Completed' : '', d.year ? String(d.year) : ''].filter(Boolean)
  };
}

async function ckSearch(text) {
  const ck = new MANGA.ComicK();
  let sr = await Promise.race([ck.search(text), new Promise((_, rej) => setTimeout(() => rej(new Error('ck search timeout')), 8000))]);
  let list = (sr && sr.results) || [];
  if (!list.length && /[-–—]/.test(text)) {
    const clean = text.replace(/[-–—]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (clean.length >= 2) {
      sr = await Promise.race([ck.search(clean), new Promise((_, rej) => setTimeout(() => rej(new Error('ck search timeout')), 8000))]).catch(() => null);
      list = (sr && sr.results) || [];
    }
  }
  return list.slice(0, 30).map((r) => ({
    src: 'ck',
    id: r.id,
    title: r.title || 'Untitled',
    cover: r.image ? proxyImgUrl(r.image, 'https://comick.art') : '',
    lang: 'en',
    note: 'ComicK · EN'
  }));
}

async function ckChaptersByTitle(title, directId) {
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
  const slug = String(mangaId).replace(/^\/+|\/+$/g, '');
  const collected = [];
  for (let page = 1; page <= 6; page++) {
    const j = await fetchJson(`https://comick.art/api/comics/${encodeURIComponent(slug)}/chapter-list?page=${page}`, 9000).catch(() => null);
    const rows = (j && Array.isArray(j.data) ? j.data : []);
    if (!rows.length) break;
    for (let i = 0; i < rows.length; i++) {
      const c = rows[i];
      if (c.lang && String(c.lang).toLowerCase() !== 'en') continue;
      const chapStr = c.chap != null ? String(c.chap) : String(collected.length + 1);
      const num = parseChNum(chapStr, c.title);
      collected.push({
        id: `${slug}/${c.hid}-chapter-${chapStr}-${c.lang || 'en'}`,
        ch: Number.isFinite(num) ? String(num) : (c.title || chapStr),
        num,
        title: c.title || '',
        lang: 'en',
        pages: Number(c.images_count || 0),
        provider: 'ck'
      });
    }
    const lastPage = Number(j.last_page || 1);
    if (page >= lastPage) break;
  }
  return remember(ckey, sortAndDedupeEnglishChapters(collected), 3600 * 1000);
}

async function getUnifiedChapters({ id, src = 'md', title = '' }) {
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

  if (src === 'mk') {
    const chapters = await mkChaptersByTitle(mdTitle, id).catch(() => []);
    return remember(ckey, { provider: 'mk', title: mdTitle, chapters }, chapters.length ? 3600 * 1000 : 1000);
  }
  if (src === 'wc') {
    let wcErr = '';
    const wcCh = await wcChaptersByTitle(mdTitle, id).catch((e) => { wcErr = e.message; return []; });
    if (wcCh.length) return remember(ckey, { provider: 'wc', title: mdTitle, chapters: wcCh }, 3600 * 1000);
    const mkCh = mdTitle ? await mkChaptersByTitle(mdTitle).catch(() => []) : [];
    return remember(ckey, { provider: mkCh.length ? 'mk' : 'wc', title: mdTitle, chapters: mkCh.length ? mkCh : wcCh, ...(wcErr && !mkCh.length ? { wcErr } : {}) }, mkCh.length ? 3600 * 1000 : 1000);
  }
  if (src === 'ck') {
    const ckCh = await ckChaptersByTitle(mdTitle, id).catch(() => []);
    return remember(ckey, { provider: 'ck', title: mdTitle, chapters: ckCh }, ckCh.length ? 3600 * 1000 : 1000);
  }

  const mdCh = /^[0-9a-f-]{36}$/.test(id) ? await mdChaptersAll(id).catch(() => []) : [];
  if (mdCh.length >= 15 || !mdTitle) return remember(ckey, { provider: 'md', title: mdTitle, chapters: mdCh }, 3600 * 1000);

  let wcErr = '';
  const [mkCh, wcCh] = await Promise.all([
    mkChaptersByTitle(mdTitle).catch(() => []),
    wcChaptersByTitle(mdTitle).catch((e) => { wcErr = e.message; return []; })
  ]);
  const candidates = [
    { provider: 'mk', chapters: mkCh },
    { provider: 'wc', chapters: wcCh },
    { provider: 'md', chapters: mdCh }
  ].sort((a, b) => b.chapters.length - a.chapters.length);

  return remember(ckey, { title: mdTitle, provider: candidates[0].provider, chapters: candidates[0].chapters, ...(wcErr ? { wcErr } : {}) }, candidates[0].chapters.length ? 3600 * 1000 : 1000);
}

async function getChapterPages({ cid, provider = 'md' }) {
  const ckey = `pg:${provider}:${cid}`;
  const hit = recall(ckey);
  if (hit) return hit;

  if (provider === 'mk') {
    const html = await fetchText(cid, {}, 9000);
    const arrM = /var\s+thzq\s*=\s*\[([^\]]+)\]/.exec(html);
    if (!arrM) return [];
    const pages = arrM[1]
      .split(',')
      .map((s) => s.replace(/["'\s]/g, '').trim())
      .filter((u) => /^https?:\/\//.test(u))
      .map((u) => proxyImgUrl(u, 'https://mangakatana.com/'));
    return remember(ckey, pages, 1800 * 1000);
  }
  if (provider === 'wc') {
    let pages = [];
    try {
      const html = await fetchText(`https://weebcentral.com/chapters/${encodeURIComponent(cid)}/images?is_prev=False&current_page=1&reading_style=long_strip`, {
        'HX-Request': 'true',
        'HX-Current-URL': `https://weebcentral.com/chapters/${cid}`,
        Referer: `https://weebcentral.com/chapters/${cid}`
      }, 9000);
      const re = /<img[^>]+src="([^"]+)"/gi;
      let m;
      while ((m = re.exec(html))) {
        const u = m[1];
        if (u && !u.includes('broken_image.jpg')) pages.push(proxyImgUrl(u, 'https://weebcentral.com'));
      }
    } catch {
      const wc = new MANGA.WeebCentral();
      const raw = await Promise.race([wc.fetchChapterPages(cid), new Promise((_, rej) => setTimeout(() => rej(new Error('wc pages timeout')), 9000))]);
      pages = (raw || []).map((p) => proxyImgUrl(typeof p === 'string' ? p : p.img, (p && p.headerForImage && p.headerForImage.Referer) || 'https://weebcentral.com'));
    }
    return remember(ckey, pages, 1800 * 1000);
  }
  if (provider === 'ck') {
    const ck = new MANGA.ComicK();
    const raw = await Promise.race([ck.fetchChapterPages(cid), new Promise((_, rej) => setTimeout(() => rej(new Error('ck pages timeout')), 9000))]);
    const pages = (raw || []).map((p) => {
      const u = typeof p === 'string' ? p : p.img;
      const rawRef = p && p.headerForImage && p.headerForImage.Referer;
      const ref = (rawRef && !/comick\.io/i.test(rawRef)) ? rawRef : 'https://comick.art';
      return proxyImgUrl(u, ref);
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
  const pages = files.filter((f) => /^[\w.-]+$/.test(f)).map((f) => proxyImgUrl(`${base}/${mode}/${hash}/${f}`, 'https://mangadex.org'));
  return remember(ckey, pages, 900 * 1000);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Use GET.' });
  const q = req.query || {};
  const op = String(q.op || '').trim();

  try {
    if (op === 'comics_popular') {
      const ckey = 'cpop:world';
      const hit = recall(ckey);
      if (hit) return sendJson(res, 200, { results: hit }, 3600);
      const [p1, p2] = await Promise.all([
        fetchJson('https://comick.art/api/search?page=1&sort=follow', 8000).catch(() => ({ data: [] })),
        fetchJson('https://comick.art/api/search?page=2&sort=follow', 8000).catch(() => ({ data: [] }))
      ]);
      const seen = new Set(), merged = [];
      for (const r of (p1.data || []).concat(p2.data || [])) {
        if (!r || !r.slug) continue;
        const k = normTitle(r.title || r.slug);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        merged.push({
          src: 'ck',
          id: r.slug,
          title: r.title || 'Untitled',
          cover: r.default_thumbnail ? proxyImgUrl(r.default_thumbnail, 'https://comick.art') : '',
          lang: 'en',
          note: 'ComicK · Worldwide'
        });
        if (merged.length >= 60) break;
      }
      return sendJson(res, 200, { results: remember(ckey, merged, 3600 * 1000) }, 3600);
    }

    if (op === 'comics_search') {
      const text = String(q.q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (text.length < 2) return sendJson(res, 200, { results: [] }, 300);
      const ckey = 'csearch:' + normTitle(text);
      const hit = recall(ckey);
      if (hit) return sendJson(res, 200, { results: hit }, 3600);
      const list = await ckSearch(text).catch(() => []);
      return sendJson(res, 200, { results: remember(ckey, list, 3600 * 1000) }, 3600);
    }

    if (op === 'popular') {
      const ckey = 'mpop:all';
      const hit = recall(ckey);
      if (hit) return sendJson(res, 200, { results: hit }, 3600);
      const [mdPop, mkPop] = await Promise.all([
        fetchJson(`${MD}/manga?limit=24&hasAvailableChapters=true&${MD_OK}&order%5BfollowedCount%5D=desc`, 8000)
          .then((j) => (j.data || []).map((m) => {
            const a = m.attributes || {};
            return { src: 'md', id: m.id, title: mdText(a.title) || 'Untitled', cover: mdCover(m), lang: 'en', note: [a.year || '', a.status || ''].filter(Boolean).join(' · ') };
          })).catch(() => []),
        fetchText('https://mangakatana.com/manga', {}, 8000).then((html) => {
          const out = [];
          const blockRe = /<div class="item"[\s\S]*?<div class="wrap_img"[\s\S]*?<img[^>]+src="([^"]+)"[\s\S]*?<h3 class="title"[\s\S]*?<a href="(https:\/\/mangakatana\.com\/manga\/[^"]+)"[^>]*>([^<]+)<\/a>/gi;
          let m;
          while ((m = blockRe.exec(html))) {
            out.push({ src: 'mk', id: m[2].split('?')[0].replace(/\/+$/, ''), title: m[3].trim(), cover: proxyImgUrl(m[1], 'https://mangakatana.com/'), lang: 'en', note: 'MangaKatana · EN' });
            if (out.length >= 20) break;
          }
          return out;
        }).catch(() => [])
      ]);
      const seen = new Set(), merged = [];
      for (const item of mdPop.concat(mkPop)) {
        const k = normTitle(item.title);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        merged.push(item);
      }
      return sendJson(res, 200, { results: remember(ckey, merged, 3600 * 1000) }, 3600);
    }

    if (op === 'search') {
      const text = String(q.q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (text.length < 2) return sendJson(res, 200, { results: [] }, 300);
      const ckey = 'msearch:' + normTitle(text);
      const hit = recall(ckey);
      if (hit) return sendJson(res, 200, { results: hit }, 3600);

      const wc = new MANGA.WeebCentral();
      const [mkRes, mdRes, wcRes] = await Promise.all([
        mkSearch(text).catch(() => []),
        fetchJson(`${MD}/manga?limit=18&title=${encodeURIComponent(text)}&${MD_OK}&order%5Brelevance%5D=desc`, 8000)
          .then((j) => (j.data || []).map((m) => {
            const a = m.attributes || {};
            return { src: 'md', id: m.id, title: mdText(a.title) || 'Untitled', cover: mdCover(m), lang: 'en', note: [a.year || '', a.status || ''].filter(Boolean).join(' · ') };
          })).catch(() => []),
        Promise.race([wc.search(text), new Promise((_, rej) => setTimeout(() => rej(new Error('wc timeout')), 7000))])
          .then((r) => ((r && r.results) || []).slice(0, 12).map((m) => ({
            src: 'wc', id: m.id, title: m.title || 'Untitled', cover: m.image ? proxyImgUrl(m.image, 'https://weebcentral.com') : '', lang: 'en', note: 'WeebCentral · EN'
          }))).catch(() => [])
      ]);
      const seen = new Set();
      const merged = [];
      for (const item of mkRes.concat(mdRes, wcRes)) {
        const k = normTitle(item.title);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        merged.push(item);
      }
      return sendJson(res, 200, { results: remember(ckey, merged, 3600 * 1000) }, 3600);
    }

    if (op === 'info') {
      const id = String(q.id || '').trim();
      const src = String(q.src || 'md').trim();
      if (!id) return sendJson(res, 400, { error: 'Missing id.' });
      const ckey = `minfo:${src}:${id}`;
      const hit = recall(ckey);
      if (hit) return sendJson(res, 200, hit, 3600);

      if (src === 'ck') {
        const out = await ckFetchInfo(id);
        return sendJson(res, 200, remember(ckey, out, 3600 * 1000), 3600);
      }

      if (src === 'mk' && /^https:\/\/mangakatana\.com\/manga\//i.test(id)) {
        const out = await mkInfo(id);
        return sendJson(res, 200, remember(ckey, out, 3600 * 1000), 3600);
      }

      if (src === 'wc') {
        const wc = new MANGA.WeebCentral();
        const info = await Promise.race([wc.fetchMangaInfo(id), new Promise((_, rej) => setTimeout(() => rej(new Error('wc info timeout')), 9000))]);
        const out = {
          src: 'wc', id, title: info.title || 'Untitled',
          author: Array.isArray(info.authors) ? info.authors.join(', ') : '',
          cover: info.image ? proxyImgUrl(info.image, 'https://weebcentral.com') : '',
          language: 'English', summary: info.description || '', subjects: info.genres || [],
          facts: [info.status || '', (info.chapters || []).length + ' chapters'].filter(Boolean)
        };
        return sendJson(res, 200, remember(ckey, out, 3600 * 1000), 3600);
      }
      if (src === 'md' && /^[0-9a-f-]{36}$/.test(id)) {
        const j = await fetchJson(`${MD}/manga/${encodeURIComponent(id)}?includes%5B%5D=cover_art&includes%5B%5D=author`, 9000);
        const m = j.data;
        if (!m || !m.attributes) return sendJson(res, 404, { error: 'Not found.' });
        const a = m.attributes;
        const out = {
          src: 'md', id: m.id, title: mdText(a.title) || 'Untitled',
          author: (m.relationships || []).filter((x) => x.type === 'author' && x.attributes).map((x) => x.attributes.name).slice(0, 3).join(', '),
          cover: mdCover(m, 512), language: 'English', summary: mdText(a.description),
          subjects: (a.tags || []).map((t) => t.attributes && t.attributes.name && t.attributes.name.en).filter(Boolean).slice(0, 10),
          facts: [String(a.status || '').replace(/_/g, ' '), a.year ? String(a.year) : ''].filter(Boolean)
        };
        return sendJson(res, 200, remember(ckey, out, 3600 * 1000), 3600);
      }
      return sendJson(res, 400, { error: 'Unknown manga source.' });
    }

    if (op === 'chapters') {
      const id = String(q.id || '').trim();
      const src = String(q.src || 'md').trim();
      const title = String(q.title || '').trim();
      if (!id) return sendJson(res, 400, { error: 'Missing id.' });
      return sendJson(res, 200, await getUnifiedChapters({ id, src, title }), 3600);
    }

    if (op === 'read') {
      const cid = String(q.cid || '').trim();
      const provider = String(q.provider || 'md').trim();
      if (!cid || !['md', 'wc', 'ck', 'mk'].includes(provider)) return sendJson(res, 400, { error: 'Invalid request.' });
      return sendJson(res, 200, { provider, pages: await getChapterPages({ cid, provider }) }, 1800);
    }

    if (op === 'image-proxy') {
      const rawUrl = String(q.url || '').trim();
      const ref = String(q.ref || '').trim();
      if (!/^https:\/\/[^\s]+$/i.test(rawUrl)) return res.status(400).send('Invalid image URL.');
      let parsed;
      try { parsed = new URL(rawUrl); } catch { return res.status(400).send('Bad URL.'); }
      if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0)/i.test(parsed.hostname)) return res.status(403).send('Blocked host.');
      const headers = { 'User-Agent': UA, Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' };
      if (/^https?:\/\//i.test(ref)) headers.Referer = ref;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 14000);
      try {
        const r = await fetch(rawUrl, { headers, signal: ctrl.signal, redirect: 'follow' });
        const type = r.headers.get('content-type') || '';
        if (!r.ok || (!/^image\//i.test(type) && !/^application\/octet-stream/i.test(type))) return res.status(r.status || 502).send('Upstream image unavailable.');
        const buf = Buffer.from(await r.arrayBuffer());
        res.setHeader('Content-Type', /^image\//i.test(type) ? type : 'image/jpeg');
        res.setHeader('Cache-Control', 'public, s-maxage=604800, max-age=86400, stale-while-revalidate=86400');
        return res.status(200).send(buf);
      } finally { clearTimeout(timer); }
    }

    return sendJson(res, 400, { error: 'Unknown op.' });
  } catch (e) {
    return sendJson(res, 502, { error: 'Manga service error.' });
  }
}
