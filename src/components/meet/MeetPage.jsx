import { useEffect, useState } from 'react';
import PreJoinLobby from './PreJoinLobby';
import MeetingRoom from './MeetingRoom';

function genRoomId() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const seg = (n) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `ufq-${seg(3)}-${seg(3)}`;
}

function extractRoomFromPath(pathname, search) {
  const m = /^\/meet\/([a-zA-Z0-9_-]+)/.exec(pathname || '');
  if (m) return m[1].toLowerCase();
  const q = new URLSearchParams(search || '').get('room');
  return q ? q.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '') : '';
}

function parseRoomInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    if (s.startsWith('http') || s.startsWith('/')) {
      const u = new URL(s.startsWith('http') ? s : `${window.location.origin}${s}`);
      const m = /^\/meet\/([a-zA-Z0-9_-]+)/.exec(u.pathname);
      if (m) return m[1].toLowerCase();
      const q = u.searchParams.get('room');
      if (q) return q.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    }
  } catch { /* ignore */ }
  return s.toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 64);
}

export default function MeetPage() {
  const [roomId, setRoomId] = useState(() => extractRoomFromPath(window.location.pathname, window.location.search));
  const [joinCode, setJoinCode] = useState('');
  const [joinErr, setJoinErr] = useState('');
  const [initialName, setInitialName] = useState('Student');

  const [joining, setJoining] = useState(false);
  const [tokenErr, setTokenErr] = useState('');
  const [session, setSession] = useState(null); /* { token, url, audio, video } */

  useEffect(() => {
    const U = window.Ufq;
    if (U && U.user) {
      const u = U.user();
      const meta = (u && u.user_metadata) || {};
      const fallback = meta.full_name || meta.name || (u && u.email ? u.email.split('@')[0] : 'Student');
      setInitialName(fallback);
    }
    if (U && U.friends && U.friends.onUpdate) {
      return U.friends.onUpdate((d) => {
        if (d && d.nick) setInitialName(d.nick);
      });
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      setSession(null);
      setTokenErr('');
      setRoomId(extractRoomFromPath(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function navigateToRoom(id) {
    setSession(null);
    setTokenErr('');
    setRoomId(id);
    const nextUrl = id ? `/meet/${encodeURIComponent(id)}` : '/meet';
    try {
      window.history.pushState({}, '', nextUrl);
    } catch { /* ignore */ }
  }

  function handleCreate() {
    navigateToRoom(genRoomId());
  }

  function handleJoinSubmit(e) {
    e.preventDefault();
    const id = parseRoomInput(joinCode);
    if (!id || id.length < 3) {
      setJoinErr('To‘g‘ri xona kodini yoki havolasini kiriting (kamida 3 ta belgi).');
      return;
    }
    setJoinErr('');
    navigateToRoom(id);
  }

  async function handleJoinRoom({ username, audio, video }) {
    setJoining(true);
    setTokenErr('');
    try {
      const res = await fetch('/api/livekit/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room: roomId, username }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.url) {
        throw new Error(data.error || 'LiveKit token olishda xatolik yuz berdi.');
      }
      setSession({ token: data.token, url: data.url, audio, video });
    } catch (err) {
      setTokenErr(err?.message || 'Ulanib bo‘lmadi.');
    } finally {
      setJoining(false);
    }
  }

  if (session && roomId) {
    return (
      <MeetingRoom
        roomId={roomId}
        token={session.token}
        serverUrl={session.url}
        initialAudio={session.audio}
        initialVideo={session.video}
        onLeave={() => navigateToRoom('')}
      />
    );
  }

  if (roomId) {
    return (
      <PreJoinLobby
        roomId={roomId}
        initialName={initialName}
        joining={joining}
        error={tokenErr}
        onJoin={handleJoinRoom}
        onBack={() => navigateToRoom('')}
      />
    );
  }

  return (
    <div className="ufq-meet">
      <section className="um-hero">
        <div className="um-card dark">
          <span className="cap" style={{ color: '#669BBC' }}>LiveKit HD · UFQ Meet</span>
          <h2>Yangi xona ochish</h2>
          <p>
            Bir bosishda shaxsiy video va ovozli uchrashuv xonasi yarating, havolani do‘stlaringizga ulashing va jonli muloqot qiling.
          </p>
          <div className="um-row">
            <button type="button" className="um-btn red" onClick={handleCreate}>
              Yangi xona ochish
            </button>
          </div>
        </div>

        <form className="um-card" onSubmit={handleJoinSubmit}>
          <span className="cap" style={{ color: '#669BBC' }}>Kod yoki havola</span>
          <h2>Xonaga qo‘shilish</h2>
          <p>
            Do‘stingiz yuborgan xona kodini (masalan, <code>ufq-a7k-92m</code>) yoki to‘liq havolani kiriting.
          </p>
          <div className="um-row">
            <input
              className="um-inp"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="ufq-a7k-92m yoki https://.../meet/..."
              aria-label="Xona kodi yoki havola"
            />
            <button type="submit" className="um-btn navy">
              Qo‘shilish
            </button>
          </div>
          {joinErr && <p style={{ color: '#C1121F', fontWeight: 600 }}>{joinErr}</p>}
        </form>
      </section>
    </div>
  );
}
