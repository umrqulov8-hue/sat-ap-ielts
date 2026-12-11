/* Book Box (Goodindex): one function for the whole book shelf.
   Free books only: Project Gutenberg (public domain) and the Internet Archive's openly readable scans.
     /api/books?op=search&q=...       find books
     /api/books?op=popular            most read books on Project Gutenberg
     /api/books?op=info&src=pg&id=1342   one book (src: pg | ia)
     /api/books?op=text&id=1342&offset=0  the text of a Gutenberg book, one piece at a time
   Everything asked of other sites is built here from validated pieces, never from the raw request. */

const UA = 'Mozilla/5.0 (compatible; SATAP-BookBox/1.0; +https://satap.vercel.app)';
const PG = 'https://www.gutenberg.org';
const memory = new Map();

function remember(key, value, ms) {
  memory.set(key, { value, until: Date.now() + ms });
  if (memory.size > 40) memory.delete(memory.keys().next().value);
  return value;
}
function recall(key) {
  const hit = memory.get(key);
  if (!hit) return undefined;
  if (hit.until < Date.now()) { memory.delete(key); return undefined; }
  return hit.value;
}
async function fetchText(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms || 8000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' }, signal: ctrl.signal, redirect: 'follow' });
    if (!r.ok) throw new Error('upstream ' + r.status);
    return await r.text();
  } finally { clearTimeout(timer); }
}
function decode(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ').trim();
}
function pgCover(id) { return PG + '/cache/epub/' + id + '/pg' + id + '.cover.medium.jpg'; }

/* ---------- Project Gutenberg: the catalogue feed ---------- */
function pgEntries(xml) {
  const out = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const id = (/ebooks\/(\d+)\.opds<\/id>/.exec(e) || [])[1];
    if (!id) continue;
    const title = decode((/<title>([\s\S]*?)<\/title>/.exec(e) || [])[1]);
    const author = decode((/<content type="text">([\s\S]*?)<\/content>/.exec(e) || [])[1]);
    if (!title) continue;
    out.push({ src: 'pg', id, title, author, cover: pgCover(id) });
  }
  return out;
}
async function pgSearch(q) {
  return pgEntries(await fetchText(PG + '/ebooks/search.opds/?query=' + encodeURIComponent(q), 8000));
}
async function pgPopular() {
  const hit = recall('popular');
  if (hit) return hit;
  const list = pgEntries(await fetchText(PG + '/ebooks/search.opds/?sort_order=downloads', 8000)).slice(0, 24);
  return remember('popular', list, 6 * 3600 * 1000);
}
async function pgInfo(id) {
  const xml = await fetchText(PG + '/ebooks/' + id + '.opds', 8000);
  const entry = /<entry>([\s\S]*?)<\/entry>/.exec(xml);
  if (!entry) return null;
  const e = entry[1];
  const field = (name) => decode((new RegExp('<p>' + name + ':\\s*([\\s\\S]*?)</p>').exec(e) || [])[1]);
  const summary = decode((/<p>\s*Summary:\s*([\s\S]*?)<\/p>/.exec(e) || [])[1]);
  const subjects = [...e.matchAll(/<p>Subject:\s*([\s\S]*?)<\/p>/g)].map((m) => decode(m[1])).filter(Boolean).slice(0, 8);
  const author = field('Author').replace(/,\s*\d{3,4}\??\s*-\s*\d{0,4}\??\s*$/, '').split(',').reverse().map((x) => x.trim()).join(' ');
  return {
    src: 'pg', id: String(id), cover: pgCover(id),
    title: decode((/<title>([\s\S]*?)<\/title>/.exec(e) || [])[1]),
    author, summary, subjects,
    language: field('Language'), downloads: Number(field('Downloads')) || 0, published: field('Published'),
    formats: {
      epub: PG + '/ebooks/' + id + '.epub.images',
      kindle: PG + '/ebooks/' + id + '.kindle.images',
      txt: PG + '/ebooks/' + id + '.txt.utf-8',
      html: PG + '/ebooks/' + id + '.html.images'
    }
  };
}

