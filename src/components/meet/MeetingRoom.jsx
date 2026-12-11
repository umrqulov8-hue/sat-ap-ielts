import { useEffect, useMemo, useRef, useState } from 'react';
import '@livekit/components-styles';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useAudioPlayback,
  useChat,
  useConnectionState,
  useDataChannel,
  useLocalParticipant,
  useRoomContext,
  useParticipants,
  useTracks,
} from '@livekit/components-react';
import { ConnectionState, Track } from 'livekit-client';
import {
  CamIcon,
  CamOffIcon,
  ChatIcon,
  CheckIcon,
  CloseIcon,
  LinkIcon,
  MaximizeIcon,
  MicIcon,
  MicOffIcon,
  MinimizeIcon,
  PhoneOffIcon,
  PinIcon,
  ScreenShareIcon,
  SmileIcon,
  SparkleIcon,
  UsersIcon,
} from './MeetIcons';

import { explainDeviceError, screenShareSupported } from './deviceHelp';

const REACTIONS = ['👍', '❤️', '😂', '😮', '👏', '🔥', '🎉'];

function initials(name) {
  const parts = String(name || 'U').trim().split(/\s+/);
  return ((parts[0] || '')[0] || 'U').toUpperCase() + ((parts[1] || '')[0] || '').toUpperCase();
}

function ParticipantTile({ item, isPinned, onPin }) {
  const { participant, trackRef, isScreen, isLocal } = item;
  const label = (participant.name || participant.identity || 'Student') + (isLocal ? ' (You)' : '') + (isScreen ? ' · Screen' : '');
  const micMuted = !participant.isMicrophoneEnabled;
  const hasVideo = !!trackRef && !trackRef.publication?.isMuted;

  return (
    <div
      className={`um-tile${participant.isSpeaking ? ' speaking' : ''}${isPinned ? ' pinned' : ''}${isLocal && !isScreen ? ' mirror' : ''}${isScreen ? ' screen' : ''}`}
      onClick={onPin}
    >
      {hasVideo ? (
        <VideoTrack trackRef={trackRef} />
      ) : (
        <div className="um-av">{initials(participant.name || participant.identity)}</div>
      )}
      <button
        type="button"
        className={`um-pin-btn${isPinned ? ' active' : ''}`}
        onClick={(e) => { e.stopPropagation(); onPin(); }}
        aria-label={isPinned ? 'Unpin' : 'Pin'}
      >
        <PinIcon size={14} />
        <span>{isPinned ? 'Pinned' : 'Pin'}</span>
      </button>
      <div className="um-tile-bar">
        <span className="um-tile-name">{label}</span>
        {micMuted && (
          <span className="um-badge" title="Microphone is off">
            <MicOffIcon size={15} />
          </span>
        )}
      </div>
    </div>
  );
}

function isFriendOnline(f) {
  return f && f.lastSeen !== null && f.lastSeen !== undefined && Number(f.lastSeen) <= 90;
}

