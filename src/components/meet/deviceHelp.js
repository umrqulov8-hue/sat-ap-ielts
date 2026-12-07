/* What to tell the person when the browser refuses the microphone, camera or screen. */

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);
/* browsers built into other apps often block calls */
const inAppBrowser = /Telegram|Instagram|FBAN|FBAV|Line\/|; wv\)/.test(ua);

export function screenShareSupported() {
  return !!navigator.mediaDevices?.getDisplayMedia;
}

const NAMES = { audio: 'Mikrofon', video: 'Kamera', screen: 'Ekran ulashish' };

function howToAllow(kind) {
  const what = kind === 'audio' ? 'Microphone' : 'Camera';
  if (inAppBrowser) return 'Bu ilova ichidagi brauzer. Havolani Safari yoki Chrome’da oching.';
  if (isIOS) return `Safari: manzil qatoridagi menyu → Website Settings → ${what} → Allow. Bo‘lmasa: iPhone Settings → Apps → Safari → ${what}. So‘ng sahifani yangilang.`;
  if (isAndroid) return `Manzil yonidagi belgi → Permissions → ${what} → Allow. Telefon sozlamalarida brauzerga ham ruxsat bering, so‘ng tugmani qayta bosing.`;
  return `Manzil yonidagi belgi → ${what} → Allow, so‘ng tugmani qayta bosing. Windows’da: Settings → Privacy → ${what}.`;
}

/* kind: 'audio' | 'video' | 'screen' */
export function explainDeviceError(err, kind) {
  const name = err?.name || '';
  const label = NAMES[kind];
  if (kind === 'screen') {
    if (!screenShareSupported()) {
      return isIOS || isAndroid
        ? 'Telefon va planshet brauzerlari ekran ulashishga ruxsat bermaydi. Ekranni kompyuterdan ulashing.'
        : 'Bu brauzer ekran ulashishni qo‘llamaydi. Chrome, Edge yoki Safari’ning yangi versiyasida oching.';
    }
    if (/system/i.test(err?.message || '')) return 'Kompyuter brauzerga ekranni yozishga ruxsat bermayapti. Mac: System Settings → Privacy & Security → Screen Recording → brauzerni yoqing va uni qayta oching.';
    if (name === 'NotAllowedError' || name === 'AbortError') return 'Ekran ulashish bekor qilindi yoki ruxsat berilmadi.';
    return 'Ekran ulashib bo‘lmadi. Qayta urinib ko‘ring.';
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return `${label} bu brauzerda ishlamaydi. Saytni Safari yoki Chrome’da oching.`;
  }
  if (name === 'NotAllowedError' || name === 'SecurityError' || /permission|denied/i.test(err?.message || '')) {
    return `${label}ga ruxsat berilmagan. ${howToAllow(kind)}`;
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `${label} topilmadi. Qurilma ulanganini tekshiring.`;
  if (name === 'NotReadableError' || name === 'AbortError') return `${label}ni boshqa dastur band qilib turibdi. Uni yopib, qayta urinib ko‘ring.`;
  return `${label}ni yoqib bo‘lmadi. Qayta urinib ko‘ring.`;
}