/* the text itself, without the Project Gutenberg licence header and footer */
async function pgText(id) {
  const hit = recall('text:' + id);
  if (hit) return hit;
  const raw = (await fetchText(PG + '/cache/epub/' + id + '/pg' + id + '.txt', 9000)).replace(/\r\n?/g, '\n').replace(/^﻿/, '');
  if (raw.length > 14000000) throw new Error('too large');
  const start = /\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i.exec(raw);
  const end = /\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i.exec(raw);
  const body = raw.slice(start ? start.index + start[0].length : 0, end ? end.index : raw.length)
    .replace(/\[Illustration(?::[^\]]*)?\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  const head = raw.slice(0, start ? start.index : 0);
  const title = (/^Title:\s*(.+)$/im.exec(head) || [])[1] || '';
  const author = (/^Author:\s*(.+)$/im.exec(head) || [])[1] || '';
  return remember('text:' + id, { title: title.trim(), author: author.trim(), body }, 20 * 60 * 1000);
}

/* ---------- Open Library / Internet Archive: scans anyone may read ---------- */
function norm(s) { return String(s || '').toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]+/g, ''); }
async function olSearch(q) {
  const url = 'https://openlibrary.org/search.json?q=' + encodeURIComponent(q) +
    '&has_fulltext=true&public_scan_b=true&limit=20&fields=key,title,author_name,first_publish_year,cover_i,ia,ebook_access';
  const j = JSON.parse(await fetchText(url, 8000));
  const out = [];
  for (const d of j.docs || []) {
    if (d.ebook_access !== 'public') continue;
    const ia = (d.ia || []).find((x) => /^[A-Za-z0-9._-]+$/.test(x) && !/librivox|audio/i.test(x));
    if (!ia || !d.title) continue;
    out.push({
      src: 'ia', id: ia, title: d.title, author: (d.author_name || [])[0] || '', year: d.first_publish_year || '',
      cover: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-M.jpg' : ''
    });
  }
  return out;
}
async function iaInfo(id) {
  const j = JSON.parse(await fetchText('https://archive.org/metadata/' + id, 9000));
  const m = j.metadata || {};
  if (!m.title) return null;
  const files = (j.files || []).filter((f) => /\.pdf$/i.test(f.name || '') && !/_bw\.pdf$|_text\.pdf$/i.test(f.name || ''));
  const pdf = files.find((f) => /text pdf/i.test(f.format || '')) || files[0];
  const first = (v) => Array.isArray(v) ? v[0] : v;
  const desc = decode(Array.isArray(m.description) ? m.description.join(' ') : m.description || '');
  return {
    src: 'ia', id, cover: 'https://archive.org/services/img/' + id,
    title: decode(first(m.title)), author: decode(first(m.creator)), year: String(first(m.date) || '').slice(0, 4),
    summary: desc.slice(0, 700), subjects: [].concat(m.subject || []).slice(0, 8).map(decode),
    language: decode(first(m.language)),
    pdf: pdf ? 'https://archive.org/download/' + id + '/' + encodeURIComponent(pdf.name).replace(/%2F/g, '/') : '',
    pdfSize: pdf ? Number(pdf.size) || 0 : 0
  };
}

function send(res, code, body, cache) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache || 'no-store');
  res.status(code).send(JSON.stringify(body));
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Use GET.' });
  const q = req.query || {};
  const op = String(q.op || '');
  const CACHE = 'public, s-maxage=3600, stale-while-revalidate=86400';
  try {
    if (op === 'search') {
      const text = String(q.q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (text.length < 2) return send(res, 200, { results: [] });
      const [pg, ia] = await Promise.all([pgSearch(text).catch(() => []), olSearch(text).catch(() => [])]);
      const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
      const related = (b) => { const hay = (b.title + ' ' + b.author).toLowerCase(); return words.every((w) => hay.includes(w)); };
      const once = new Set();
      const firsts = pg.filter((b) => { const k = norm(b.title) + '|' + norm(b.author); if (once.has(k)) return false; once.add(k); return true; });
      pg.length = 0; pg.push(...firsts);
      ia.splice(0, ia.length, ...ia.filter(related));
      const have = pg.map((b) => norm(b.title));
      const extra = ia.filter((b) => { const t = norm(b.title); return t && !have.some((h) => h === t || h.startsWith(t) || t.startsWith(h)); });
      return send(res, 200, { results: pg.slice(0, 18).concat(extra.slice(0, 10)) }, CACHE);
    }
    if (op === 'popular') return send(res, 200, { results: await pgPopular() }, CACHE);
    if (op === 'info') {
      const id = String(q.id || '');
      const src = String(q.src || '');
      if (src === 'pg' && /^\d{1,7}$/.test(id)) { const b = await pgInfo(id); return b ? send(res, 200, b, CACHE) : send(res, 404, { error: 'Book not found.' }); }
      if (src === 'ia' && /^[A-Za-z0-9._-]{2,120}$/.test(id)) { const b = await iaInfo(id); return b ? send(res, 200, b, CACHE) : send(res, 404, { error: 'Book not found.' }); }
      return send(res, 400, { error: 'Unknown book.' });
    }
    if (op === 'text') {
      const id = String(q.id || '');
      if (!/^\d{1,7}$/.test(id)) return send(res, 400, { error: 'Unknown book.' });
      const offset = Math.max(0, Math.min(20000000, parseInt(q.offset, 10) || 0));
      const book = await pgText(id);
      const body = book.body;
      let end = Math.min(body.length, offset + 60000);
      if (end < body.length) { const cut = body.indexOf('\n\n', end); end = cut === -1 || cut - end > 4000 ? end : cut; }
      return send(res, 200, {
        title: book.title, author: book.author, total: body.length, offset,
        text: body.slice(offset, end), next: end < body.length ? end : null
      }, CACHE);
    }
    return send(res, 400, { error: 'Unknown request.' });
  } catch (e) {
    return send(res, 502, { error: 'The library did not answer. Try again in a moment.' });
  }
}