function ActiveStage({ roomId, roomTitle, visibility, initialStudyRoom = false, isHost = false, minimized, onMinimizeChange, onLeave, onDeviceChange, deviceFailure }) {
  const connectionState = useConnectionState();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const { chatMessages, send, isSending } = useChat();

  const [panel, setPanel] = useState(''); /* '', 'chat', 'people', 'ai' */
  const [pinnedKey, setPinnedKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState('');
  const [unread, setUnread] = useState(0);
  const [aiSlotOn, setAiSlotOn] = useState(false);
  const [aiMsgs, setAiMsgs] = useState([
    { role: 'ai', text: 'Hi! I am Orbi AI. Ask me about the SAT, English or math while you are in the meeting.' },
  ]);
  const [aiDraft, setAiDraft] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  const seenCountRef = useRef(0);
  const feedRef = useRef(null);
  const aiFeedRef = useRef(null);

  const [friends, setFriends] = useState([]);
  const [invited, setInvited] = useState({});
  const [inviteCooldown, setInviteCooldown] = useState(false);

  /* a refused microphone, camera or screen is explained, never silent */
  const [notice, setNotice] = useState('');
  const { canPlayAudio, startAudio } = useAudioPlayback();

  /* a shared screen cannot be restored after a reload, so the browser asks before the page is left */
  const room = useRoomContext();
  const sharing = !!localParticipant?.isScreenShareEnabled;
  useEffect(() => {
    if (!sharing) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [sharing]);
  useEffect(() => {
    const bye = () => { room.disconnect(); };
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, [room]);

  useEffect(() => {
    if (deviceFailure) setNotice(deviceFailure);
  }, [deviceFailure]);

  const [waiting, setWaiting] = useState('');
  async function toggleDevice(kind, next) {
    setNotice('');
    if (next) setWaiting(kind);
    try {
      if (kind === 'screen') {
        if (next && !screenShareSupported()) {
          setNotice(explainDeviceError(null, 'screen'));
          return;
        }
        await localParticipant?.setScreenShareEnabled(next);
        return;
      }
      if (kind === 'audio') await localParticipant?.setMicrophoneEnabled(next);
      else await localParticipant?.setCameraEnabled(next);
      onDeviceChange?.(kind, next);
    } catch (err) {
      setNotice(explainDeviceError(err, kind));
    } finally {
      setWaiting('');
    }
  }

  /* LiveKit DataChannel Floating Emoji Reactions */
  const [trayOpen, setTrayOpen] = useState(false);
  const [floats, setFloats] = useState([]);

  function spawnFloat(emoji, name) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const left = 14 + Math.random() * 72;
    const drift = (Math.random() * 64 - 32).toFixed(0);
    setFloats((prev) => [...prev.slice(-18), { id, emoji, name, left, drift }]);
    setTimeout(() => {
      setFloats((prev) => prev.filter((f) => f.id !== id));
    }, 3300);
  }

  const { send: sendReactionData } = useDataChannel('ufq-reactions', (msg) => {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(msg.payload));
      if (parsed && parsed.emoji) spawnFloat(parsed.emoji, parsed.name || 'Student');
    } catch { /* ignore */ }
  });

  function sendReaction(emoji) {
    const myName = localParticipant?.name || localParticipant?.identity || 'You';
    spawnFloat(emoji, 'You');
    setTrayOpen(false);
    const bytes = new TextEncoder().encode(JSON.stringify({ emoji, name: myName }));
    Promise.resolve()
      .then(() => sendReactionData(bytes, { reliable: true }))
      .catch(() => setNotice('The reaction was not sent. Press again once the connection is back.'));
  }

  /* Study room shared Pomodoro timer (25/5 default, adjustable by host, synced via LiveKit data channel) */
  const [pomo, setPomo] = useState(() => ({
    open: !!initialStudyRoom,
    running: false,
    phase: 'focus',
    workMin: 25,
    breakMin: 5,
    remainSec: 25 * 60,
  }));
  const reduceMotion = useMemo(() => {
    try {
      const mq = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const sv = JSON.parse(localStorage.getItem('ufq_settings') || 'null');
      return !!(mq || (sv && sv.motion));
    } catch { return false; }
  }, []);

  const { send: sendPomodoroData } = useDataChannel('ufq-pomodoro', (msg) => {
    try {
      const data = JSON.parse(new TextDecoder().decode(msg.payload));
      if (data && typeof data.remainSec === 'number') {
        setPomo((prev) => ({
          ...prev,
          open: data.open !== undefined ? !!data.open : true,
          running: !!data.running,
          phase: data.phase === 'break' ? 'break' : 'focus',
          workMin: Number(data.workMin) || 25,
          breakMin: Number(data.breakMin) || 5,
          remainSec: Math.max(0, Number(data.remainSec)),
        }));
      }
    } catch { /* ignore */ }
  });

  function broadcastPomo(next) {
    setPomo(next);
    const bytes = new TextEncoder().encode(JSON.stringify(next));
    Promise.resolve()
      .then(() => sendPomodoroData(bytes, { reliable: true }))
      .catch(() => {});
  }

  useEffect(() => {
    if (!pomo.open || !pomo.running) return undefined;
    const iv = setInterval(() => {
      setPomo((prev) => {
        if (!prev.running) return prev;
        if (prev.remainSec > 1) return { ...prev, remainSec: prev.remainSec - 1 };
        const nextPhase = prev.phase === 'focus' ? 'break' : 'focus';
        const nextSec = (nextPhase === 'focus' ? prev.workMin : prev.breakMin) * 60;
        return { ...prev, phase: nextPhase, remainSec: nextSec, running: false };
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [pomo.open, pomo.running]);

  const fmtPomo = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  /* Mini-Meet drag & edge-dock state (defaults to bottom-right right above Music player) */
  const MINI_POS_KEY = 'ufq_meet_mini_pos_v2';
  const [miniPos, setMiniPos] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(MINI_POS_KEY) || 'null');
      if (saved && (saved.docked || typeof saved.x === 'number')) return saved;
    } catch { /* ignore */ }
    return null;
  });
  const [dragging, setDragging] = useState(false);
  const [leavingStage, setLeavingStage] = useState(false);
  const [tuckingSide, setTuckingSide] = useState('');
  const dragRef = useRef(null);

  function smoothMinimize() {
    setLeavingStage(true);
    setTimeout(() => {
      setLeavingStage(false);
      onMinimizeChange(true);
    }, 230);
  }

  function smoothDock(next) {
    setTuckingSide(next.docked);
    setTimeout(() => {
      setTuckingSide('');
      saveMiniPos(next);
    }, 210);
  }

  function saveMiniPos(next) {
    setMiniPos(next);
    try { sessionStorage.setItem(MINI_POS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }

  function currentCoords(el) {
    if (miniPos && typeof miniPos.x === 'number') return { x: miniPos.x, y: miniPos.y };
    const rect = el ? el.getBoundingClientRect() : null;
    if (rect) return { x: rect.left, y: rect.top };
    const w = window.innerWidth;
    const h = window.innerHeight;
    return { x: Math.max(12, w - (w <= 600 ? 176 : 224) - 16), y: Math.max(12, h - 350) };
  }

  function onMiniPointerDown(e) {
    if (e.target.closest('button')) return;
    const cur = currentCoords(e.currentTarget);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: cur.x,
      origY: cur.y,
      moved: false,
    };
    setDragging(true);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  }

  function onMiniPointerMove(e) {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) d.moved = true;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cardW = w <= 600 ? 176 : 224;
    const nx = Math.max(-40, Math.min(w - cardW + 40, d.origX + dx));
    const ny = Math.max(10, Math.min(h - 120, d.origY + dy));
    setMiniPos({ x: nx, y: ny, docked: null });
  }

  function onMiniPointerUp(e) {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    setDragging(false);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cardW = w <= 600 ? 176 : 224;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved) {
      onMinimizeChange(false);
      return;
    }
    const finalX = d.origX + dx;
    const finalY = Math.max(12, Math.min(h - 260, d.origY + dy));
    if (finalX < -16) {
      smoothDock({ x: 14, y: finalY, docked: 'left' });
    } else if (finalX > w - cardW + 16) {
      smoothDock({ x: w - cardW - 16, y: finalY, docked: 'right' });
    } else {
      saveMiniPos({ x: Math.max(10, Math.min(w - cardW - 10, finalX)), y: finalY, docked: null });
    }
  }

  useEffect(() => {
    if (panel === 'chat') {
      seenCountRef.current = chatMessages.length;
      setUnread(0);
      if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
    } else if (chatMessages.length > seenCountRef.current) {
      setUnread(chatMessages.length - seenCountRef.current);
    }
  }, [chatMessages.length, panel]);

  useEffect(() => {
    if (panel === 'ai' && aiFeedRef.current) {
      aiFeedRef.current.scrollTop = aiFeedRef.current.scrollHeight;
    }
  }, [aiMsgs.length, panel]);

  useEffect(() => {
    if (panel !== 'people') return;
    const U = window.Ufq;
    if (U && U.friends && U.friends.hub) {
      U.friends.hub().then((d) => {
        const list = ((d && d.friends) || []).slice().sort((a, b) => (isFriendOnline(b) ? 1 : 0) - (isFriendOnline(a) ? 1 : 0));
        setFriends(list);
      }).catch(() => {});
    }
  }, [panel]);

  useEffect(() => {
    const U = window.Ufq;
    if (!U || !U.rest) return;
    const beat = () => {
      U.rest('/rest/v1/rpc/livechat_heartbeat', {
        method: 'POST',
        body: JSON.stringify({ p_code: roomId, p_count: Math.max(1, participants.length) }),
      }).catch(() => {});
    };
    beat();
    const id = setInterval(beat, 12000);
    return () => clearInterval(id);
  }, [roomId, participants.length]);

  const tiles = useMemo(() => {
    const items = [];
    const screenTracks = tracks.filter((t) => t.source === Track.Source.ScreenShare && t.publication?.track);
    screenTracks.forEach((t) => {
      items.push({
        key: `scr:${t.participant.identity}`,
        participant: t.participant,
        trackRef: t,
        isScreen: true,
        isLocal: t.participant.identity === localParticipant?.identity,
      });
    });
    participants.forEach((p) => {
      const camRef = tracks.find((t) => t.source === Track.Source.Camera && t.participant.identity === p.identity);
      items.push({
        key: `cam:${p.identity}`,
        participant: p,
        trackRef: camRef?.publication?.track ? camRef : null,
        isScreen: false,
        isLocal: p.identity === localParticipant?.identity,
      });
    });
    if (pinnedKey) {
      items.sort((a, b) => (a.key === pinnedKey ? -1 : b.key === pinnedKey ? 1 : 0));
    }
    return items;
  }, [tracks, participants, localParticipant?.identity, pinnedKey]);

  const totalTiles = tiles.length + (aiSlotOn ? 1 : 0);
  const micOn = !!localParticipant?.isMicrophoneEnabled;
  const camOn = !!localParticipant?.isCameraEnabled;
  const scrOn = !!localParticipant?.isScreenShareEnabled;

  function copyLink() {
    const link = `${window.location.origin}/meet/${encodeURIComponent(roomId)}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }).catch(() => {});
    }
  }

  function handleSendChat(e) {
    e.preventDefault();
    const txt = draft.trim();
    if (!txt || isSending) return;
    setDraft('');
    send(txt).catch(() => {});
  }

  function inviteFriend(nick) {
    if (inviteCooldown) return;
    const U = window.Ufq;
    if (!U) return;
    setInviteCooldown(true);
    setTimeout(() => setInviteCooldown(false), 2500);
    setInvited((prev) => ({ ...prev, [nick]: true }));
    U.rest('/rest/v1/rpc/livechat_invite', {
      method: 'POST',
      body: JSON.stringify({ p_code: roomId, p_username: nick }),
    }).then((r) => {
      if (r && r.error) setInvited((prev) => ({ ...prev, [nick]: false }));
    }).catch(() => setInvited((prev) => ({ ...prev, [nick]: false })));
  }

  async function handleAskAi(e) {
    e.preventDefault();
    const q = aiDraft.trim();
    if (!q || aiBusy) return;
    setAiDraft('');
    setAiMsgs((prev) => [...prev, { role: 'user', text: q }]);
    setAiBusy(true);
    try {
      const token = window.Ufq?.session?.()?.access_token || '';
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          systemPrompt: 'You are Orbi, a concise and helpful SAT & study assistant inside a live UFQ Meet call. Reply clearly in English.',
          prompt: q,
          maxTokens: 600,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const answer = data.text || data.reply || data.error || 'The AI could not answer.';
      setAiMsgs((prev) => [...prev, { role: 'ai', text: answer }]);
    } catch {
      setAiMsgs((prev) => [...prev, { role: 'ai', text: 'Could not reach the AI service.' }]);
    } finally {
      setAiBusy(false);
    }
  }

  const banners = (
    <>
      {!canPlayAudio && (
        <button type="button" className="um-hear" onClick={() => startAudio().catch(() => {})}>
          Press to hear the sound
        </button>
      )}
      {notice && (
        <button type="button" className="um-notice" onClick={() => setNotice('')} title="Close">
          <span>{notice}</span>
          <CloseIcon size={14} />
        </button>
      )}
    </>
  );

  const sky = (
    <div className="um-sky" aria-hidden="true">
      {floats.map((f) => (
        <div key={f.id} className="um-float" style={{ left: `${f.left}%`, '--drift': `${f.drift}px` }}>
          <span>{f.emoji}</span>
          {f.name && <small>{f.name}</small>}
        </div>
      ))}
    </div>
  );

  /* Minimized Phone-Shaped Floating Card (Draggable + Edge-Dockable, sits above Music player) */
  if (minimized) {
    const heroTile = tiles.find((t) => t.key === pinnedKey) || tiles.find((t) => !t.isLocal) || tiles[0];
    const hasHeroVideo = heroTile && heroTile.trackRef && !heroTile.trackRef.publication?.isMuted;

    if (miniPos && (miniPos.docked === 'left' || miniPos.docked === 'right')) {
      return (
        <>
          <button
            type="button"
            className={`um-mini-tab ${miniPos.docked}`}
            style={{ top: `${Math.max(20, Math.min((typeof window !== 'undefined' ? window.innerHeight : 800) - 80, miniPos.y || 220))}px` }}
            onClick={() => saveMiniPos({ ...miniPos, docked: null })}
            title="Open Mini-Meet"
          >
            <span className="um-mini-tab-dot" />
            <CamIcon size={16} />
            <span>{participants.length}</span>
          </button>
          <RoomAudioRenderer />
        </>
      );
    }

    const posStyle = miniPos && typeof miniPos.x === 'number'
      ? { left: `${miniPos.x}px`, top: `${miniPos.y}px`, right: 'auto', bottom: 'auto' }
      : { right: '16px', bottom: '86px', left: 'auto', top: 'auto' };

    return (
      <div
        className={`um-mini${dragging ? ' dragging' : ''}${tuckingSide ? ` tucking-${tuckingSide}` : ''}`}
        style={posStyle}
        onPointerDown={onMiniPointerDown}
        onPointerMove={onMiniPointerMove}
        onPointerUp={onMiniPointerUp}
        onPointerCancel={onMiniPointerUp}
      >
        <div className="um-mini-video" title="Drag to move, press to open">
          {hasHeroVideo ? (
            <VideoTrack trackRef={heroTile.trackRef} />
          ) : (
            <div className="um-av" style={{ width: 58, height: 58, fontSize: 20 }}>
              {initials(heroTile?.participant?.name || roomId)}
            </div>
          )}
          <div className="um-mini-top">
            <span className="um-mini-badge">{roomId}</span>
            <span className="um-mini-badge">{participants.length}</span>
          </div>
          {sky}
        </div>
        <div className="um-mini-banners">{banners}</div>
        <div className="um-mini-bar">
          <button
            type="button"
            className={`um-mini-btn${micOn ? '' : ' off'}`}
            onClick={() => toggleDevice('audio', !micOn)}
            aria-label="Toggle microphone"
            title="Microphone"
          >
            {micOn ? <MicIcon size={16} /> : <MicOffIcon size={16} />}
          </button>
          <button
            type="button"
            className="um-mini-btn"
            onClick={(e) => {
              const cur = currentCoords(e.currentTarget.closest('.um-mini'));
              smoothDock({ x: cur.x, y: cur.y, docked: cur.x < window.innerWidth / 2 ? 'left' : 'right' });
            }}
            aria-label="Dock to edge"
            title="Hide at the edge"
          >
            <MinimizeIcon size={16} />
          </button>
          <button
            type="button"
            className="um-mini-btn"
            onClick={() => onMinimizeChange(false)}
            aria-label="Expand meeting"
            title="Expand"
          >
            <MaximizeIcon size={16} />
          </button>
          <button
            type="button"
            className="um-mini-btn hang"
            onClick={onLeave}
            aria-label="Leave call"
            title="Leave"
          >
            <PhoneOffIcon size={16} />
          </button>
        </div>
        <RoomAudioRenderer />
      </div>
    );
  }

  return (
    <div className={`um-stage${leavingStage ? ' leaving' : ''}`}>
      <div className="um-top">
        <div className="um-top-left">
          <button type="button" className="um-pill" onClick={smoothMinimize} title="Minimize and keep using the site">
            <MinimizeIcon size={15} />
            <span>Minimize</span>
          </button>
          <span className="um-top-sep" aria-hidden="true" />
          <span className="um-top-title">{roomTitle || 'UFQ Meet'}</span>
          <span className="um-pill vis">{visibility === 'private' ? 'Private' : 'Public'}</span>
          <button type="button" className="um-pill" onClick={copyLink} title="Copy invite link">
            {copied ? <CheckIcon size={15} /> : <LinkIcon size={15} />}
            <span>{copied ? 'Copied' : roomId}</span>
          </button>
          {connectionState === ConnectionState.Reconnecting && (
            <span className="um-pill reconn">Reconnecting…</span>
          )}
          <button
            type="button"
            className="um-pill"
            aria-pressed={pomo.open ? 'true' : 'false'}
            onClick={() => broadcastPomo({ ...pomo, open: !pomo.open })}
            title="Toggle Study room Pomodoro timer"
          >
            <span>{pomo.open ? `Study · ${fmtPomo(pomo.remainSec)}` : 'Study room'}</span>
          </button>
        </div>
        <button type="button" className="um-pill" onClick={() => setPanel(panel === 'people' ? '' : 'people')}>
          <UsersIcon size={15} />
          <span>{participants.length} ishtirokchi</span>
        </button>
      </div>

      <div className="um-body">
        <div className="um-grid-wrap">
          {connectionState === ConnectionState.Connecting && (
            <div className="um-connecting">
              <div className="um-spinner" />
              <span style={{ fontSize: 14, color: 'rgba(255,255,255,.8)' }}>Joining the room…</span>
            </div>
          )}

          <div className="um-grid" data-n={String(totalTiles)} data-pinned={pinnedKey ? '1' : '0'}>
            {tiles.map((item) => (
              <ParticipantTile
                key={item.key}
                item={item}
                isPinned={pinnedKey === item.key}
                onPin={() => setPinnedKey((k) => (k === item.key ? '' : item.key))}
              />
            ))}

            {aiSlotOn && (
              <div
                className={`um-tile ai-slot${pinnedKey === 'ai-slot' ? ' pinned' : ''}`}
                onClick={() => setPanel('ai')}
              >
                <div className="um-ai-orb">
                  <SparkleIcon size={32} />
                </div>
                <div className="um-tile-bar">
                  <span className="um-tile-name">Orbi AI · Study Slot</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {panel && (
          <aside className="um-panel">
            <div className="um-panel-head">
              <b>
                {panel === 'chat'
                  ? 'Live chat'
                  : panel === 'ai'
                    ? 'Orbi AI Assistant'
                    : `Participants (${participants.length})`}
              </b>
              <button type="button" className="um-btn glass" style={{ minHeight: 34, padding: '0 10px' }} onClick={() => setPanel('')}>
                <CloseIcon size={16} />
              </button>
            </div>

            {panel === 'chat' && (
              <>
                <div className="um-feed" ref={feedRef}>
                  {chatMessages.length === 0 ? (
                    <p style={{ opacity: .6, fontSize: 13.5, textAlign: 'center', margin: '24px 0' }}>
                      No messages yet. Start the conversation!
                    </p>
                  ) : (
                    chatMessages.map((m, idx) => {
                      const mine = m.from?.identity === localParticipant?.identity;
                      const time = new Date(m.timestamp).toTimeString().slice(0, 5);
                      return (
                        <div key={m.id || idx} className={`um-msg${mine ? ' mine' : ''}`}>
                          <b>
                            <span>{m.from?.name || m.from?.identity || 'Student'}</span>
                            <small>{time}</small>
                          </b>
                          <span>{m.message}</span>
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="um-chat-emos">
                  {REACTIONS.map((em) => (
                    <button key={em} type="button" className="um-chat-emo" onClick={() => setDraft((d) => d + em)} title="Add emoji">
                      {em}
                    </button>
                  ))}
                </div>
                <form className="um-comp" onSubmit={handleSendChat}>
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Write a message or paste a link…"
                    aria-label="Chat message"
                  />
                  <button type="submit" className="um-btn red" style={{ minHeight: 40 }} disabled={isSending}>
                    Send
                  </button>
                </form>
              </>
            )}

            {panel === 'ai' && (
              <>
                <div className="um-feed" ref={aiFeedRef}>
                  {aiMsgs.map((m, i) => (
                    <div key={i} className={`um-msg${m.role === 'user' ? ' mine' : ' ai'}`}>
                      <b><span>{m.role === 'user' ? 'You' : 'Orbi AI'}</span></b>
                      <span>{m.text}</span>
                      {m.role === 'ai' && i > 0 && (
                        <button
                          type="button"
                          className="um-btn glass"
                          style={{ minHeight: 28, padding: '0 10px', fontSize: 11.5, alignSelf: 'flex-start', marginTop: 4 }}
                          onClick={() => send(`Orbi AI: ${m.text}`).catch(() => {})}
                        >
                          Share to chat
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <form className="um-comp" onSubmit={handleAskAi}>
                  <input
                    value={aiDraft}
                    onChange={(e) => setAiDraft(e.target.value)}
                    placeholder="Ask the AI…"
                    aria-label="Ask Orbi AI"
                  />
                  <button type="submit" className="um-btn red" style={{ minHeight: 40 }} disabled={aiBusy}>
                    {aiBusy ? '…' : 'Ask'}
                  </button>
                </form>
              </>
            )}

            {panel === 'people' && (
              <div className="um-plist">
                <button type="button" className="um-btn glass" style={{ width: '100%' }} onClick={copyLink}>
                  {copied ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
                  <span>{copied ? 'Copied' : 'Copy invite link'}</span>
                </button>
                {participants.map((p) => {
                  const key = `cam:${p.identity}`;
                  const isP = pinnedKey === key;
                  return (
                    <div key={p.identity} className="um-person">
                      <div className="um-av">{initials(p.name || p.identity)}</div>
                      <div className="um-person-meta">
                        <b>{(p.name || p.identity) + (p.identity === localParticipant?.identity ? ' (You)' : '')}</b>
                        <span>
                          {p.isMicrophoneEnabled ? 'Microphone on' : 'Muted'}
                          {p.isCameraEnabled ? ' · Camera on' : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="um-btn glass"
                        style={{ minHeight: 30, padding: '0 10px', fontSize: 11.5 }}
                        onClick={() => setPinnedKey(isP ? '' : key)}
                      >
                        <PinIcon size={13} />
                        <span>{isP ? 'Unpin' : 'Pin'}</span>
                      </button>
                    </div>
                  );
                })}

                {friends.length > 0 && (
                  <>
                    <b style={{ fontSize: 13, color: '#F6DDB0', marginTop: 10 }}>Invite friends</b>
                    {friends.map((f) => {
                      const online = isFriendOnline(f);
                      return (
                        <div key={f.nick} className="um-person">
                          <div className="um-av">{initials(f.nick)}</div>
                          <div className="um-person-meta">
                            <b>{f.nick}</b>
                            <span>
                              <i className={`um-status-dot${online ? ' on' : ''}`} />
                              {online ? 'Online' : 'Offline'}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="um-btn red"
                            style={{ minHeight: 32, padding: '0 12px', fontSize: 12 }}
                            disabled={!!invited[f.nick] || inviteCooldown}
                            onClick={() => inviteFriend(f.nick)}
                          >
                            {invited[f.nick] ? 'Yuborildi' : 'Chaqirish'}
                          </button>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {sky}
      {pomo.open && (
        <div
          role="region"
          aria-label="Study room Pomodoro timer"
          style={{
            position: 'fixed',
            top: 66,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 35,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            padding: '8px 14px',
            borderRadius: 999,
            background: 'rgba(0,48,73,.92)',
            color: '#FFFFFF',
            boxShadow: '0 12px 32px -12px rgba(0,0,0,.45)',
            transition: reduceMotion ? 'none' : 'all .2s ease',
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: pomo.phase === 'focus' ? '#F6DDB0' : '#90E0EF' }}>
            {pomo.phase === 'focus' ? 'Focus' : 'Break'}
          </span>
          <b style={{ fontSize: 18, fontVariantNumeric: 'tabular-nums' }}>{fmtPomo(pomo.remainSec)}</b>
          {isHost && (
            <>
              <button
                type="button"
                className="um-pill"
                onClick={() => broadcastPomo({ ...pomo, running: !pomo.running })}
              >
                {pomo.running ? 'Pause' : 'Start'}
              </button>
              <button
                type="button"
                className="um-pill"
                onClick={() => broadcastPomo({
                  ...pomo,
                  running: false,
                  remainSec: (pomo.phase === 'focus' ? pomo.workMin : pomo.breakMin) * 60,
                })}
              >
                Reset
              </button>
              <button
                type="button"
                className="um-pill"
                onClick={() => {
                  const nextPhase = pomo.phase === 'focus' ? 'break' : 'focus';
                  broadcastPomo({
                    ...pomo,
                    running: false,
                    phase: nextPhase,
                    remainSec: (nextPhase === 'focus' ? pomo.workMin : pomo.breakMin) * 60,
                  });
                }}
              >
                {pomo.phase === 'focus' ? 'Break' : 'Focus'}
              </button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                <span>Work</span>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={pomo.workMin}
                  onChange={(e) => {
                    const wm = Math.max(5, Math.min(90, Number(e.target.value) || 25));
                    broadcastPomo({
                      ...pomo,
                      workMin: wm,
                      running: false,
                      remainSec: pomo.phase === 'focus' ? wm * 60 : pomo.remainSec,
                    });
                  }}
                  style={{ width: 48, borderRadius: 8, border: '1px solid rgba(255,255,255,.25)', background: 'rgba(255,255,255,.12)', color: '#fff', padding: '2px 6px', fontSize: 12 }}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                <span>Break</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={pomo.breakMin}
                  onChange={(e) => {
                    const bm = Math.max(1, Math.min(30, Number(e.target.value) || 5));
                    broadcastPomo({
                      ...pomo,
                      breakMin: bm,
                      running: false,
                      remainSec: pomo.phase === 'break' ? bm * 60 : pomo.remainSec,
                    });
                  }}
                  style={{ width: 44, borderRadius: 8, border: '1px solid rgba(255,255,255,.25)', background: 'rgba(255,255,255,.12)', color: '#fff', padding: '2px 6px', fontSize: 12 }}
                />
              </label>
            </>
          )}
        </div>
      )}
      <div className="um-banners">{banners}</div>

      {trayOpen && (
        <div className="um-react-tray" role="group" aria-label="Reactions">
          {REACTIONS.map((em) => (
            <button key={em} type="button" className="um-emo-btn" onClick={() => sendReaction(em)}>
              {em}
            </button>
          ))}
        </div>
      )}

      <div className="um-bar-wrap">
        <div className="um-bar">
          <button
            type="button"
            className={`um-ctrl${micOn ? '' : ' off'}${waiting === 'audio' ? ' um-waiting' : ''}`}
            onClick={() => toggleDevice('audio', !micOn)}
            title="Microphone"
            aria-label="Toggle microphone"
          >
            {micOn ? <MicIcon /> : <MicOffIcon />}
          </button>
          <button
            type="button"
            className={`um-ctrl${camOn ? '' : ' off'}${waiting === 'video' ? ' um-waiting' : ''}`}
            onClick={() => toggleDevice('video', !camOn)}
            title="Camera"
            aria-label="Toggle camera"
          >
            {camOn ? <CamIcon /> : <CamOffIcon />}
          </button>
          <button
            type="button"
            className={`um-ctrl${waiting === 'screen' ? ' um-waiting' : ''}`}
            aria-pressed={scrOn ? 'true' : 'false'}
            onClick={() => toggleDevice('screen', !scrOn)}
            title="Share screen"
            aria-label="Toggle screen share"
          >
            <ScreenShareIcon />
          </button>
          <button
            type="button"
            className="um-ctrl"
            aria-pressed={trayOpen ? 'true' : 'false'}
            onClick={() => setTrayOpen((v) => !v)}
            title="Send a reaction"
            aria-label="Send emoji reaction"
          >
            <SmileIcon />
          </button>
          <button
            type="button"
            className="um-ctrl"
            aria-pressed={aiSlotOn || panel === 'ai' ? 'true' : 'false'}
            onClick={() => {
              const next = !(aiSlotOn && panel === 'ai');
              setAiSlotOn(next);
              setPanel(next ? 'ai' : '');
            }}
            title="Orbi AI Slot"
            aria-label="Toggle AI assistant"
          >
            <SparkleIcon />
          </button>
          <button
            type="button"
            className="um-ctrl"
            aria-pressed={panel === 'chat' ? 'true' : 'false'}
            onClick={() => setPanel(panel === 'chat' ? '' : 'chat')}
            title="Live chat"
            aria-label="Toggle chat"
          >
            <ChatIcon />
            {unread > 0 && panel !== 'chat' && <span className="um-dot">{unread > 9 ? '9+' : unread}</span>}
          </button>
          <button
            type="button"
            className="um-ctrl"
            aria-pressed={panel === 'people' ? 'true' : 'false'}
            onClick={() => setPanel(panel === 'people' ? '' : 'people')}
            title="Participants"
            aria-label="Toggle participants"
          >
            <UsersIcon />
          </button>
          <button
            type="button"
            className="um-ctrl"
            onClick={copyLink}
            title="Copy link"
            aria-label="Copy invite link"
          >
            {copied ? <CheckIcon /> : <LinkIcon />}
          </button>
          <button type="button" className="um-ctrl hang" onClick={onLeave} aria-label="Leave call">
            <PhoneOffIcon size={18} />
            <span>Leave</span>
          </button>
        </div>
      </div>

      <RoomAudioRenderer />
    </div>
  );
}

/* LiveKit would hang up already when the browser only asks "leave this page?"; ActiveStage hangs up once it is really left */
const ROOM_OPTIONS = { disconnectOnPageLeave: false };

export default function MeetingRoom({
  roomId,
  roomTitle = 'UFQ Meet',
  visibility = 'public',
  initialStudyRoom = false,
  isHost = false,
  token,
  serverUrl,
  initialAudio,
  initialVideo,
  minimized = false,
  onMinimizeChange,
  onLeave,
  onConnected,
  onDisconnected,
  onDeviceChange,
}) {
  const [deviceFailure, setDeviceFailure] = useState('');
  return (
    <LiveKitRoom
      options={ROOM_OPTIONS}
      onMediaDeviceFailure={(failure, kind) => {
        const name = failure === 'PermissionDenied' ? 'NotAllowedError' : failure === 'NotFound' ? 'NotFoundError' : failure === 'DeviceInUse' ? 'NotReadableError' : '';
        setDeviceFailure(explainDeviceError({ name }, kind === 'videoinput' ? 'video' : 'audio'));
      }}
      token={token}
      serverUrl={serverUrl}
      connect={true}
      audio={initialAudio}
      video={initialVideo}
      onConnected={onConnected}
      onDisconnected={onDisconnected}
    >
      <ActiveStage
        deviceFailure={deviceFailure}
        roomId={roomId}
        roomTitle={roomTitle}
        visibility={visibility}
        initialStudyRoom={initialStudyRoom}
        isHost={isHost}
        minimized={minimized}
        onMinimizeChange={onMinimizeChange}
        onLeave={onLeave}
        onDeviceChange={onDeviceChange}
      />
    </LiveKitRoom>
  );
}
