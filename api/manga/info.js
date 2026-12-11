import { MANGA } from '@consumet/extensions';
import { fetchJson, proxyImgUrl, recall, remember, sendJson } from './_lib.js';

const MD = 'https://api.mangadex.org';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Use GET.' });
  const q = req.query || {};
  const id = String(q.id || '').trim();
  const src = String(q.src || 'md').trim();
  if (!id) return sendJson(res, 400, { error: 'Missing id.' });

  const ckey = `minfo:${src}:${id}`;
  const hit = recall(ckey);
  if (hit) return sendJson(res, 200, hit, 3600);

  try {
    if (src === 'wc') {
      const wc = new MANGA.WeebCentral();
      const info = await Promise.race([wc.fetchMangaInfo(id), new Promise((_, rej) => setTimeout(() => rej(new Error('wc info timeout')), 9000))]);
      const out = {
        src: 'wc',
        id,
        title: info.title || 'Untitled',
        author: Array.isArray(info.authors) ? info.authors.join(', ') : '',
        cover: info.image ? proxyImgUrl(info.image, 'https://weebcentral.com') : '',
        language: 'English',
        summary: info.description || '',
        subjects: info.genres || [],
        facts: [info.status || '', (info.chapters || []).length + ' chapters'].filter(Boolean)
      };
      return sendJson(res, 200, remember(ckey, out, 3600 * 1000), 3600);
    }

    if (src === 'md' && /^[0-9a-f-]{36}$/.test(id)) {
      const j = await fetchJson(`${MD}/manga/${encodeURIComponent(id)}?includes%5B%5D=cover_art&includes%5B%5D=author`, 9000);
      const m = j.data;
      if (!m || !m.attributes) return sendJson(res, 404, { error: 'Not found.' });
      const a = m.attributes;
      const rel = (m.relationships || []).find((x) => x.type === 'cover_art');
      const f = rel && rel.attributes && rel.attributes.fileName;
      const out = {
        src: 'md',
        id: m.id,
        title: (a.title && (a.title.en || Object.values(a.title)[0])) || 'Untitled',
        author: (m.relationships || []).filter((x) => x.type === 'author' && x.attributes).map((x) => x.attributes.name).slice(0, 3).join(', '),
        cover: f ? `/api/books?op=cover&id=${m.id}&f=${encodeURIComponent(f)}&s=512` : '',
        language: 'English',
        summary: (a.description && (a.description.en || Object.values(a.description)[0])) || '',
        subjects: (a.tags || []).map((t) => t.attributes && t.attributes.name && t.attributes.name.en).filter(Boolean).slice(0, 10),
        facts: [String(a.status || '').replace(/_/g, ' '), a.year ? String(a.year) : ''].filter(Boolean),
        source: `https://mangadex.org/title/${m.id}`
      };
      return sendJson(res, 200, remember(ckey, out, 3600 * 1000), 3600);
    }

    return sendJson(res, 400, { error: 'Unknown manga source.' });
  } catch (e) {
    return sendJson(res, 502, { error: 'Could not load manga info.' });
  }
}
