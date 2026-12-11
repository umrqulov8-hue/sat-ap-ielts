import { MANGA } from '@consumet/extensions';
import { fetchJson, normTitle, proxyImgUrl, recall, remember, sendJson } from './_lib.js';

const MD = 'https://api.mangadex.org';
const MD_OK = 'contentRating%5B%5D=safe&contentRating%5B%5D=suggestive&includes%5B%5D=cover_art';

function mdCover(m) {
  const rel = (m.relationships || []).find((x) => x.type === 'cover_art');
  const f = rel && rel.attributes && rel.attributes.fileName;
  return f && /^[\w.-]+$/.test(f) ? `/api/books?op=cover&id=${m.id}&f=${encodeURIComponent(f)}&s=256` : '';
}

function mdText(o) { return o ? (o.en || Object.values(o)[0] || '') : ''; }

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Use GET.' });
  const q = String((req.query && req.query.q) || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (q.length < 2) return sendJson(res, 200, { results: [] }, 300);

  const ckey = 'msearch:' + normTitle(q);
  const hit = recall(ckey);
  if (hit) return sendJson(res, 200, { results: hit }, 3600);

  try {
    const wc = new MANGA.WeebCentral();
    const [mdRes, wcRes] = await Promise.all([
      fetchJson(`${MD}/manga?limit=15&title=${encodeURIComponent(q)}&${MD_OK}&order%5Brelevance%5D=desc`, 8000)
        .then((j) => (j.data || []).map((m) => {
          const a = m.attributes || {};
          return {
            src: 'md',
            id: m.id,
            title: mdText(a.title) || 'Untitled',
            cover: mdCover(m),
            lang: 'en',
            note: [a.year || '', a.status || ''].filter(Boolean).join(' · ')
          };
        })).catch(() => []),
      Promise.race([wc.search(q), new Promise((_, rej) => setTimeout(() => rej(new Error('wc timeout')), 7000))])
        .then((r) => ((r && r.results) || []).slice(0, 10).map((m) => ({
          src: 'wc',
          id: m.id,
          title: m.title || 'Untitled',
          cover: m.image ? proxyImgUrl(m.image, 'https://weebcentral.com') : '',
          lang: 'en',
          note: 'WeebCentral · EN'
        }))).catch(() => [])
    ]);

    const seen = new Set();
    const merged = [];
    for (const item of mdRes.concat(wcRes)) {
      const k = normTitle(item.title);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      merged.push(item);
    }
    return sendJson(res, 200, { results: remember(ckey, merged, 3600 * 1000) }, 3600);
  } catch (e) {
    return sendJson(res, 502, { error: 'Manga search failed.' });
  }
}
