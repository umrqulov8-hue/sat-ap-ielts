import { getUnifiedChapters, sendJson } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Use GET.' });
  const q = req.query || {};
  const id = String(q.id || '').trim();
  const src = String(q.src || 'md').trim();
  const title = String(q.title || '').trim();
  if (!id) return sendJson(res, 400, { error: 'Missing id.' });

  try {
    const data = await getUnifiedChapters({ id, src, title });
    return sendJson(res, 200, data, 3600);
  } catch (e) {
    return sendJson(res, 502, { error: 'Could not load English chapters.' });
  }
}
