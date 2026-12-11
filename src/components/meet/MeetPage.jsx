import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DisconnectReason } from 'livekit-client';
import PreJoinLobby from './PreJoinLobby';
import MeetingRoom from './MeetingRoom';

const SESSION_KEY = 'ufq_meet_session';

function readStoredSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStoredSession(data) {
  try {
    if (!data) sessionStorage.removeItem(SESSION_KEY);
    else sessionStorage.setItem(SESSION_KEY, JSON.stringify(data));
  } catch { /* ignore */ }
}

/* the live call hangs directly under <body>, so it survives when the page under a frame is cleared */
function liveHost() {
  let el = document.getElementById('ufq-meet-live');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ufq-meet-live';
    document.body.appendChild(el);
  }
  return el;
}

/* inside the frame that covers a running page, the window above owns the call */
export function callOwner() {
  try {
    return window.parent !== window && window.parent.__ufqHosted ? window.parent : null;
  } catch {
    return null;
  }
}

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

export default function MeetPage({ miniOnly = false }) {
  const [roomId, setRoomId] = useState(() => extractRoomFromPath(window.location.pathname, window.location.search));
  const [roomTitle, setRoomTitle] = useState('');
  const [roomVis, setRoomVis] = useState(() => new URLSearchParams(window.location.search).get('v') === 'private' ? 'private' : 'public');
  const [studyRoom, setStudyRoom] = useState(() => new URLSearchParams(window.location.search).get('study') === '1');
  const [publicRooms, setPublicRooms] = useState([]);
  const [joinCode, setJoinCode] = useState('');
  const [joinErr, setJoinErr] = useState('');
  const [initialName, setInitialName] = useState('Student');

  const [joining, setJoining] = useState(false);
  const [tokenErr, setTokenErr] = useState('');
  const [owner] = useState(callOwner);
  const [ownerBusy, setOwnerBusy] = useState(() => !!owner?.__ufqCall?.active());
  const [session, setSession] = useState(() => (owner ? null : readStoredSession()));
  const [minimized, setMinimized] = useState(() => (miniOnly && !window.__ufqHosted ? true : !!readStoredSession()?.minimized));
  /* "hosted": other pages are now shown in a frame over this one, which keeps the call and screen share alive */
  const [hosted, setHosted] = useState(() => !!window.__ufqHosted);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  /* every move between site pages is a full page load: the call drops for a moment and joins again */
  const [epoch, setEpoch] = useState(0);
  const unloading = useRef(false);
  const retries = useRef(0);
  const retryTimer = useRef(0);

  useEffect(() => {
    const onUnload = () => { unloading.current = true; };
    const onShow = (e) => {
      unloading.current = false;
      if (!e.persisted) return;
      /* back from the browser's page cache: the old connection is dead, and the call may have ended elsewhere */
      const stored = readStoredSession();
      setSession(stored);
      setEpoch((n) => n + 1);
    };
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('pageshow', onShow);
    return () => {
      clearTimeout(retryTimer.current);
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);

  useEffect(() => {
    if (owner) {
      const id = setInterval(() => setOwnerBusy(!!owner.__ufqCall?.active()), 500);
      return () => clearInterval(id);
    }
    const onHosted = () => {
      setHosted(true);
      setMinimized(true);
    };
    window.addEventListener('ufq-hosted', onHosted);
    window.__ufqCall = {
      active: () => !!sessionRef.current,
      expand: () => setMinimized(false),
      /* a meeting joined from the framed page */
      adopt: () => {
        retries.current = 0;
        setSession(readStoredSession());
        setMinimized(false);
        setEpoch((n) => n + 1);
      },
    };
    return () => {
      window.removeEventListener('ufq-hosted', onHosted);
      delete window.__ufqCall;
    };
  }, [owner]);

  /* only the red button ends a meeting; a dropped connection must not */
  function handleDisconnected(reason) {
    if (unloading.current || reason === DisconnectReason.CLIENT_INITIATED) return;
    const final = reason === DisconnectReason.DUPLICATE_IDENTITY
      || reason === DisconnectReason.PARTICIPANT_REMOVED
      || reason === DisconnectReason.ROOM_DELETED;
    if (!final && retries.current < 3) {
      retries.current += 1;
      clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(() => setEpoch((n) => n + 1), 1500 * retries.current);
      return;
    }
    endLocally();
    window.Ufq?.toast?.(final ? 'The meeting has ended.' : 'The connection to the meeting was lost. Join the room again.');
  }

  function endLocally() {
    clearTimeout(retryTimer.current);
    saveStoredSession(null);
    setSession(null);
    setMinimized(false);
    if (!miniOnly && !window.__ufqHosted) navigateToRoom('');
  }

  /* remember a muted mic or camera, so the next page does not switch it back on */
  function handleDevice(kind, on) {
    setSession((s) => {
      if (!s) return s;
      const next = { ...s, [kind]: on };
      saveStoredSession({ ...next, minimized: readStoredSession()?.minimized ?? next.minimized });
      return next;
    });
  }

  function loadPublicRooms() {
    const U = window.Ufq;
    if (!U || !U.rest) return;
    U.rest('/rest/v1/rpc/livechat_list', { method: 'POST', body: '{}' })
      .then((list) => setPublicRooms(Array.isArray(list) ? list : []))
      .catch(() => {
        window.Ufq?.toast?.('Could not load public rooms.');
      });
  }

  useEffect(() => {
    if (miniOnly || hosted || roomId || (session && !minimized)) return;
    loadPublicRooms();
    const id = setInterval(() => {
      if (!document.hidden) loadPublicRooms();
    }, 5000);
    return () => clearInterval(id);
  }, [miniOnly, hosted, roomId, session, minimized]);

  useEffect(() => {
    const U = window.Ufq;
    if (U && U.user) {
      const u = U.user();
      setInitialName((u && U.displayName?.()) || 'Student');
    }
  }, []);

  useEffect(() => {
    if (miniOnly || hosted) return;
    const onPop = () => {
      const nextRoom = extractRoomFromPath(window.location.pathname, window.location.search);
      if (session && !nextRoom) {
        /* Pressing Back while in a meeting minimizes it to the bottom-left card instead of dropping the call */
        setMinimized(true);
        saveStoredSession({ ...session, minimized: true });
      }
      setRoomId(nextRoom);
    };
    window.addEventListener('popstate', onPop);
    const onHide = () => {
      if (session && readStoredSession()) saveStoredSession({ ...session, minimized: true });
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pagehide', onHide);
    };
  }, [miniOnly, hosted, session]);

  function navigateToRoom(id, vis, title) {
    setTokenErr('');
    setRoomId(id);
    if (vis) setRoomVis(vis);
    if (title !== undefined) setRoomTitle(title);
    const nextUrl = id ? `/meet/${encodeURIComponent(id)}${vis ? `?v=${encodeURIComponent(vis)}` : ''}` : '/meet';
    try {
      window.history.pushState({}, '', nextUrl);
    } catch { /* ignore */ }
  }

  function handleMinimizeChange(nextMin) {
    setMinimized(nextMin);
    if (session) saveStoredSession({ ...session, minimized: nextMin });
    if (!miniOnly && !hosted && nextMin && roomId) {
      try { window.history.pushState({}, '', '/meet'); } catch { /* ignore */ }
      setRoomId('');
    }
  }

  function handleLeave() {
    const leftRoom = session?.roomId || roomId;
    if (leftRoom && window.Ufq?.rest) {
      window.Ufq.rest('/rest/v1/rpc/livechat_close', { method: 'POST', body: JSON.stringify({ p_code: leftRoom }) }).catch(() => {});
    }
    endLocally();
  }

  function handleCreate() {
    const id = genRoomId();
    try { sessionStorage.setItem('ufq_meet_host_' + id, '1'); } catch { /* storage blocked: the room still opens */ }
    const q = new URLSearchParams();
    if (roomVis === 'private') q.set('v', 'private');
    if (studyRoom) q.set('study', '1');
    const qs = q.toString();
    navigateToRoom(id, roomVis, roomTitle.trim() || 'UFQ Live Meeting');
    if (studyRoom) {
      const nextUrl = `/meet/${encodeURIComponent(id)}${qs ? '?' + qs : ''}`;
      window.history.replaceState(null, '', nextUrl);
    }
  }

  function handleJoinSubmit(e) {
    e.preventDefault();
    const id = parseRoomInput(joinCode);
    if (!id || id.length < 3) {
      setJoinErr('Enter a valid room code or link (at least 3 characters).');
      return;
    }
    setJoinErr('');
    navigateToRoom(id, 'private', '');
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
        throw new Error(data.error || 'Could not get a meeting pass.');
      }
      const visFromUrl = new URLSearchParams(window.location.search).get('v');
      const finalVis = visFromUrl === 'private' ? 'private' : (visFromUrl === 'public' ? 'public' : roomVis);
      const finalTitle = roomTitle.trim() || 'UFQ Live Meeting';

      if (window.Ufq?.rest) {
        window.Ufq.rest('/rest/v1/rpc/livechat_create', {
          method: 'POST',
          body: JSON.stringify({ p_code: roomId, p_title: finalTitle, p_visibility: finalVis }),
        }).catch(() => {});
      }

      const nextSession = {
        roomId,
        title: finalTitle,
        visibility: finalVis,
        studyRoom: studyRoom || new URLSearchParams(window.location.search).get('study') === '1',
        isHost: (() => { try { return sessionStorage.getItem('ufq_meet_host_' + roomId) === '1'; } catch { return false; } })(),
        token: data.token,
        url: data.url,
        username,
        audio,
        video,
        minimized: false,
      };
      retries.current = 0;
      saveStoredSession(nextSession);
      if (owner) {
        owner.__ufqAdoptCall();
        setOwnerBusy(true);
        return;
      }
      setSession(nextSession);
      setMinimized(false);
    } catch (err) {
      setTokenErr(err?.message || 'Could not connect.');
    } finally {
      setJoining(false);
    }
  }

  const activeMeeting = session ? createPortal(
    <MeetingRoom
      key={epoch}
      onConnected={() => { retries.current = 0; }}
      onDisconnected={handleDisconnected}
      onDeviceChange={handleDevice}
      roomId={session.roomId}
      roomTitle={session.title}
      visibility={session.visibility}
      initialStudyRoom={!!session.studyRoom}
      isHost={!!session.isHost}
      token={session.token}
      serverUrl={session.url}
      initialAudio={session.audio}
      initialVideo={session.video}
      minimized={minimized}
      onMinimizeChange={handleMinimizeChange}
      onLeave={handleLeave}
    />,
    liveHost(),
  ) : null;

  if (miniOnly || hosted) {
    return activeMeeting;
  }

  if (owner && ownerBusy) {
    return (
      <div className="ufq-meet">
        <div className="um-card dark">
          <h2>Your meeting is still running</h2>
          <p>You are in a meeting now. Leave it first to join another room.</p>
          <div className="um-row">
            <button type="button" className="um-btn red" onClick={() => owner.__ufqCall?.expand()}>
              Open the meeting
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (session && !minimized) {
    return activeMeeting;
  }

  if (roomId && !session) {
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
    <>
      {activeMeeting}
      <div className="ufq-meet">
        <section className="um-hero">
        <div className="um-card dark">
          <span className="cap" style={{ color: '#669BBC' }}>LiveKit HD · UFQ Meet</span>
          <h2>New room</h2>
          <p>
            Create a private or public video meeting in one press, share the link with friends and talk live.
          </p>
          <input
            className="um-inp"
            style={{ background: 'rgba(255,255,255,.12)', color: '#FFFFFF', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.18)', flex: 'none' }}
            value={roomTitle}
            onChange={(e) => setRoomTitle(e.target.value)}
            placeholder="Room name (optional, for example: SAT Speaking)…"
            aria-label="Room name"
          />
          <div className="um-vis" role="group" aria-label="Room visibility">
            <button type="button" aria-pressed={roomVis === 'public'} onClick={() => setRoomVis('public')}>
              Public
            </button>
            <button type="button" aria-pressed={roomVis === 'private'} onClick={() => setRoomVis('private')}>
              Private
            </button>
            <button type="button" aria-pressed={studyRoom} onClick={() => setStudyRoom((s) => !s)}>
              Study room
            </button>
          </div>
          <div className="um-row">
            <button type="button" className="um-btn red" onClick={handleCreate}>
              New room
            </button>
          </div>
        </div>

        <form className="um-card" onSubmit={handleJoinSubmit}>
          <span className="cap" style={{ color: '#669BBC' }}>Code or link</span>
          <h2>Join a room</h2>
          <p>
            Enter the room code your friend sent (for example, <code>ufq-a7k-92m</code>) or the full link.
          </p>
          <div className="um-row">
            <input
              className="um-inp"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="ufq-a7k-92m or https://.../meet/..."
              aria-label="Room code or link"
            />
            <button type="submit" className="um-btn navy">
              Join
            </button>
          </div>
          {joinErr && <p style={{ color: '#C1121F', fontWeight: 600 }}>{joinErr}</p>}
        </form>
      </section>

      <section className="um-sec">
        <div className="um-sec-head">
          <h3>Public meetings open now</h3>
          <button type="button" className="um-btn" onClick={loadPublicRooms}>
            Refresh
          </button>
        </div>
        <div className="um-rooms">
          {publicRooms.length === 0 ? (
            <p className="um-empty">
              No public rooms yet. Choose “Public” above and create one.
            </p>
          ) : (
            publicRooms.map((r) => (
              <button
                key={r.code}
                type="button"
                className="um-room-card"
                onClick={() => navigateToRoom(r.code, r.visibility || 'public', r.title || 'UFQ Live Meeting')}
              >
                <div className="um-room-top">
                  <span className="um-livepill">Live</span>
                  <span>{r.count || 1} ishtirokchi</span>
                </div>
                <b>{r.title || 'UFQ Live Meeting'}</b>
                <span>Host: {r.host || 'Host'} · Kod: {r.code}</span>
              </button>
            ))
          )}
        </div>
      </section>
      </div>
    </>
  );
}
