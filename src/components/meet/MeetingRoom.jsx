import { useEffect, useMemo, useRef, useState } from 'react';
import '@livekit/components-styles';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useChat,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useTracks,
} from '@livekit/components-react';
import { ConnectionState, Track } from 'livekit-client';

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
      title={isPinned ? 'Kichraytirish' : 'Kattalashtirish (Pin)'}
    >
      {hasVideo ? (
        <VideoTrack trackRef={trackRef} />
      ) : (
        <div className="um-av">{initials(participant.name || participant.identity)}</div>
      )}
      <div className="um-tile-bar">
        <span className="um-tile-name">{label}</span>
        {micMuted && <span className="um-badge" title="Mikrofon o‘chiq">🔇</span>}
      </div>
    </div>
  );
}

function ActiveStage({ roomId, onLeave }) {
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

  const [panel, setPanel] = useState(''); /* '', 'chat', 'people' */
  const [pinnedKey, setPinnedKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState('');
  const [unread, setUnread] = useState(0);
  const seenCountRef = useRef(0);
  const feedRef = useRef(null);

  const [friends, setFriends] = useState([]);
  const [invited, setInvited] = useState({});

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
    if (panel !== 'people') return;
    const U = window.Ufq;
    if (U && U.friends && U.friends.hub) {
      U.friends.hub().then((d) => setFriends((d && d.friends) || [])).catch(() => {});
    }
  }, [panel]);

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
    const U = window.Ufq;
    if (!U) return;
    setInvited((prev) => ({ ...prev, [nick]: true }));
    U.rest('/rest/v1/rpc/livechat_invite', {
      method: 'POST',
      body: JSON.stringify({ p_code: roomId, p_username: nick }),
    }).then((r) => {
      if (r && r.error) setInvited((prev) => ({ ...prev, [nick]: false }));
    }).catch(() => setInvited((prev) => ({ ...prev, [nick]: false })));
  }

  return (
    <div className="um-stage">
      <div className="um-top">
        <div className="um-top-left">
          <span className="um-top-title">UFQ Meet</span>
          <button type="button" className="um-pill" onClick={copyLink} title="Taklif havolasini nusxalash">
            {copied ? '✓ Nusxalandi!' : `🔗 ${roomId} · Linkni nusxalash`}
          </button>
          {connectionState === ConnectionState.Reconnecting && (
            <span className="um-pill reconn">Qayta ulanilmoqda…</span>
          )}
        </div>
        <button type="button" className="um-pill" onClick={() => setPanel(panel === 'people' ? '' : 'people')}>
          👥 {participants.length} ishtirokchi
        </button>
      </div>

      <div className="um-body">
        <div className="um-grid-wrap">
          <div className="um-grid" data-n={String(tiles.length)} data-pinned={pinnedKey ? '1' : '0'}>
            {tiles.map((item) => (
              <ParticipantTile
                key={item.key}
                item={item}
                isPinned={pinnedKey === item.key}
                onPin={() => setPinnedKey((k) => (k === item.key ? '' : item.key))}
              />
            ))}
          </div>
        </div>

        {panel && (
          <aside className="um-panel">
            <div className="um-panel-head">
              <b>{panel === 'chat' ? 'Jonli chat' : `Ishtirokchilar (${participants.length})`}</b>
              <button type="button" className="um-btn glass" style={{ minHeight: 34, padding: '0 12px' }} onClick={() => setPanel('')}>
                ✕
              </button>
            </div>

            {panel === 'chat' ? (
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
            ) : (
              <div className="um-plist">
                <button type="button" className="um-btn glass" style={{ width: '100%' }} onClick={copyLink}>
                  {copied ? 'Nusxalandi! ✓' : '🔗 Taklif havolasini nusxalash'}
                </button>
                {participants.map((p) => (
                  <div key={p.identity} className="um-person">
                    <div className="um-av">{initials(p.name || p.identity)}</div>
                    <div className="um-person-meta">
                      <b>{(p.name || p.identity) + (p.identity === localParticipant?.identity ? ' (Siz)' : '')}</b>
                      <span>
                        {p.isMicrophoneEnabled ? 'Mikrofon yoniq' : 'Ovoz o‘chiq'}
                        {p.isCameraEnabled ? ' · Kamera yoniq' : ''}
                      </span>
                    </div>
                  </div>
                ))}

                {friends.length > 0 && (
                  <>
                    <b style={{ fontSize: 13, color: '#F6DDB0', marginTop: 10 }}>Do‘stlarni chaqirish</b>
                    {friends.map((f) => (
                      <div key={f.nick} className="um-person">
                        <div className="um-av">{initials(f.nick)}</div>
                        <div className="um-person-meta">
                          <b>{f.nick}</b>
                          <span>{f.online ? '🟢 Online' : 'Offline'}</span>
                        </div>
                        <button
                          type="button"
                          className="um-btn red"
                          style={{ minHeight: 32, padding: '0 12px', fontSize: 12 }}
                          disabled={!!invited[f.nick]}
                          onClick={() => inviteFriend(f.nick)}
                        >
                          {invited[f.nick] ? 'Yuborildi ✓' : 'Chaqirish'}
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      <div className="um-bar-wrap">
        <div className="um-bar">
          <button
            type="button"
            className={`um-ctrl${micOn ? '' : ' off'}`}
            onClick={() => localParticipant?.setMicrophoneEnabled(!micOn)}
            title="Mikrofon"
            aria-label="Toggle microphone"
          >
            {micOn ? '🎙️' : '🔇'}
          </button>
          <button
            type="button"
            className={`um-ctrl${camOn ? '' : ' off'}`}
            onClick={() => localParticipant?.setCameraEnabled(!camOn)}
            title="Kamera"
            aria-label="Toggle camera"
          >
            {camOn ? '📹' : '📷'}
          </button>
          <button
            type="button"
            className="um-ctrl"
            aria-pressed={scrOn ? 'true' : 'false'}
            onClick={() => localParticipant?.setScreenShareEnabled(!scrOn)}
            title="Ekran ulashish"
            aria-label="Toggle screen share"
          >
            🖥️
          </button>
          <button
            type="button"
            className="um-ctrl"
            aria-pressed={panel === 'chat' ? 'true' : 'false'}
            onClick={() => setPanel(panel === 'chat' ? '' : 'chat')}
            title="Jonli chat"
            aria-label="Toggle chat"
          >
            💬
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
            👥
          </button>
          <button
            type="button"
            className="um-ctrl"
            onClick={copyLink}
            title="Linkni nusxalash"
            aria-label="Copy invite link"
          >
            {copied ? '✓' : '🔗'}
          </button>
          <button type="button" className="um-ctrl hang" onClick={onLeave} aria-label="Leave call">
            📞 Chiqish
          </button>
        </div>
      </div>

      <RoomAudioRenderer />
    </div>
  );
}

export default function MeetingRoom({ roomId, token, serverUrl, initialAudio, initialVideo, onLeave }) {
  return (
    <LiveKitRoom
      token={token}
      serverUrl={serverUrl}
      connect={true}
      audio={initialAudio}
      video={initialVideo}
      onDisconnected={onLeave}
    >
      <ActiveStage roomId={roomId} onLeave={onLeave} />
    </LiveKitRoom>
  );
}
