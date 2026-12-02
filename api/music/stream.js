const PIPED = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de'];
const INVIDIOUS = ['https://inv.nadeko.net', 'https://yt.artemislena.eu'];

async function fetchTimeout(url, ms = 3500) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: ctrl.signal });
  } finally {
    clearTimeout(tid);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  const id = String(req.query.id || '').replace(/^yt_/, '').trim();
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return res.status(400).json({ error: 'Invalid id' });

  for (const base of PIPED) {
    try {
      const r = await fetchTimeout(`${base}/streams/${encodeURIComponent(id)}`);
      if (!r.ok) continue;
      const j = await r.json();
      const streams = (j.audioStreams || []).filter((s) => s.url && /audio\/(mp4|webm)/i.test(s.mimeType || ''));
      streams.sort((a, b) => (/mp4/i.test(b.mimeType) - /mp4/i.test(a.mimeType)) || (Number(b.bitrate || 0) - Number(a.bitrate || 0)));
      if (streams[0]) return res.status(200).json({ streamUrl: streams[0].url, mimeType: streams[0].mimeType, sourceServer: base });
    } catch (e) { /* try next */ }
  }

  for (const base of INVIDIOUS) {
    try {
      const r = await fetchTimeout(`${base}/api/v1/videos/${encodeURIComponent(id)}`);
      if (!r.ok) continue;
      const j = await r.json();
      const streams = (j.adaptiveFormats || []).filter((s) => s.url && /^audio\/(mp4|webm)/i.test(s.type || ''));
      streams.sort((a, b) => (/mp4/i.test(b.type) - /mp4/i.test(a.type)) || (Number(b.bitrate || 0) - Number(a.bitrate || 0)));
      if (streams[0]) return res.status(200).json({ streamUrl: streams[0].url, mimeType: streams[0].type, sourceServer: base });
    } catch (e) { /* try next */ }
  }

  return res.status(200).json({ streamUrl: null, fallback: 'yt', id });
}
