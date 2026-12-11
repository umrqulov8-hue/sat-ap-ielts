const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).send('Use GET.');
  const q = req.query || {};
  const rawUrl = String(q.url || '').trim();
  const ref = String(q.ref || '').trim();

  if (!/^https:\/\/[^\s]+$/i.test(rawUrl)) {
    return res.status(400).send('Invalid image URL.');
  }
  let parsed;
  try { parsed = new URL(rawUrl); } catch { return res.status(400).send('Bad URL.'); }
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0)/i.test(parsed.hostname)) {
    return res.status(403).send('Blocked host.');
  }

  const headers = { 'User-Agent': UA, Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' };
  if (/^https?:\/\//i.test(ref)) headers.Referer = ref;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 14000);
  try {
    const r = await fetch(rawUrl, { headers, signal: ctrl.signal, redirect: 'follow' });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || (!/^image\//i.test(type) && !/^application\/octet-stream/i.test(type))) {
      return res.status(r.status || 502).send('Upstream image unavailable.');
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', /^image\//i.test(type) ? type : 'image/jpeg');
    res.setHeader('Cache-Control', 'public, s-maxage=604800, max-age=86400, stale-while-revalidate=86400');
    return res.status(200).send(buf);
  } catch (e) {
    return res.status(502).send('Image proxy failed.');
  } finally {
    clearTimeout(timer);
  }
}
