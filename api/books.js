/* Book Box (Goodindex): one function for the whole book shelf.
   Free books only: Project Gutenberg (public domain), Uzbek Wikisource (public domain) and the Internet Archive's openly readable texts.
     /api/books?op=search&q=...       find books
     /api/books?op=popular            most read books on Project Gutenberg
     /api/books?op=info&src=pg&id=1342   one book (src: pg | ia)
     /api/books?op=text&id=1342&offset=0  the text of a Gutenberg book, one piece at a time
   Everything asked of other sites is built here from validated pieces, never from the raw request. */

const UA = 'SATAP-BookBox/1.0 (https://satap.vercel.app; educational reading shelf)';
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
/* every HTML entity a book site may send: named (&eacute; &rsquo;), decimal (&#039;) and hex (&#x27;), even twice-encoded (&amp;#039;) */
const LATIN1 = 'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'.split(' ');
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '\u2013', mdash: '\u2014', lsquo: '\u2018', rsquo: '\u2019', sbquo: '\u201A', ldquo: '\u201C', rdquo: '\u201D', bdquo: '\u201E', hellip: '\u2026', bull: '\u2022', trade: '\u2122', euro: '\u20AC', oelig: '\u0153', OElig: '\u0152', scaron: '\u0161', Scaron: '\u0160', dagger: '\u2020', prime: '\u2032', Prime: '\u2033', larr: '\u2190', rarr: '\u2192', minus: '\u2212', ensp: ' ', emsp: ' ', thinsp: ' ', zwnj: '', zwj: '' };
LATIN1.forEach((n, i) => { NAMED[n] = String.fromCharCode(160 + i); });
NAMED.nbsp = ' ';
function entityOnce(s) {
  return s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,9}));/g, (m, d, h, n) => {
    if (n) return Object.prototype.hasOwnProperty.call(NAMED, n) ? NAMED[n] : m;
    const c = d ? Number(d) : parseInt(h, 16);
    if (!c || c > 0x10FFFF || (c >= 0xD800 && c <= 0xDFFF)) return '';
    return c === 160 ? ' ' : String.fromCodePoint(c);
  });
}
function entities(s) {
  s = entityOnce(String(s == null ? '' : s));
  return /&(?:amp;)?(?:#\d|#[xX][0-9a-fA-F]|[A-Za-z]{2,9};)/.test(s) ? entityOnce(s) : s; /* twice-encoded: &amp;#039; */
}
function decode(s) {
  return entities(String(s || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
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

/* ---------- Uzbek books: Uzbek Wikisource (public domain) and Uzbek texts at the Internet Archive ---------- */
const WS = 'https://wikisource.org/w/api.php';
async function wsApi(params) {
  return JSON.parse(await fetchText(WS + '?format=json&formatversion=2&' + new URLSearchParams(params).toString(), 9000));
}
async function wsSearch(text) {
  const j = await wsApi({ action: 'query', list: 'search', srsearch: text + ' incategory:"O‘zbek"', srnamespace: '0', srlimit: '30' });
  const seen = new Set();
  const out = [];
  for (const x of (j.query || {}).search || []) {
    const root = x.title.split('/')[0];
    if (seen.has(root)) continue;
    seen.add(root);
    out.push({ src: 'ws', id: root, title: root, author: '', cover: '', lang: 'uz', note: 'Uzbek Wikisource' });
  }
  return out;
}
function firstOf(v) { return Array.isArray(v) ? v[0] : v; }
async function iaUzSearch(text) {
  const words = text.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}‘’ʻʼ'`´]/gu, '')).filter((w) => w.length > 1).slice(0, 6)
    .map((w) => w.replace(/[‘’ʻʼ'`´]/g, '?'));
  if (!words.length) return [];
  const all = words.join(' AND ');
  const query = '(title:(' + all + ') OR creator:(' + all + ')) AND language:(uzb OR uz OR Uzbek OR uzbek) AND mediatype:texts AND -access-restricted-item:true';
  const url = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(query) +
    '&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=year&rows=20&output=json&sort%5B%5D=downloads+desc';
  const j = JSON.parse(await fetchText(url, 9000));
  return ((j.response || {}).docs || []).filter((d) => d.identifier && /^[A-Za-z0-9._-]+$/.test(d.identifier) && d.title).map((d) => ({
    src: 'ia', id: d.identifier, title: decode(firstOf(d.title)), author: decode(firstOf(d.creator) || ''), year: d.year || '',
    cover: 'https://archive.org/services/img/' + d.identifier, lang: 'uz', note: 'Internet Archive'
  }));
}
/* a hand-picked shelf: only titles that really exist on Uzbek Wikisource are shown */
const UZ_SHELF = [
  ["O'tkan kunlar", 'Abdulla Qodiriy'], ['Kecha va kunduz', 'Abdulhamid Cho‘lpon'], ['Padarkush', 'Mahmudxo‘ja Behbudiy'],
  ['Baxtsiz kuyov', 'Abdulla Qodiriy'], ['Layli va Majnun (Abdulla Qodiriy)', 'Abdulla Qodiriy'], ['Navoiy uchun', ''],
  ['Mehrobdan chayon', 'Abdulla Qodiriy'], ['Sinchalak', 'Abdulla Qodiriy'], ['Boburnoma', 'Zahiriddin Muhammad Bobur'], ['Qutadg‘u bilig', 'Yusuf Xos Hojib']
];
async function uzPopular() {
  const hit = recall('uzpopular');
  if (hit) return hit;
  const j = await wsApi({ action: 'query', titles: UZ_SHELF.map((x) => x[0]).join('|') });
  const alive = new Set(((j.query || {}).pages || []).filter((p) => !p.missing).map((p) => p.title));
  const list = UZ_SHELF.filter((x) => alive.has(x[0])).map((x) => ({ src: 'ws', id: x[0], title: x[0], author: x[1], cover: '', lang: 'uz', note: 'Uzbek Wikisource' }));
  return remember('uzpopular', list, 6 * 3600 * 1000);
}
async function wsInfo(title) {
  const j = await wsApi({ action: 'parse', page: title, prop: 'text|categories|links', disabletoc: '1', redirects: '1' });
  const p = j.parse;
  if (!p) return null;
  const html = String(p.text || '');
  const seen = new Set();
  const chapters = (p.links || []).filter((l) => l.ns === 0 && l.exists !== false && l.title.startsWith(p.title + '/') && !seen.has(l.title) && seen.add(l.title)).map((l) => l.title);
  const authorLink = (p.links || []).find((l) => /^Author:/.test(l.title));
  const author = decode((/id="ws-author">([\s\S]*?)<\/span>/.exec(html) || [])[1]) || (authorLink ? authorLink.title.replace(/^Author:/, '') : '');
  const year = (/id="header-year-text">(\d{4})/.exec(html) || /id="ws-year">(\d{4})/.exec(html) || [])[1] || '';
  const pd = (p.categories || []).some((c) => /^PD/i.test(c.category || ''));
  return {
    src: 'ws', id: p.title, title: p.title, author, year, cover: '', language: 'O‘zbek', chapters: chapters.length,
    summary: chapters.length ? 'A novel or long work on Uzbek Wikisource, ' + chapters.length + ' chapters. The text belongs to the public domain.' : 'A text from Uzbek Wikisource, a library of public-domain writing.',
    subjects: [], pd, _chapters: chapters,
    source: 'https://wikisource.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_'))
  };
}
function stripBraces(s) {
  let out = '', depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{' && s[i + 1] === '{') { depth++; i++; continue; }
    if (s[i] === '}' && s[i + 1] === '}' && depth) { depth--; i++; continue; }
    if (!depth) out += s[i];
  }
  return out;
}
function wikiToText(wiki) {
  let s = stripBraces(String(wiki).replace(/<!--[\s\S]*?-->/g, '')).replace(/\{\|[\s\S]*?\|\}/g, '');
  s = s.replace(/<ref[^>]*>[\s\S]*?<\/ref>|<ref[^>]*\/>/gi, '')
    .replace(/\[\[(?:File|Image|Category|Kategoriya|Fayl|Rasm)[^\]]*\]\]/gi, '')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:[^\s\]]+\s*([^\]]*)\]/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/'{2,}/g, '').replace(/^={2,}\s*(.+?)\s*={2,}\s*$/gm, '§ $1').replace(/^[*#:;]+\s*/gm, '');
  s = entities(s).replace(/\r/g, '');
  return s.split(/\n{2,}/).map((block) => {
    const lines = block.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!lines.length) return '';
    const avg = lines.join('').length / lines.length;
    return lines.length > 1 && avg > 46 ? lines.join('\n\n') : lines.join('\n');
  }).filter(Boolean).join('\n\n');
}
async function wsBook(title) {
  const hit = recall('ws:' + title);
  if (hit) return hit;
  const info = await wsInfo(title);
  if (!info) throw new Error('missing');
  const titles = info._chapters.length ? info._chapters.slice(0, 400) : [info.title];
  const parts = [];
  for (let i = 0; i < titles.length; i += 40) {
    const batch = titles.slice(i, i + 40);
    const j = await wsApi({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.join('|') });
    const moved = {};
    for (const n of (j.query || {}).normalized || []) moved[n.from] = n.to;
    const byTitle = {};
    for (const pg of (j.query || {}).pages || []) byTitle[pg.title] = pg.revisions && pg.revisions[0] && pg.revisions[0].slots.main.content;
    for (const t of batch) {
      const wiki = byTitle[moved[t] || t] || '';
      const section = (/\|\s*section\s*=\s*([^|\n}]+)/i.exec(wiki) || [])[1];
      const text = wikiToText(wiki);
      if (!text) continue;
      parts.push(info._chapters.length ? '§ ' + (section ? section.trim() : t.split('/').pop()) + '\n\n' + text : text);
    }
  }
  const body = parts.join('\n\n');
  if (body.length < 20) throw new Error('empty');
  return remember('ws:' + title, { title: info.title, author: info.author, body }, 30 * 60 * 1000);
}

