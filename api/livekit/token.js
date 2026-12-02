import { AccessToken } from 'livekit-server-sdk';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body && typeof body === 'object' ? body : {};

  const rawRoom = req.method === 'POST' ? (body.room ?? req.query?.room) : req.query?.room;
  const rawUsername = req.method === 'POST' ? (body.username ?? req.query?.username) : req.query?.username;

  const room = String(rawRoom || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 64);
  const username = String(rawUsername || '').trim().slice(0, 64);

  if (!room || room.length < 3) {
    return res.status(400).json({ error: 'Valid room ID is required (minimum 3 characters).' });
  }
  if (!username) {
    return res.status(400).json({ error: 'Display name (username) is required.' });
  }

  const apiKey = (process.env.LIVEKIT_API_KEY || '').trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET || '').trim();
  const livekitUrl = (
    process.env.NEXT_PUBLIC_LIVEKIT_URL ||
    process.env.VITE_LIVEKIT_URL ||
    process.env.LIVEKIT_URL ||
    ''
  ).trim();

  const missing = [];
  if (!apiKey) missing.push('LIVEKIT_API_KEY');
  if (!apiSecret) missing.push('LIVEKIT_API_SECRET');
  if (!livekitUrl) missing.push('NEXT_PUBLIC_LIVEKIT_URL');

  if (missing.length > 0) {
    return res.status(500).json({
      error: `LiveKit sozlanmagan. Quyidagi environment o‘zgaruvchilarni kiriting: ${missing.join(', ')}`,
      missing,
    });
  }

  try {
    const identity = `${username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'user'}-${Math.random().toString(36).slice(2, 7)}`;
    const at = new AccessToken(apiKey, apiSecret, {
      identity,
      name: username,
      ttl: '4h',
    });

    at.addGrant({
      roomJoin: true,
      room,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();
    return res.status(200).json({ token, url: livekitUrl });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to generate LiveKit token.' });
  }
}
