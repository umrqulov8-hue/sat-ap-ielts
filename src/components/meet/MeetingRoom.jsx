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
  const label = (participant.name || participant.identity || 'Student') + (isLocal ? ' (Siz)' : '') + (isScreen ? ' · Ekran' : '');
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
          <span className="um-badge" title="Mikrofon o‘chiq">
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

function ActiveStage({ roomId, roomTitle, visibility, minimized, onMinimizeChange, onLeave, onDeviceChange, deviceFailure }) {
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
    { role: 'ai', text: 'Salom! Men Orbi AI. Uchrashuv davomida SAT, ingliz tili yoki matematika bo‘yicha savollaringizga javob beraman.' },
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

  useEffect(() => {
    if (deviceFailure) setNotice(deviceFailure);
  }, [deviceFailure]);

  async function toggleDevice(kind, next) {
    setNotice('');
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
    const myName = localParticipant?.name || localParticipant?.identity || 'Siz';
    spawnFloat(emoji, 'Siz');
    setTrayOpen(false);
    const bytes = new TextEncoder().encode(JSON.stringify({ emoji, name: myName }));
    Promise.resolve()
      .then(() => sendReactionData(bytes, { reliable: true }))
      .catch(() => setNotice('Reaksiya yuborilmadi. Aloqa tiklangach qayta bosing.'));
  }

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
          systemPrompt: 'You are Orbi, a concise and helpful SAT & study assistant inside a live UFQ Meet call. Reply clearly in the user language (Uzbek or English).',
          prompt: q,
          maxTokens: 600,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const answer = data.text || data.reply || data.error || 'AI javob bera olmadi.';
      setAiMsgs((prev) => [...prev, { role: 'ai', text: answer }]);
    } catch {
      setAiMsgs((prev) => [...prev, { role: 'ai', text: 'AI xizmatiga ulanib bo‘lmadi.' }]);
    } finally {
      setAiBusy(false);
    }
  }

  const banners = (
    <>
      {!canPlayAudio && (
        <button type="button" className="um-hear" onClick={() => startAudio().catch(() => {})}>
          Ovozni eshitish uchun bosing
        </button>
      )}
      {notice && (
        <button type="button" className="um-notice" onClick={() => setNotice('')} title="Yopish">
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
            title="Mini-Meet ni ochish"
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
        <div className="um-mini-video" title="Surish uchun ushlab torting, ochish uchun bosing">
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
            title="Mikrofon"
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
            title="Chetga yashirish"
          >
            <MinimizeIcon size={16} />
          </button>
          <button
            type="button"
            className="um-mini-btn"
            onClick={() => onMinimizeChange(false)}
            aria-label="Expand meeting"
            title="Kattalashtirish"
          >
            <MaximizeIcon size={16} />
          </button>
          <button
            type="button"
            className="um-mini-btn hang"
            onClick={onLeave}
            aria-label="Leave call"
            title="Chiqish"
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
          <button type="button" className="um-pill" onClick={smoothMinimize} title="Kichraytirish va saytda davom etish">
            <MinimizeIcon size={15} />
            <span>Kichraytirish</span>
          </button>
          <span className="um-top-sep" aria-hidden="true" />
          <span className="um-top-title">{roomTitle || 'UFQ Meet'}</span>
          <span className="um-pill vis">{visibility === 'private' ? 'Private' : 'Public'}</span>
          <button type="button" className="um-pill" onClick={copyLink} title="Taklif havolasini nusxalash">
            {copied ? <CheckIcon size={15} /> : <LinkIcon size={15} />}
            <span>{copied ? 'Nusxalandi' : roomId}</span>
          </button>
          {connectionState === ConnectionState.Reconnecting && (
            <span className="um-pill reconn">Qayta ulanilmoqda…</span>
          )}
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
              <span style={{ fontSize: 14, color: 'rgba(255,255,255,.8)' }}>Xonaga ulanilmoqda…</span>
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
                  ? 'Jonli chat'
                  : panel === 'ai'
                    ? 'Orbi AI Yordamchi'
                    : `Ishtirokchilar (${participants.length})`}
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
                      Hozircha xabarlar yo‘q. Suhbatni boshlang!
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
                    <button key={em} type="button" className="um-chat-emo" onClick={() => setDraft((d) => d + em)} title="Emoji qo‘shish">
                      {em}
                    </button>
                  ))}
                </div>
                <form className="um-comp" onSubmit={handleSendChat}>
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Xabar yoki havola yozing…"
                    aria-label="Chat message"
                  />
                  <button type="submit" className="um-btn red" style={{ minHeight: 40 }} disabled={isSending}>
                    Yuborish
                  </button>
                </form>
              </>
            )}

            {panel === 'ai' && (
              <>
                <div className="um-feed" ref={aiFeedRef}>
                  {aiMsgs.map((m, i) => (
                    <div key={i} className={`um-msg${m.role === 'user' ? ' mine' : ' ai'}`}>
                      <b><span>{m.role === 'user' ? 'Siz' : 'Orbi AI'}</span></b>
                      <span>{m.text}</span>
                      {m.role === 'ai' && i > 0 && (
                        <button
                          type="button"
                          className="um-btn glass"
                          style={{ minHeight: 28, padding: '0 10px', fontSize: 11.5, alignSelf: 'flex-start', marginTop: 4 }}
                          onClick={() => send(`Orbi AI: ${m.text}`).catch(() => {})}
                        >
                          Chatga ulashish
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <form className="um-comp" onSubmit={handleAskAi}>
                  <input
                    value={aiDraft}
                    onChange={(e) => setAiDraft(e.target.value)}
                    placeholder="AI dan so‘rang…"
                    aria-label="Ask Orbi AI"
                  />
                  <button type="submit" className="um-btn red" style={{ minHeight: 40 }} disabled={aiBusy}>
                    {aiBusy ? '…' : 'So‘rash'}
                  </button>
                </form>
              </>
            )}

            {panel === 'people' && (
              <div className="um-plist">
                <button type="button" className="um-btn glass" style={{ width: '100%' }} onClick={copyLink}>
                  {copied ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
                  <span>{copied ? 'Nusxalandi' : 'Taklif havolasini nusxalash'}</span>
                </button>
                {participants.map((p) => {
                  const key = `cam:${p.identity}`;
                  const isP = pinnedKey === key;
                  return (
                    <div key={p.identity} className="um-person">
                      <div className="um-av">{initials(p.name || p.identity)}</div>
                      <div className="um-person-meta">
                        <b>{(p.name || p.identity) + (p.identity === localParticipant?.identity ? ' (Siz)' : '')}</b>
                        <span>
                          {p.isMicrophoneEnabled ? 'Mikrofon yoniq' : 'Ovoz o‘chiq'}
                          {p.isCameraEnabled ? ' · Kamera yoniq' : ''}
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
                    <b style={{ fontSize: 13, color: '#F6DDB0', marginTop: 10 }}>Do‘stlarni chaqirish</b>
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
            className={`um-ctrl${micOn ? '' : ' off'}`}
            onClick={() => toggleDevice('audio', !micOn)}
            title="Mikrofon"
            aria-label="Toggle microphone"
          >
            {micOn ? <MicIcon /> : <MicOffIcon />}
          </button>
          <button
            type="button"
            className={`um-ctrl${camOn ? '' : ' off'}`}
            onClick={() => toggleDevice('video', !camOn)}
            title="Kamera"
            aria-label="Toggle camera"
          >
            {camOn ? <CamIcon /> : <CamOffIcon />}
          </button>
          <button
            type="button"
            className="um-ctrl"
            aria-pressed={scrOn ? 'true' : 'false'}
            onClick={() => toggleDevice('screen', !scrOn)}
            title="Ekran ulashish"
            aria-label="Toggle screen share"
          >
            <ScreenShareIcon />
          </button>
          <button
            type="button"
            className="um-ctrl"
            aria-pressed={trayOpen ? 'true' : 'false'}
            onClick={() => setTrayOpen((v) => !v)}
            title="Reaksiya yuborish"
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
            title="Jonli chat"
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
            title="Ishtirokchilar"
            aria-label="Toggle participants"
          >
            <UsersIcon />
          </button>
          <button
            type="button"
            className="um-ctrl"
            onClick={copyLink}
            title="Linkni nusxalash"
            aria-label="Copy invite link"
          >
            {copied ? <CheckIcon /> : <LinkIcon />}
          </button>
          <button type="button" className="um-ctrl hang" onClick={onLeave} aria-label="Leave call">
            <PhoneOffIcon size={18} />
            <span>Chiqish</span>
          </button>
        </div>
      </div>

      <RoomAudioRenderer />
    </div>
  );
}

export default function MeetingRoom({
  roomId,
  roomTitle = 'UFQ Meet',
  visibility = 'public',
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
        minimized={minimized}
        onMinimizeChange={onMinimizeChange}
        onLeave={onLeave}
        onDeviceChange={onDeviceChange}
      />
    </LiveKitRoom>
  );
}
