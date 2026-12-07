import { useEffect, useRef, useState } from 'react';
import { CamIcon, CamOffIcon, CheckIcon, LinkIcon, MicIcon, MicOffIcon } from './MeetIcons';
import { explainDeviceError } from './deviceHelp';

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

  useEffect(() => {
    if (initialName && (!name || name === 'Student')) {
      setName(initialName);
    }
  }, [initialName]);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicOn(false);
      setCamOn(false);
      setPermWarn('Brauzeringiz kamera/mikrofon API sini qo‘llab-quvvatlamaydi (HTTPS talab qilinadi).');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ audio: true, video: { width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const videoTracks = stream.getVideoTracks();
        const audioTracks = stream.getAudioTracks();
        setHasCam(videoTracks.length > 0);
        setCamOn(videoTracks.length > 0);
        setMicOn(audioTracks.length > 0);
        if (videoRef.current && videoTracks.length > 0) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        if (!active) return;
        navigator.mediaDevices
          .getUserMedia({ audio: true, video: false })
          .then((audioStream) => {
            if (!active) {
              audioStream.getTracks().forEach((t) => t.stop());
              return;
            }
            streamRef.current = audioStream;
            setHasCam(false);
            setCamOn(false);
            setMicOn(audioStream.getAudioTracks().length > 0);
            setPermWarn('Kamera topilmadi yoki ruxsat berilmadi — ovoz va chat bilan qo‘shilishingiz mumkin.');
          })
          .catch(() => {
            if (!active) return;
            setHasCam(false);
            setCamOn(false);
            setMicOn(false);
            setPermWarn('Kamera va mikrofonga ruxsat berilmadi. Xonaga chat va tinglash rejimida kirishingiz mumkin.');
          });
      });

    return () => {
      active = false;
      mounted.current = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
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
      const got = await navigator.mediaDevices.getUserMedia(kind === 'audio' ? { audio: true } : { video: true });
      if (!mounted.current) {
        got.getTracks().forEach((t) => t.stop());
        return;
      }
      if (!streamRef.current) streamRef.current = new MediaStream();
      got.getTracks().forEach((t) => streamRef.current.addTrack(t));
      if (kind === 'audio') setMicOn(true);
      else {
        setHasCam(true);
        setCamOn(true);
        if (videoRef.current) videoRef.current.srcObject = streamRef.current;
      }
    } catch (err) {
      setPermWarn(explainDeviceError(err, kind));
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
    tracks.forEach((t) => { t.enabled = next; });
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
            <span>{micOn ? 'Mikrofon' : 'O‘chiq'}</span>
          </button>
          <button type="button" className={`um-btn ${camOn && hasCam ? 'glass' : 'red'}`} onClick={() => toggle('video')}>
            {camOn && hasCam ? <CamIcon size={17} /> : <CamOffIcon size={17} />}
            <span>{camOn && hasCam ? 'Kamera' : 'O‘chiq'}</span>
          </button>
        </div>
      </div>

      <form className="um-pre-info" onSubmit={handleJoin}>
        <span className="cap" style={{ color: '#669BBC' }}>UFQ Meet · Pre-Join Lobby</span>
        <h2>Xonaga kirishga tayyormisiz?</h2>

        <div className="um-codechip">
          <span>Xona: {roomId}</span>
          <button type="button" className="um-btn glass" style={{ minHeight: 34, padding: '0 12px', fontSize: 12.5 }} onClick={copyInvite}>
            {copied ? <CheckIcon size={15} /> : <LinkIcon size={15} />}
            <span>{copied ? 'Nusxalandi' : 'Linkni nusxalash'}</span>
          </button>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5, color: 'rgba(255,255,255,.8)' }}>
          <span>Ismingiz (Display name)</span>
          <input
            className="um-inp"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ismingizni kiriting…"
            maxLength={48}
            required
          />
        </label>

        {permWarn && <div className="um-warn">{permWarn}</div>}
        {error && <div className="um-warn">{error}</div>}

        <div className="um-row">
          <button type="submit" className="um-btn red" disabled={joining}>
            {joining ? 'Ulanilmoqda…' : 'Qo‘shilish'}
          </button>
          <button type="button" className="um-btn glass" onClick={onBack} disabled={joining}>
            Orqaga
          </button>
        </div>
      </form>
    </section>
  );
}