/* ---------- Wikipedia articles (English and Uzbek, CC BY-SA) ---------- */
const WP_LANGS = { en: 'English', uz: 'O‘zbek' };
async function wpApi(lang, params) {
  return JSON.parse(await fetchText('https://' + lang + '.wikipedia.org/w/api.php?format=json&formatversion=2&' + new URLSearchParams(params).toString(), 9000));
}
function wpCard(lang, pg) {
  const sum = decode(pg.extract || '').replace(/\s+/g, ' ').trim();
  return { src: 'wp', id: lang + ':' + pg.title, title: pg.title, author: '', year: '', cover: (pg.thumbnail && pg.thumbnail.source) || '', lang,
    note: 'Wikipedia · ' + WP_LANGS[lang], summary: sum };
}
const WP_CARD = { prop: 'extracts|pageimages', exintro: '1', explaintext: '1', exsentences: '2', exlimit: 'max', piprop: 'thumbnail', pithumbsize: '320' };
async function wpSearch(lang, text) {
  const j = await wpApi(lang, Object.assign({ action: 'query', generator: 'search', gsrsearch: text, gsrlimit: '12', gsrnamespace: '0' }, WP_CARD));
  return ((j.query || {}).pages || []).sort((a, b) => (a.index || 0) - (b.index || 0)).map((pg) => wpCard(lang, pg));
}
const WP_SHELF = {
  en: ['Photosynthesis', 'French Revolution', 'Black hole', 'Industrial Revolution', 'Great Depression', 'Climate change', 'Artificial intelligence', 'William Shakespeare', 'Mitochondrion', 'Silk Road'],
  uz: ['Amir Temur', 'Alisher Navoiy', 'Toshkent', 'Oʻzbekiston', 'Fotosintez', 'Quyosh tizimi', 'Abu Rayhon Beruniy', 'Mirzo Ulugʻbek', 'Zahiriddin Muhammad Bobur', 'Buxoro']
};
async function wpPopular(lang) {
  const hit = recall('wppop:' + lang);
  if (hit) return hit;
  const j = await wpApi(lang, Object.assign({ action: 'query', titles: WP_SHELF[lang].join('|'), redirects: '1' }, WP_CARD));
  const byTitle = {};
  for (const pg of (j.query || {}).pages || []) if (!pg.missing) byTitle[pg.title] = pg;
  const moved = {};
  for (const r of (j.query || {}).redirects || []) moved[r.from] = r.to;
  for (const n of (j.query || {}).normalized || []) moved[n.from] = moved[n.to] || n.to;
  const list = WP_SHELF[lang].map((t) => byTitle[moved[t] || t]).filter(Boolean).map((pg) => wpCard(lang, pg));
  return remember('wppop:' + lang, list, 6 * 3600 * 1000);
}
function wpRef(id) {
  const m = /^(en|uz):(.{1,200})$/.exec(String(id));
  return m && !/[\n|<>{}\[\]#]/.test(m[2]) ? { lang: m[1], title: m[2] } : null;
}
async function wpInfo(id) {
  const ref = wpRef(id);
  if (!ref) return null;
  const j = await wpApi(ref.lang, Object.assign({ action: 'query', titles: ref.title, redirects: '1', inprop: 'url' }, WP_CARD, { exsentences: '5' }));
  const pg = ((j.query || {}).pages || [])[0];
  if (!pg || pg.missing) return null;
  const card = wpCard(ref.lang, pg);
  return { src: 'wp', id: ref.lang + ':' + pg.title, title: pg.title, author: 'Wikipedia', year: '', cover: card.cover, language: WP_LANGS[ref.lang],
    summary: card.summary, subjects: [], license: 'CC BY-SA 4.0', source: 'https://' + ref.lang + '.wikipedia.org/wiki/' + encodeURIComponent(pg.title.replace(/ /g, '_')) };
}
const WP_TAIL = /^(references|external links|see also|notes|further reading|bibliography|sources|footnotes|citations|manbalar|havolalar|izohlar|adabiyotlar|qoʻshimcha oʻqish|ham qarang|tashqi havolalar|ilovalar|adabiyot)$/i;
async function wpBook(id) {
  const hit = recall('wp:' + id);
  if (hit) return hit;
  const ref = wpRef(id);
  if (!ref) throw new Error('missing');
  const j = await wpApi(ref.lang, { action: 'query', prop: 'extracts', explaintext: '1', exsectionformat: 'wiki', titles: ref.title, redirects: '1' });
  const pg = ((j.query || {}).pages || [])[0];
  if (!pg || pg.missing || !pg.extract) throw new Error('missing');
  const out = [];
  let skip = false;
  for (const raw of String(pg.extract).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const h = /^(=+)\s*(.+?)\s*=+$/.exec(line);
    if (h) { skip = h[1].length === 2 && WP_TAIL.test(h[2]) ? true : (h[1].length === 2 ? false : skip); if (!skip) out.push('§ ' + h[2]); continue; }
    if (!skip) out.push(line);
  }
  const body = out.join('\n\n');
  if (body.length < 40) throw new Error('empty');
  return remember('wp:' + id, { title: pg.title, author: 'Wikipedia', body }, 30 * 60 * 1000);
}

/* ---------- Nature Scientific Reports via Europe PMC (Open Access, CC BY 4.0) ---------- */
const NR_ID_RE = /^PMC\d{4,12}$/;
const EPMC = 'https://www.ebi.ac.uk/europepmc/webservices/rest';
function nrCard(r, note) {
  const doi = r.doi || '';
  const slug = doi.replace(/^10\.1038\//, '');
  return {
    src: 'nr',
    id: r.pmcid,
    title: decode(r.title || '').replace(/<[^>]+>/g, '').trim(),
    author: String(r.authorString || '').replace(/\.$/, ''),
    year: String(r.pubYear || ''),
    cover: '',
    lang: 'en',
    note: note || 'Scientific Reports · Open Access',
    summary: decode(r.abstractText || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    _slug: slug
  };
}
async function nrQuery(query, sort) {
  const params = new URLSearchParams({ query, format: 'json', pageSize: '12', resultType: 'core' });
  if (sort) params.set('sort', sort);
  const j = JSON.parse(await fetchText(EPMC + '/search?' + params.toString(), 9000));
  return ((j.resultList && j.resultList.result) || []).filter((r) => r.pmcid && NR_ID_RE.test(r.pmcid));
}
async function nrPopular() {
  const hit = recall('nrpop');
  if (hit) return hit;
  const rows = await nrQuery('JOURNAL:"Scientific Reports" AND OPEN_ACCESS:Y', 'CITED desc');
  const list = rows.map((r) => nrCard(r, 'Scientific Reports · Top Cited'));
  return remember('nrpop', list, 6 * 3600 * 1000);
}
async function nrSearch(text) {
  const q = text.replace(/["()]/g, ' ').trim();
  const rows = await nrQuery('JOURNAL:"Scientific Reports" AND OPEN_ACCESS:Y AND (' + q + ')');
  return rows.map((r) => nrCard(r, 'Scientific Reports · Open Access'));
}
async function nrInfo(id) {
  if (!NR_ID_RE.test(id)) return null;
  const rows = await nrQuery('PMCID:' + id);
  const r = rows[0];
  if (!r) return null;
  const c = nrCard(r);
  const natureUrl = c._slug ? 'https://www.nature.com/articles/' + encodeURIComponent(c._slug) : 'https://europepmc.org/article/PMC/' + id.replace(/^PMC/, '');
  return {
    src: 'nr',
    id,
    title: c.title,
    author: c.author || 'Scientific Reports',
    year: c.year,
    cover: '',
    language: 'English',
    summary: c.summary,
    subjects: ['Scientific Reports', 'Open Access'],
    license: 'CC BY 4.0',
    source: natureUrl
  };
}
async function nrBook(id) {
  const hit = recall('nr:' + id);
  if (hit) return hit;
  if (!NR_ID_RE.test(id)) throw new Error('missing');
  const [info, xml] = await Promise.all([
    nrInfo(id).catch(() => null),
    fetchText('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pmc&id=' + id + '&retmode=xml', 9000)
  ]);
  const cleaned = String(xml || '')
    .replace(/<table-wrap[\s\S]*?<\/table-wrap>/gi, '')
    .replace(/<fig[\s\S]*?<\/fig>/gi, '')
    .replace(/<ref-list[\s\S]*?<\/ref-list>/gi, '')
    .replace(/<ack[\s\S]*?<\/ack>/gi, '')
    .replace(/<fn-group[\s\S]*?<\/fn-group>/gi, '');
  const out = [];
  const absM = /<abstract[^>]*>([\s\S]*?)<\/abstract>/i.exec(cleaned);
  if (absM) {
    out.push('§ Abstract');
    const absText = plain(absM[1].replace(/<\/p>/gi, '\n\n')).replace(/\s+/g, ' ').trim();
    if (absText) out.push(absText);
  }
  const bodyM = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(cleaned);
  if (bodyM) {
    const tokRe = /<(title|p)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let m;
    while ((m = tokRe.exec(bodyM[1]))) {
      const txt = decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (!txt) continue;
      if (m[1].toLowerCase() === 'title') out.push('§ ' + txt);
      else out.push(txt);
    }
  }
  const body = out.join('\n\n');
  if (body.length < 60) throw new Error('empty');
  return remember('nr:' + id, { title: (info && info.title) || id, author: (info && info.author) || 'Scientific Reports', body }, 30 * 60 * 1000);
}

/* ---------- Manga (MangaDex): information pages only, with links to read it on MangaDex or at the official publisher ---------- */
function plain(html) {
  return decode(String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
}
const MD = 'https://api.mangadex.org';
function mdText(o) { return o ? (o.en || Object.values(o)[0] || '') : ''; }
/* MangaDex answers browsers with a bot check on image requests, so covers are passed through here (op=cover) */
function mdCover(m, size) {
  const rel = (m.relationships || []).find((x) => x.type === 'cover_art');
  const f = rel && rel.attributes && rel.attributes.fileName;
  return f && /^[\w.-]+$/.test(f) ? '/api/books?op=cover&id=' + m.id + '&f=' + encodeURIComponent(f) + '&s=' + (size || 256) : '';
}
function mdBlurb(o) {
  const t = mdText(o).split(/\n\s*(?:-{3,}|\*{3,}|_{3,})/)[0].replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>]{1,3}/g, '');
  return plain(t);
}
function mdCard(m) {
  const a = m.attributes || {};
  const bits = [a.year ? String(a.year) : '', a.status || '', a.lastChapter ? a.lastChapter + ' ch' : ''].filter(Boolean);
  return { src: 'md', id: m.id, title: mdText(a.title) || 'Untitled', author: '', year: a.year || '', cover: mdCover(m, 256), lang: 'en', note: bits.join(' · '), summary: mdBlurb(a.description).slice(0, 240) };
}
const MD_OK = 'contentRating%5B%5D=safe&contentRating%5B%5D=suggestive&includes%5B%5D=cover_art';
async function mdSearch(text) {
  const j = JSON.parse(await fetchText(MD + '/manga?limit=18&title=' + encodeURIComponent(text) + '&' + MD_OK + '&order%5Brelevance%5D=desc', 9000));
  return (j.data || []).map(mdCard);
}
async function mdPopular() {
  const hit = recall('mdpop');
  if (hit) return hit;
  const j = JSON.parse(await fetchText(MD + '/manga?limit=18&hasAvailableChapters=true&' + MD_OK + '&order%5BfollowedCount%5D=desc', 9000));
  return remember('mdpop', (j.data || []).map(mdCard), 6 * 3600 * 1000);
}
async function mdInfo(id) {
  const j = JSON.parse(await fetchText(MD + '/manga/' + id + '?includes%5B%5D=cover_art&includes%5B%5D=author', 9000));
  const m = j.data;
  if (!m || !m.attributes || !['safe', 'suggestive'].includes(m.attributes.contentRating)) return null;
  const a = m.attributes, c = mdCard(m);
  const author = (m.relationships || []).filter((x) => x.type === 'author' && x.attributes).map((x) => x.attributes.name).slice(0, 3).join(', ');
  const tags = (a.tags || []).map((t) => mdText(t.attributes && t.attributes.name)).filter(Boolean).slice(0, 10);
  const off = a.links || {};
  const links = [off.engtl, off.raw, off.amz].filter((u) => typeof u === 'string' && /^https:\/\//.test(u)).map((u, i) => ({ label: ['Official English', 'Official raw', 'Amazon'][i] || 'Official', url: u }));
  return { src: 'md', id: m.id, title: c.title, author, year: a.year || '', cover: mdCover(m, 512), language: 'English', summary: mdBlurb(a.description), subjects: tags,
    facts: [String(a.status || '').replace(/_/g, ' '), a.lastChapter ? a.lastChapter + ' chapters' : '', a.publicationDemographic || ''].filter(Boolean),
    links, source: 'https://mangadex.org/title/' + m.id, sourceLabel: 'Read on MangaDex', credit: 'Manga data and covers from MangaDex. Chapters are read on MangaDex, where translation groups are credited.' };
}

async function mdChapters(id) {
  const hit = recall('mdch:' + id);
  if (hit) return hit;
  const u = MD + '/manga/' + id + '/feed?limit=100&order%5Bchapter%5D=asc&contentRating%5B%5D=safe&contentRating%5B%5D=suggestive&includeExternalUrl=0';
  const j = JSON.parse(await fetchText(u, 9000));
  const seen = new Set();
  const list = (j.data || []).filter((c) => {
    const a = c.attributes || {};
    return !a.externalUrl && Number(a.pages || 0) > 0;
  }).map((c) => {
    const a = c.attributes || {};
    return {
      id: c.id,
      ch: a.chapter || '',
      vol: a.volume || '',
      title: a.title || '',
      lang: a.translatedLanguage || 'en',
      pages: Number(a.pages || 0)
    };
  }).filter((c) => {
    const k = c.lang + ':' + c.ch;
    if (c.ch && seen.has(k)) return false;
    if (c.ch) seen.add(k);
    return true;
  });
  return remember('mdch:' + id, list, 3600 * 1000);
}
async function mdPages(cid) {
  const hit = recall('mdpg:' + cid);
  if (hit) return hit;
  const j = JSON.parse(await fetchText(MD + '/at-home/server/' + cid, 9000));
  const base = String(j.baseUrl || '');
  const ch = j.chapter || {};
  const hash = String(ch.hash || '');
  const useSaver = Array.isArray(ch.dataSaver) && ch.dataSaver.length > 0;
  const files = useSaver ? ch.dataSaver : (ch.data || []);
  const mode = useSaver ? 'data-saver' : 'data';
  if (!/^https:\/\/[a-z0-9.-]+/i.test(base) || !/^[a-zA-Z0-9_-]{8,80}$/.test(hash)) return [];
  const pages = files.filter((f) => /^[\w.-]+$/.test(f)).map((f) =>
    '/api/books?op=mdimg&b=' + encodeURIComponent(base) + '&m=' + mode + '&h=' + encodeURIComponent(hash) + '&f=' + encodeURIComponent(f)
  );
  return remember('mdpg:' + cid, pages, 900 * 1000);
}
const PC = 'https://www.peppercarrot.com';
async function pcEpisodes() {
  const hit = recall('pc');
  if (hit) return hit;
  const list = JSON.parse(await fetchText(PC + '/0_sources/episodes-v1.json', 9000));
  const eps = list.filter((e) => /^ep\d+_[\w-]+$/.test(e.name)).map((e) => {
    const n = parseInt(e.name.slice(2), 10);
    return { name: e.name, n, title: e.name.replace(/^ep\d+_/, '').replace(/-/g, ' '), pages: e.pages || {}, langs: e.translated_languages || [] };
  }).sort((a, b) => a.n - b.n);
  return remember('pc', eps, 6 * 3600 * 1000);
}
function pcCard(e) {
  return { src: 'pc', id: e.name, title: 'Episode ' + e.n + ': ' + e.title, author: 'David Revoy', year: '', cover: e.pages.cover ? PC + '/0_sources/' + e.name + '/low-res/' + e.pages.cover : '', lang: 'en',
    note: 'Pepper&Carrot · ' + Math.max(1, (e.pages.credits ? Object.keys(e.pages).length - 3 : Object.keys(e.pages).length)) + ' pages', summary: '' };
}
async function pcSearch(text) {
  const words = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const eps = await pcEpisodes();
  return eps.filter((e) => { const hay = ('episode ' + e.n + ' ' + e.title + ' pepper carrot david revoy').toLowerCase(); return words.every((w) => hay.includes(w)); }).map(pcCard);
}
async function pcInfo(id) {
  const e = (await pcEpisodes()).find((x) => x.name === id);
  if (!e) return null;
  const nums = Object.keys(e.pages).filter((k) => /^\d+$/.test(k)).sort((a, b) => a - b).map((k) => e.pages[k]);
  const files = [e.pages.title].concat(nums, [e.pages.credits]).filter(Boolean);
  return { src: 'pc', id: e.name, title: 'Episode ' + e.n + ': ' + e.title, author: 'David Revoy', year: '', cover: pcCard(e).cover, language: 'English and ' + (e.langs.length - 1) + ' more',
    summary: 'A free webcomic about Pepper, a young witch, and her cat Carrot. Read it here page by page, in the language you choose.', subjects: ['Fantasy', 'Webcomic', 'Free to share'],
    facts: ['Comic', nums.length + ' pages', 'CC BY 4.0'], comic: { base: PC + '/0_sources/' + e.name + '/low-res/', files, langs: e.langs },
    source: PC + '/en/webcomic/' + e.name + '.html', sourceLabel: 'Open on peppercarrot.com', credit: 'Pepper&Carrot by David Revoy, free to read and share under the CC BY 4.0 licence. peppercarrot.com' };
}

/* ---------- search across all shelves ---------- */
async function enSearch(text) {
  const [pg, ia] = await Promise.all([pgSearch(text).catch(() => []), olSearch(text).catch(() => [])]);
  const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const related = (b) => { const hay = (b.title + ' ' + b.author).toLowerCase(); return words.every((w) => hay.includes(w)); };
  const once = new Set();
  const firsts = pg.filter((b) => { const k = norm(b.title) + '|' + norm(b.author); if (once.has(k)) return false; once.add(k); return true; });
  const have = firsts.map((b) => norm(b.title));
  const extra = ia.filter(related).filter((b) => { const t = norm(b.title); return t && !have.some((h) => h === t || h.startsWith(t) || t.startsWith(h)); });
  return { pg: firsts, ia: extra };
}
async function uzSearch(text) {
  const [ws, ia] = await Promise.all([wsSearch(text).catch(() => []), iaUzSearch(text).catch(() => [])]);
  return { ws, ia };
}

function send(res, code, body, cache) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache || 'no-store');
  res.status(code).send(JSON.stringify(body));
}
function slice(book, offset) {
  const body = book.body;
  let end = Math.min(body.length, offset + 60000);
  if (end < body.length) { const cut = body.indexOf('\n\n', end); end = cut === -1 || cut - end > 4000 ? end : cut; }
  return { title: decode(book.title), author: decode(book.author), total: body.length, offset, text: entities(body.slice(offset, end)), next: end < body.length ? end : null };
}

/* ---------- LibriVox: public-domain audiobooks ---------- */
const LV = 'https://librivox.org/api/feed/audiobooks/';
function lvAuthors(b) {
  if (!Array.isArray(b && b.authors)) return '';
  return b.authors.map((a) => [a.first_name, a.last_name].filter(Boolean).join(' ').trim()).filter(Boolean).map(decode).join(', ');
}
function lvCard(b) {
  return {
    src: 'lv',
    id: String(b.id),
    title: decode(b.title || ''),
    author: lvAuthors(b),
    cover: b.coverart_jpg || b.coverart_thumbnail || '',
    language: b.language || 'English',
    year: b.copyright_year || '',
    totaltime: b.totaltime || ''
  };
}
async function lvPopular() {
  const hit = recall('lv:popular');
  if (hit) return hit;
  const j = JSON.parse(await fetchText(LV + '?format=json&extended=1&limit=24', 9000));
  const list = (Array.isArray(j && j.books) ? j.books : []).map(lvCard).filter((x) => x.id && x.title);
  return remember('lv:popular', list, 6 * 3600 * 1000);
}
async function lvSearch(text) {
  const q = String(text || '').trim();
  const key = 'lv:search:' + q.toLowerCase();
  const hit = recall(key);
  if (hit) return hit;
  const j = JSON.parse(await fetchText(LV + '?format=json&extended=1&limit=24&title=' + encodeURIComponent('^' + q), 9000));
  const list = (Array.isArray(j && j.books) ? j.books : []).map(lvCard).filter((x) => x.id && x.title);
  return remember(key, list, 3600 * 1000);
}
async function lvInfo(id) {
  const key = 'lv:info:' + id;
  const hit = recall(key);
  if (hit) return hit;
  const j = JSON.parse(await fetchText(LV + '?format=json&extended=1&id=' + encodeURIComponent(id), 9000));
  const b = Array.isArray(j && j.books) ? j.books[0] : null;
  if (!b || !b.id) return null;
  const readerSet = new Set();
  const chapters = (Array.isArray(b.sections) ? b.sections : []).map((s, idx) => {
    const readers = (Array.isArray(s.readers) ? s.readers : []).map((r) => decode(r && r.display_name)).filter(Boolean);
    readers.forEach((name) => readerSet.add(name));
    return {
      n: Number(s.section_number) || (idx + 1),
      title: decode(s.title || ('Section ' + (idx + 1))),
      url: String(s.listen_url || '').replace(/^http:\/\//i, 'https://'),
      playtime: String(s.playtime || ''),
      readers
    };
  }).filter((c) => /^https?:\/\//i.test(c.url));
  const readers = [...readerSet];
  const info = {
    src: 'lv',
    id: String(b.id),
    title: decode(b.title || ''),
    author: lvAuthors(b),
    summary: decode(b.description || ''),
    language: b.language || 'English',
    year: b.copyright_year || '',
    totaltime: b.totaltime || '',
    cover: b.coverart_jpg || b.coverart_thumbnail || '',
    source: b.url_librivox || '',
    readers,
    credit: 'Public-domain recording by LibriVox' + (readers.length ? ' · Read by ' + readers.join(', ') : ''),
    chapters
  };
  return remember(key, info, 6 * 3600 * 1000);
}

/* ---------- Dictionary API: word pronunciation MP3 ---------- */
async function pronAudio(rawWord) {
  const w = String(rawWord || '').trim().toLowerCase();
  if (!/^[a-z-]{1,50}$/.test(w)) return { audio: '' };
  const key = 'pron:' + w;
  const hit = recall(key);
  if (hit !== undefined) return hit;
  try {
    const j = JSON.parse(await fetchText('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w), 6000));
    let audio = '';
    if (Array.isArray(j)) {
      for (const entry of j) {
        const phonetics = Array.isArray(entry && entry.phonetics) ? entry.phonetics : [];
        for (const p of phonetics) {
          const u = String((p && p.audio) || '').trim();
          if (u) {
            audio = u.startsWith('//') ? 'https:' + u : u.replace(/^http:\/\//i, 'https://');
            break;
          }
        }
        if (audio) break;
      }
    }
    return remember(key, { audio }, 24 * 3600 * 1000);
  } catch (e) {
    return remember(key, { audio: '' }, 3600 * 1000);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Use GET.' });
  const q = req.query || {};
  const op = String(q.op || '');
  const lang = q.lang === 'uz' || q.lang === 'en' ? q.lang : 'all';
  const CACHE = 'public, s-maxage=3600, stale-while-revalidate=86400';
  try {
    if (op === 'pron') {
      return send(res, 200, await pronAudio(q.word), CACHE);
    }
    if (op === 'search') {
      const text = String(q.q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (text.length < 2) return send(res, 200, { results: [] });
      if (q.kind === 'audio') return send(res, 200, { results: await lvSearch(text) }, CACHE);
      if (q.kind === 'manga') return send(res, 200, { results: await mdSearch(text) }, CACHE);
      if (q.kind === 'comics') return send(res, 200, { results: await pcSearch(text) }, CACHE);
      if (q.kind === 'articles') {
        const [e, nr, u] = await Promise.all([
          lang === 'uz' ? [] : wpSearch('en', text).catch(() => []),
          lang === 'uz' ? [] : nrSearch(text).catch(() => []),
          lang === 'en' ? [] : wpSearch('uz', text).catch(() => [])
        ]);
        const en = nr.slice(0, 6).concat(e.slice(0, 6));
        const results = lang === 'all' ? en.slice(0, 8).concat(u.slice(0, 8)) : en.concat(u);
        return send(res, 200, { results }, CACHE);
      }
      const [en, uz] = await Promise.all([lang === 'uz' ? null : enSearch(text), lang === 'en' ? null : uzSearch(text)]);
      let results = [];
      if (en && uz) results = en.pg.slice(0, 10).concat(uz.ws.slice(0, 6), uz.ia.slice(0, 6), en.ia.slice(0, 4));
      else if (en) results = en.pg.slice(0, 18).concat(en.ia.slice(0, 10));
      else results = uz.ws.slice(0, 14).concat(uz.ia.slice(0, 14));
      return send(res, 200, { results }, CACHE);
    }
    if (op === 'cover') {
      const id = String(q.id || ''), f = String(q.f || ''), size = q.s === '512' ? '512' : '256';
      if (!/^[0-9a-f-]{36}$/.test(id) || !/^[\w.-]{3,120}$/.test(f)) return send(res, 400, { error: 'Unknown cover.' });
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      try {
        const r = await fetch('https://uploads.mangadex.org/covers/' + id + '/' + f + '.' + size + '.jpg', { headers: { 'User-Agent': UA }, signal: ctrl.signal });
        const type = r.headers.get('content-type') || '';
        if (!r.ok || !/^image\//.test(type)) return send(res, 404, { error: 'No cover.' });
        const buf = Buffer.from(await r.arrayBuffer());
        res.setHeader('Content-Type', type);
        res.setHeader('Cache-Control', 'public, s-maxage=604800, max-age=86400, stale-while-revalidate=86400');
        return res.status(200).send(buf);
      } finally { clearTimeout(timer); }
    }
    if (op === 'mdchapters') {
      const id = String(q.id || '');
      if (!/^[0-9a-f-]{36}$/.test(id)) return send(res, 400, { error: 'Unknown manga.' });
      return send(res, 200, { chapters: await mdChapters(id) }, CACHE);
    }
    if (op === 'mdpages') {
      const cid = String(q.cid || '');
      if (!/^[0-9a-f-]{36}$/.test(cid)) return send(res, 400, { error: 'Unknown chapter.' });
      return send(res, 200, { pages: await mdPages(cid) });
    }
    if (op === 'mdimg') {
      const b = String(q.b || ''), m = q.m === 'data' ? 'data' : 'data-saver', h = String(q.h || ''), f = String(q.f || '');
      if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(b) || !/^[a-zA-Z0-9_-]{8,80}$/.test(h) || !/^[\w.-]{3,120}$/.test(f)) {
        return send(res, 400, { error: 'Bad page request.' });
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      try {
        const r = await fetch(b + '/' + m + '/' + h + '/' + f, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
        const type = r.headers.get('content-type') || '';
        if (!r.ok || !/^image\//.test(type)) return send(res, 404, { error: 'No page.' });
        const buf = Buffer.from(await r.arrayBuffer());
        res.setHeader('Content-Type', type);
        res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=3600');
        return res.status(200).send(buf);
      } finally { clearTimeout(timer); }
    }
    if (op === 'popular' && q.kind === 'audio') return send(res, 200, { results: await lvPopular() }, CACHE);
    if (op === 'popular' && q.kind === 'comics') return send(res, 200, { results: (await pcEpisodes()).map(pcCard) }, CACHE);
    if (op === 'popular' && q.kind === 'manga') return send(res, 200, { results: await mdPopular() }, CACHE);
    if (op === 'popular' && q.kind === 'articles') {
      const [e, nr, u] = await Promise.all([
        lang === 'uz' ? [] : wpPopular('en').catch(() => []),
        lang === 'uz' ? [] : nrPopular().catch(() => []),
        lang === 'en' ? [] : wpPopular('uz').catch(() => [])
      ]);
      const en = nr.slice(0, 6).concat(e.slice(0, 6));
      return send(res, 200, { results: lang === 'all' ? en.slice(0, 8).concat(u.slice(0, 8)) : en.concat(u) }, CACHE);
    }
    if (op === 'popular') return send(res, 200, { results: lang === 'uz' ? await uzPopular() : await pgPopular() }, CACHE);
    if (op === 'info') {
      const id = String(q.id || '');
      const src = String(q.src || '');
      if (src === 'pg' && /^\d{1,7}$/.test(id)) { const b = await pgInfo(id); return b ? send(res, 200, b, CACHE) : send(res, 404, { error: 'Book not found.' }); }
      if (src === 'ia' && /^[A-Za-z0-9._-]{2,120}$/.test(id)) { const b = await iaInfo(id); return b ? send(res, 200, b, CACHE) : send(res, 404, { error: 'Book not found.' }); }
      if (src === 'ws' && /^[^\n|<>{}\[\]#]{1,150}$/.test(id)) {
        const b = await wsInfo(id);
        if (!b) return send(res, 404, { error: 'Book not found.' });
        delete b._chapters;
        return send(res, 200, b, CACHE);
      }
      if (src === 'pc' && /^ep\d+_[\w-]+$/.test(id)) { const b = await pcInfo(id); return b ? send(res, 200, b, CACHE) : send(res, 404, { error: 'Not found.' }); }
      if (src === 'md' && /^[0-9a-f-]{36}$/.test(id)) { const b = await mdInfo(id); return b ? send(res, 200, b, CACHE) : send(res, 404, { error: 'Not found.' }); }
      if (src === 'wp') { const b = await wpInfo(id); return b ? send(res, 200, b, CACHE) : send(res, 404, { error: 'Article not found.' }); }
      if (src === 'nr') { const b = await nrInfo(id); return b ? send(res, 200, b, CACHE) : send(res, 404, { error: 'Article not found.' }); }
      if (src === 'lv' && /^\d{1,8}$/.test(id)) { const b = await lvInfo(id); return b ? send(res, 200, b, CACHE) : send(res, 404, { error: 'Audiobook not found.' }); }
      return send(res, 400, { error: 'Unknown book.' });
    }
    if (op === 'text') {
      const id = String(q.id || '');
      const offset = Math.max(0, Math.min(20000000, parseInt(q.offset, 10) || 0));
      if (String(q.src || 'pg') === 'wp') {
        if (!wpRef(id)) return send(res, 400, { error: 'Unknown article.' });
        return send(res, 200, slice(await wpBook(id), offset), CACHE);
      }
      if (String(q.src || 'pg') === 'nr') {
        if (!NR_ID_RE.test(id)) return send(res, 400, { error: 'Unknown article.' });
        return send(res, 200, slice(await nrBook(id), offset), CACHE);
      }
      if (String(q.src || 'pg') === 'ws') {
        if (!/^[^\n|<>{}\[\]#]{1,150}$/.test(id)) return send(res, 400, { error: 'Unknown book.' });
        return send(res, 200, slice(await wsBook(id), offset), CACHE);
      }
      if (!/^\d{1,7}$/.test(id)) return send(res, 400, { error: 'Unknown book.' });
      return send(res, 200, slice(await pgText(id), offset), CACHE);
    }
    return send(res, 400, { error: 'Unknown request.' });
  } catch (e) {
    return send(res, 502, { error: 'The library did not answer. Try again in a moment.' });
  }
}
