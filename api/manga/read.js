import { getChapterPages, sendJson } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Use GET.' });
  const q = req.query || {};
  const cid = String(q.cid || '').trim();
  const provider = String(q.provider || 'md').trim();
  if (!cid) return sendJson(res, 400, { error: 'Missing cid.' });
  if (!['md', 'wc', 'ck'].includes(provider)) return sendJson(res, 400, { error: 'Invalid provider.' });

  try {
    const pages = await getChapterPages({ cid, provider });
    return sendJson(res, 200, { provider, pages }, 1800);
  } catch (e) {
    return sendJson(res, 502, { error: 'Could not load chapter pages.' });
  }
}
