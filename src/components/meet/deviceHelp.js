/* What to tell the person when the browser refuses the microphone, camera or screen. */

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);
const isWindows = /Windows/.test(ua);
const isMac = /Macintosh/.test(ua) && !isIOS;
/* browsers built into other apps often block calls */
export const inAppBrowser = /Telegram|Instagram|FBAN|FBAV|Line\/|; wv\)/.test(ua);

/* the site's chosen language; without it everything stays English */
export const t = (text) => (typeof window !== 'undefined' && window.Ufq?.t ? window.Ufq.t(text) : text);

export function screenShareSupported() {
  return !!navigator.mediaDevices?.getDisplayMedia;
}

const NAMES = { audio: 'Microphone', video: 'Camera', screen: 'Screen sharing' };

/* the steps for this device, in the order they are pressed */
export function allowSteps(kind) {
  const what = kind === 'audio' ? 'Microphone' : 'Camera';
  if (inAppBrowser) return [t('This is a browser inside another app.'), t('Open the link in Safari or Chrome.')];
  if (isIOS) return [t('Press the menu in the address bar → Website Settings.'), `${t(what)} → ${t('Allow')}`, `${t('If it is not there: iPhone Settings → Apps → Safari')} → ${t(what)}`, t('Come back and press the button again.')];
  if (isAndroid) return [t('Press the icon next to the address → Permissions.'), `${t(what)} → ${t('Allow')}`, t('Allow it for the browser in the phone settings too.'), t('Come back and press the button again.')];
  const steps = [t('Press the icon to the left of the address.'), `${t(what)} → ${t('Allow')}`];
  if (isWindows) steps.push(`${t('Windows: Settings → Privacy & security')} → ${t(what)}`);
  if (isMac) steps.push(`${t('Mac: System Settings → Privacy & Security')} → ${t(what)}`);
  steps.push(t('Come back and press the button again.'));
  return steps;
}

export function isBlocked(err) {
  const name = err?.name || '';
  return name === 'NotAllowedError' || name === 'SecurityError' || /permission|denied/i.test(err?.message || '');
}

/* kind: 'audio' | 'video' | 'screen' */
export function explainDeviceError(err, kind) {
  const name = err?.name || '';
  const label = t(NAMES[kind]);
  if (kind === 'screen') {
    if (!screenShareSupported()) {
      return isIOS || isAndroid
        ? t('Phone and tablet browsers do not allow screen sharing. Share your screen from a computer.')
        : t('This browser cannot share the screen. Open the site in a recent Chrome, Edge or Safari.');
    }
    if (/system/i.test(err?.message || '')) return t('Your computer does not let the browser record the screen. Mac: System Settings → Privacy & Security → Screen Recording → turn the browser on and reopen it.');
    if (name === 'NotAllowedError' || name === 'AbortError') return t('Screen sharing was cancelled or not allowed.');
    return t('Could not share the screen. Please try again.');
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return `${label}: ${t('does not work in this browser. Open the site in Safari or Chrome.')}`;
  }
  if (isBlocked(err)) return `${label}: ${t('access is blocked.')} ${allowSteps(kind).join(' ')}`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `${label}: ${t('not found. Check that the device is connected.')}`;
  if (name === 'NotReadableError' || name === 'AbortError') return `${label}: ${t('another app is using it. Close that app and try again.')}`;
  return `${label}: ${t('could not be turned on. Please try again.')}`;
}
