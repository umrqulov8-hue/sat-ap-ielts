/* UFQ Motivation & Gamification helper (F20, F23, F24, F26)
   Exposes window.UfqMotivate */
(function () {
  'use strict';

  var JSPDF_SRC = '/dc/vendor/jspdf.umd.min.js';
  var jspdfPromise = null;

  function motionOff() {
    if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return true;
    }
    try {
      var s = JSON.parse(localStorage.getItem('ufq_settings') || 'null');
      return !!(s && s.motion);
    } catch (e) {
      return false;
    }
  }

  function levelForXp(totalXp) {
    var xp = Math.max(0, Number(totalXp) || 0);
    return Math.max(1, Math.floor(Math.sqrt(xp / 25)) + 1);
  }

  function levelBounds(level) {
    var lvl = Math.max(1, Number(level) || 1);
    var curMin = 25 * (lvl - 1) * (lvl - 1);
    var nextMin = 25 * lvl * lvl;
    return { level: lvl, curMin: curMin, nextMin: nextMin };
  }

  function showLevelUpToast(newLevel, totalXp) {
    if (typeof document === 'undefined' || !document.body) return;
    var skipMotion = motionOff();
    var el = document.createElement('div');
    el.setAttribute('role', 'status');
    el.style.cssText =
      'position:fixed;left:50%;bottom:28px;z-index:2147483001;max-width:min(92vw,420px);' +
      'padding:14px 22px;border-radius:18px;background:#003049;color:#FFFFFF;' +
      'border:2px solid #F6DDB0;box-shadow:0 16px 40px rgba(0,48,73,.32);' +
      'display:flex;align-items:center;gap:14px;font-family:"Inter Tight",system-ui,sans-serif;' +
      (skipMotion
        ? 'transform:translate(-50%,0);opacity:1;'
        : 'transform:translate(-50%,16px);opacity:0;transition:opacity .28s cubic-bezier(.16,1,.3,1),transform .28s cubic-bezier(.16,1,.3,1);');

    var badge = document.createElement('span');
    badge.textContent = 'LV ' + newLevel;
    badge.style.cssText =
      'flex:none;padding:6px 10px;border-radius:999px;background:#C1121F;color:#FFFFFF;' +
      'font:700 12px/1 "Inter Tight",system-ui,sans-serif;letter-spacing:.06em';

    var textWrap = document.createElement('div');
    var title = document.createElement('div');
    title.textContent = 'Level up! You reached Level ' + newLevel;
    title.style.cssText = 'font:700 14px/1.3 "Inter Tight",system-ui,sans-serif;color:#F6DDB0';
    var sub = document.createElement('div');
    sub.textContent = (Number(totalXp) || 0) + ' total XP';
    sub.style.cssText = 'font:500 12px/1.3 "Inter Tight",system-ui,sans-serif;color:rgba(255,255,255,.82);margin-top:2px';
    textWrap.appendChild(title);
    textWrap.appendChild(sub);

    el.appendChild(badge);
    el.appendChild(textWrap);
    document.body.appendChild(el);

    if (!skipMotion) {
      requestAnimationFrame(function () {
        el.style.opacity = '1';
        el.style.transform = 'translate(-50%,0)';
      });
    }
    setTimeout(function () {
      if (skipMotion) {
        el.remove();
      } else {
        el.style.opacity = '0';
        el.style.transform = 'translate(-50%,8px)';
        setTimeout(function () { el.remove(); }, 300);
      }
    }, 4600);
  }

  function award(kind, ref) {
    var U = window.Ufq;
    if (!U || !U.rest || (U.isSignedIn && !U.isSignedIn())) {
      return Promise.resolve({ awarded: false, amount: 0, total_xp: 0, level: 1, skipped: true });
    }
    return U.rest('/rest/v1/rpc/xp_award', {
      method: 'POST',
      body: JSON.stringify({ p_kind: String(kind || ''), p_ref: ref ? String(ref) : '' })
    }).then(function (res) {
      if (!res || typeof res !== 'object') return { awarded: false, amount: 0, total_xp: 0, level: 1 };
      var totalXp = Number(res.total_xp) || 0;
      var amount = Number(res.amount) || 0;
      var newLvl = Number(res.level) || levelForXp(totalXp);
      if (res.awarded && amount > 0) {
        var prevTotal = Math.max(0, totalXp - amount);
        var prevLvl = levelForXp(prevTotal);
        if (newLvl > prevLvl) {
          showLevelUpToast(newLvl, totalXp);
        }
      }
      return res;
    }).catch(function () {
      return { awarded: false, amount: 0, total_xp: 0, level: 1, missing: true };
    });
  }

  function wrapLines(ctx, text, maxWidth) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    var lines = [];
    var cur = '';
    for (var i = 0; i < words.length; i++) {
      var test = cur ? cur + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = words[i];
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function drawShareCanvas(opts) {
    var title = String((opts && opts.title) || 'UFQ MILESTONE');
    var metric = String((opts && opts.metric) || '');
    var subtitle = String((opts && opts.subtitle) || '');
    var name = String((opts && opts.name) || '');

    var canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    var ctx = canvas.getContext('2d');

    // Flat UFQ navy background
    ctx.fillStyle = '#003049';
    ctx.fillRect(0, 0, 1080, 1350);

    // Top crimson bar
    ctx.fillStyle = '#C1121F';
    ctx.fillRect(0, 0, 1080, 28);

    // Cream geometric block accent (bottom-right)
    ctx.fillStyle = '#F6DDB0';
    ctx.fillRect(88, 1140, 904, 4);

    // Brand wordmark
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'italic 64px Georgia, "Times New Roman", serif';
    ctx.fillText('Ufq.', 88, 148);

    // Tag pill on top right
    ctx.fillStyle = '#F6DDB0';
    ctx.font = '700 22px "Inter Tight", "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('DIGITAL SAT PREP', 992, 138);
    ctx.textAlign = 'left';

    // Divider under header
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(88, 194, 904, 2);

    // Title cap
    ctx.fillStyle = '#F6DDB0';
    ctx.font = '700 28px "Inter Tight", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(title.toUpperCase(), 88, 340);

    // Huge metric
    ctx.fillStyle = '#FFFFFF';
    var metricFontSize = metric.length > 10 ? 112 : metric.length > 6 ? 148 : 188;
    ctx.font = '700 ' + metricFontSize + 'px Georgia, "Times New Roman", serif';
    var metricLines = wrapLines(ctx, metric, 904);
    var y = 340 + metricFontSize + 24;
    for (var i = 0; i < metricLines.length && i < 3; i++) {
      ctx.fillText(metricLines[i], 88, y);
      y += metricFontSize + 10;
    }

    // Crimson accent bar under metric
    ctx.fillStyle = '#C1121F';
    ctx.fillRect(88, y + 12, 140, 10);

    // Subtitle
    if (subtitle) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '500 38px "Inter Tight", "Helvetica Neue", Arial, sans-serif';
      var subLines = wrapLines(ctx, subtitle, 880);
      var sy = y + 92;
      for (var j = 0; j < subLines.length && j < 4; j++) {
        ctx.fillText(subLines[j], 88, sy);
        sy += 54;
      }
    }

    // Name badge if provided
    if (name) {
      ctx.fillStyle = '#F6DDB0';
      ctx.fillRect(88, 1020, 12, 56);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 34px "Inter Tight", "Helvetica Neue", Arial, sans-serif';
      ctx.fillText(name, 120, 1060);
    }

    // Footer
    ctx.fillStyle = '#F6DDB0';
    ctx.font = '600 24px "Inter Tight", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('satap.vercel.app', 88, 1220);

    return canvas;
  }

  function triggerDownload(url, filename) {
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 100);
  }

  function openShareModal(blob, url, opts) {
    if (typeof document === 'undefined' || !document.body) return;
    var existing = document.getElementById('ufq-share-modal');
    if (existing) existing.remove();

    var file = typeof File !== 'undefined' ? new File([blob], 'ufq-milestone.png', { type: 'image/png' }) : null;
    var canNativeShare = !!(file && navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] })));

    var backdrop = document.createElement('div');
    backdrop.id = 'ufq-share-modal';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.style.cssText =
      'position:fixed;inset:0;z-index:2147483002;background:rgba(0,48,73,.65);' +
      'display:flex;align-items:center;justify-content:center;padding:20px;font-family:"Inter Tight",system-ui,sans-serif';

    var box = document.createElement('div');
    box.style.cssText =
      'background:#FFFFFF;color:#003049;border-radius:24px;padding:22px;max-width:420px;width:100%;' +
      'display:flex;flex-direction:column;gap:16px;box-shadow:0 24px 64px rgba(0,48,73,.35)';

    var head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:center';
    var hTitle = document.createElement('strong');
    hTitle.textContent = 'Share card';
    hTitle.style.cssText = 'font-size:18px;font-weight:700';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Close';
    closeBtn.style.cssText =
      'background:#F4F6F8;color:#003049;border:0;border-radius:999px;padding:8px 14px;font:600 13px inherit;cursor:pointer';
    head.appendChild(hTitle);
    head.appendChild(closeBtn);

    var img = document.createElement('img');
    img.src = url;
    img.alt = 'UFQ Share Card';
    img.style.cssText = 'width:100%;aspect-ratio:4/5;border-radius:16px;object-fit:cover;background:#003049';

    var actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap';

    if (canNativeShare) {
      var shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.textContent = 'Share';
      shareBtn.style.cssText =
        'flex:1;min-height:46px;border-radius:999px;border:0;background:#C1121F;color:#FFFFFF;' +
        'font:600 14px "Inter Tight",system-ui,sans-serif;cursor:pointer';
      shareBtn.onclick = function () {
        navigator.share({
          files: [file],
          title: (opts && opts.title) || 'Ufq',
          text: (opts && opts.subtitle) || ''
        }).catch(function () { /* user cancelled */ });
      };
      actions.appendChild(shareBtn);
    }

    var dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.textContent = 'Download';
    dlBtn.style.cssText =
      'flex:1;min-height:46px;border-radius:999px;border:0;background:#003049;color:#FFFFFF;' +
      'font:600 14px "Inter Tight",system-ui,sans-serif;cursor:pointer';
    dlBtn.onclick = function () {
      triggerDownload(url, 'ufq-milestone.png');
    };
    actions.appendChild(dlBtn);

    function cleanup() {
      backdrop.remove();
      try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
    }
    closeBtn.onclick = cleanup;
    backdrop.onclick = function (e) { if (e.target === backdrop) cleanup(); };

    box.appendChild(head);
    box.appendChild(img);
    box.appendChild(actions);
    backdrop.appendChild(box);
    document.body.appendChild(backdrop);
  }

  function shareCardPng(opts) {
    var canvas = drawShareCanvas(opts || {});
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) return reject(new Error('Could not generate image'));
        var url = URL.createObjectURL(blob);
        openShareModal(blob, url, opts || {});
        resolve(blob);
      }, 'image/png');
    });
  }

  function loadJsPdf() {
    if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
    if (jspdfPromise) return jspdfPromise;
    jspdfPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = JSPDF_SRC;
      s.async = true;
      s.onload = function () {
        if (window.jspdf && window.jspdf.jsPDF) resolve(window.jspdf.jsPDF);
        else reject(new Error('jsPDF failed to initialize'));
      };
      s.onerror = function () { reject(new Error('Failed to load jsPDF')); };
      document.head.appendChild(s);
    });
    return jspdfPromise;
  }

  function certificatePdf(opts) {
    var data = opts || {};
    var name = String(data.name || 'Student');
    var milestone = String(data.milestone || 'Achievement');
    var code = String(data.code || 'UFQ');
    var date = data.date ? String(data.date) : new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    var verifyUrl = 'https://satap.vercel.app/verify/' + encodeURIComponent(code);

    return loadJsPdf().then(function (jsPDF) {
      var doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
      var w = doc.internal.pageSize.getWidth();
      var h = doc.internal.pageSize.getHeight();

      // Cream/white background & navy border
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, w, h, 'F');

      doc.setDrawColor(0, 48, 73);
      doc.setLineWidth(6);
      doc.rect(28, 28, w - 56, h - 56);

      doc.setDrawColor(246, 221, 176);
      doc.setLineWidth(2);
      doc.rect(38, 38, w - 76, h - 76);

      // Top crimson accent
      doc.setFillColor(193, 18, 31);
      doc.rect(w / 2 - 48, 66, 96, 5, 'F');

      // Brand
      doc.setTextColor(0, 48, 73);
      doc.setFont('times', 'italic');
      doc.setFontSize(34);
      doc.text('Ufq.', w / 2, 112, { align: 'center' });

      // Title
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(193, 18, 31);
      doc.text('CERTIFICATE OF ACHIEVEMENT', w / 2, 152, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(14);
      doc.setTextColor(90, 110, 125);
      doc.text('This certifies that', w / 2, 206, { align: 'center' });

      // Recipient Name
      doc.setFont('times', 'normal');
      doc.setFontSize(40);
      doc.setTextColor(0, 48, 73);
      doc.text(name, w / 2, 260, { align: 'center' });

      doc.setDrawColor(0, 48, 73);
      doc.setLineWidth(0.8);
      doc.line(w / 2 - 160, 276, w / 2 + 160, 276);

      // Milestone
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(14);
      doc.setTextColor(90, 110, 125);
      doc.text('has successfully achieved', w / 2, 316, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(22);
      doc.setTextColor(0, 48, 73);
      doc.text(milestone, w / 2, 354, { align: 'center' });

      // Date & Verification
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(12);
      doc.setTextColor(90, 110, 125);
      doc.text('Issued on ' + date, w / 2, 418, { align: 'center' });

      doc.setFontSize(10);
      doc.setTextColor(0, 48, 73);
      doc.text('Verification code: ' + code, w / 2, 492, { align: 'center' });
      doc.text('Verify at: ' + verifyUrl, w / 2, 510, { align: 'center' });

      doc.save('Ufq-Certificate-' + code.replace(/[^a-zA-Z0-9_-]/g, '') + '.pdf');
      return doc;
    });
  }

  function getDeviceHash() {
    try {
      var k = 'ufq_dev_id';
      var id = localStorage.getItem(k);
      if (!id) {
        id = Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem(k, id);
      }
      return id;
    } catch (e) {
      return '';
    }
  }

  function checkReferralOnLoad() {
    try {
      var params = new URLSearchParams(window.location.search || '');
      var refParam = (params.get('ref') || '').trim();
      if (refParam) {
        localStorage.setItem('ufq_ref_code', refParam.slice(0, 64));
      }
    } catch (e) { /* ignore */ }

    var savedCode = '';
    try {
      savedCode = (localStorage.getItem('ufq_ref_code') || '').trim();
    } catch (e) {
      savedCode = '';
    }
    if (!savedCode) return Promise.resolve({ ok: false, reason: 'none' });

    var U = window.Ufq;
    if (!U || !U.isSignedIn || !U.isSignedIn() || !U.user || !U.user()) {
      return Promise.resolve({ ok: false, reason: 'signed_out' });
    }
    var me = U.user();
    return U.rest('/rest/v1/practice_tests?select=id&user_id=eq.' + encodeURIComponent(me.id) + '&total=gte.1&limit=1')
      .then(function (rows) {
        if (!Array.isArray(rows) || rows.length === 0) {
          return { ok: false, reason: 'needs_practice' };
        }
        return U.rest('/rest/v1/rpc/claim_referral', {
          method: 'POST',
          body: JSON.stringify({ p_code: savedCode, p_device_hash: getDeviceHash() })
        }).then(function (res) {
          if (res && (res.ok || res.reason === 'already_claimed' || res.reason === 'invalid_code')) {
            try { localStorage.removeItem('ufq_ref_code'); } catch (e) { /* ignore */ }
          }
          if (res && res.ok && U.toast) {
            U.toast('Referral claimed! +100 XP awarded.', 'ok');
          }
          return res || { ok: false };
        });
      })
      .catch(function () {
        return { ok: false, reason: 'error' };
      });
  }

  window.UfqMotivate = {
    award: award,
    shareCardPng: shareCardPng,
    certificatePdf: certificatePdf,
    checkReferralOnLoad: checkReferralOnLoad,
    levelForXp: levelForXp,
    levelBounds: levelBounds
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { checkReferralOnLoad(); });
    } else {
      checkReferralOnLoad();
    }
  }
})();
