import { useEffect, useRef, useState } from 'react';
import { CamIcon, CamOffIcon, CheckIcon, LinkIcon, MicIcon, MicOffIcon } from './MeetIcons';
import { allowSteps, explainDeviceError, isBlocked, t } from './deviceHelp';

function initials(name) {
  const parts = String(name || 'U').trim().split(/\s+/);
  return ((parts[0] || '')[0] || 'U').toUpperCase() + ((parts[1] || '')[0] || '').toUpperCase();
}

export default function PreJoinLobby({
  roomId,
  initialName,
  joining,
  error,
  onJoin,
  onBack,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const mounted = useRef(true);
  const [name, setName] = useState(initialName || 'Student');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [hasCam, setHasCam] = useState(false);
  const [permWarn, setPermWarn] = useState('');
  const [copied, setCopied] = useState(false);
  /* 'asking' while the browser's own prompt is open, 'blocked' when it refused, '' otherwise */
  const [access, setAccess] = useState('asking');
  const [blockedKind, setBlockedKind] = useState('video');

  useEffect(() => {
    if (initialName && (!name || name === 'Student')) {
      setName(initialName);
    }
  }, [initialName]);

  function stopAll() {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
  }

  function keep(stream) {
    if (!mounted.current) {
      stream.getTracks().forEach((tr) => tr.stop());
      return false;
    }
    if (!streamRef.current) streamRef.current = new MediaStream();
    stream.getTracks().forEach((tr) => streamRef.current.addTrack(tr));
    if (stream.getAudioTracks().length) setMicOn(true);
    if (stream.getVideoTracks().length) {
      setHasCam(true);
      setCamOn(true);
      if (videoRef.current) videoRef.current.srcObject = streamRef.current;
    }
    return true;
  }

  /* asks for both at once; if the camera fails, the microphone alone is still tried */
  async function askAll() {
    setPermWarn('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicOn(false);
      setCamOn(false);
      setAccess('');
      setPermWarn(explainDeviceError(null, 'video'));
      return;
    }
    setAccess('asking');
    stopAll();
    try {
      keep(await navigator.mediaDevices.getUserMedia({ audio: true, video: { width: { ideal: 1280 }, height: { ideal: 720 } } }));
      if (mounted.current) setAccess('');
      return;
    } catch { /* try the microphone by itself */ }
    try {
      if (!keep(await navigator.mediaDevices.getUserMedia({ audio: true, video: false }))) return;
      setHasCam(false);
      setCamOn(false);
      try {
        keep(await navigator.mediaDevices.getUserMedia({ video: true }));
        if (mounted.current) setAccess('');
      } catch (err) {
        if (!mounted.current) return;
        setBlockedKind('video');
        setAccess(isBlocked(err) ? 'blocked' : '');
        if (!isBlocked(err)) setPermWarn(explainDeviceError(err, 'video'));
      }
    } catch (err) {
      if (!mounted.current) return;
      setHasCam(false);
      setCamOn(false);
      setMicOn(false);
      setBlockedKind('audio');
      setAccess(isBlocked(err) ? 'blocked' : '');
      if (!isBlocked(err)) setPermWarn(explainDeviceError(err, 'audio'));
    }
  }

  const askRef = useRef(askAll);
  askRef.current = askAll;
  const accessRef = useRef(access);
  accessRef.current = access;

  useEffect(() => {
    mounted.current = true;
    askRef.current();

    /* allowed later in the browser's settings: pick it up without a reload */
    const again = () => { if (mounted.current && accessRef.current === 'blocked' && !document.hidden) askRef.current(); };
    const watched = [];
    ['camera', 'microphone'].forEach((n) => {
      navigator.permissions?.query({ name: n }).then((st) => {
        if (!mounted.current) return;
        st.onchange = () => { if (st.state === 'granted') again(); };
        watched.push(st);
      }).catch(() => { /* this browser cannot say */ });
    });
    document.addEventListener('visibilitychange', again);

    return () => {
      mounted.current = false;
      watched.forEach((st) => { st.onchange = null; });
      document.removeEventListener('visibilitychange', again);
      stopAll();
    };
  }, []);

  useEffect(() => {
    if (videoRef.current && streamRef.current && camOn && hasCam) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [camOn, hasCam]);

  /* no access yet: pressing the button asks the browser again */
  async function request(kind) {
    setPermWarn('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
      setAccess('asking');
      if (!keep(await navigator.mediaDevices.getUserMedia(kind === 'audio' ? { audio: true } : { video: true }))) return;
      setAccess('');
    } catch (err) {
      if (!mounted.current) return;
      setBlockedKind(kind);
      setAccess(isBlocked(err) ? 'blocked' : '');
      if (!isBlocked(err)) setPermWarn(explainDeviceError(err, kind));
    }
  }

  function toggle(kind) {
    const tracks = (kind === 'audio' ? streamRef.current?.getAudioTracks() : streamRef.current?.getVideoTracks()) || [];
    if (!tracks.length) {
      request(kind);
      return;
    }
    const next = kind === 'audio' ? !micOn : !camOn;
    if (kind === 'audio') setMicOn(next);
    else setCamOn(next);
    tracks.forEach((tr) => { tr.enabled = next; });
  }

  function copyInvite() {
    const link = `${window.location.origin}/meet/${encodeURIComponent(roomId)}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }).catch(() => {
        window.Ufq?.toast?.(link);
      });
    } else {
      window.Ufq?.toast?.(link);
    }
  }

  function handleJoin(e) {
    e.preventDefault();
    const cleanName = name.trim() || 'Student';
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    onJoin({ username: cleanName, audio: micOn, video: camOn && hasCam });
  }

  return (
    <section className="um-pre">
      <div className="um-preview">
        {camOn && hasCam ? (
          <video ref={videoRef} muted autoPlay playsInline />
        ) : (
          <div className="um-av">{initials(name)}</div>
        )}
        <div className="um-pre-ctrls">
          <button type="button" className={`um-btn ${micOn ? 'glass' : 'red'}`} onClick={() => toggle('audio')}>
            {micOn ? <MicIcon size={17} /> : <MicOffIcon size={17} />}
            <span>{micOn ? 'Microphone' : 'Off'}</span>
          </button>
          <button type="button" className={`um-btn ${camOn && hasCam ? 'glass' : 'red'}`} onClick={() => toggle('video')}>
            {camOn && hasCam ? <CamIcon size={17} /> : <CamOffIcon size={17} />}
            <span>{camOn && hasCam ? 'Camera' : 'Off'}</span>
          </button>
        </div>
      </div>

      <form className="um-pre-info" onSubmit={handleJoin}>
        <span className="cap" style={{ color: '#669BBC' }}>UFQ Meet · Pre-Join Lobby</span>
        <h2>Ready to join?</h2>

        <div className="um-codechip">
          <span>Room: {roomId}</span>
          <button type="button" className="um-btn glass" style={{ minHeight: 34, padding: '0 12px', fontSize: 12.5 }} onClick={copyInvite}>
            {copied ? <CheckIcon size={15} /> : <LinkIcon size={15} />}
            <span>{copied ? 'Copied' : 'Copy link'}</span>
          </button>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5, color: 'rgba(255,255,255,.8)' }}>
          <span>Display name</span>
          <input
            className="um-inp"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your name…"
            maxLength={48}
            required
          />
        </label>

        {access === 'asking' && (
          <div className="um-ask" role="status">
            <span className="um-ask-dot" aria-hidden="true" />
            <span>{t('Press “Allow” in your browser’s question about the camera and microphone.')}</span>
          </div>
        )}
        {access === 'blocked' && (
          <div className="um-blocked" role="alert">
            <b>{t(blockedKind === 'audio' ? 'The microphone is blocked' : 'The camera is blocked')}</b>
            <ol>{allowSteps(blockedKind).map((step) => <li key={step}>{step}</li>)}</ol>
            <button type="button" className="um-btn red um-pulse" onClick={askAll}>{t('Allow camera and microphone')}</button>
          </div>
        )}
        {permWarn && <div className="um-warn">{permWarn}</div>}
        {error && <div className="um-warn">{error}</div>}

        <div className="um-row">
          <button type="submit" className="um-btn red" disabled={joining}>
            {joining ? 'Connecting…' : 'Join'}
          </button>
          <button type="button" className="um-btn glass" onClick={onBack} disabled={joining}>
            Back
          </button>
        </div>
      </form>
    </section>
  );
}
