/* UFQ Winter Snowfall — inspired by snowy.aauburn.com (60fps canvas snow, cursor sweep, bottom drift, exam-safe). */
(function () {
  'use strict';
  if (window.__ufqSnowInit) return;
  window.__ufqSnowInit = true;

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;

  var path = location.pathname || '';
  var isExam = /^\/(practice\/session|mock-test|games\/(speed|survival|duel))/.test(path);
  if (isExam) return;

  var KEY = 'ufq_snow_off';
  var off = false;
  try { off = localStorage.getItem(KEY) === '1'; } catch (e) { /* ignore */ }

  var canvas = document.createElement('canvas');
  canvas.id = 'ufq-snow';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:8900;transition:opacity .4s ease';
  canvas.style.opacity = off ? '0' : '1';
  document.body.appendChild(canvas);

  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var W = 0, H = 0, dpr = 1;
  var flakes = [];
  var driftCols = 72;
  var drift = new Float32Array(driftCols);
  var mouse = { x: -9999, y: -9999, vx: 0, vy: 0, active: false };
  var raf = 0, t = 0;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var target = Math.min(110, Math.max(42, Math.floor((W * H) / 16000)));
    while (flakes.length < target) flakes.push(makeFlake(true));
    if (flakes.length > target) flakes.length = target;
  }

  function makeFlake(randomY) {
    var layer = Math.random();
    return {
      x: Math.random() * (W || 1200),
      y: randomY ? Math.random() * (H || 800) : -10 - Math.random() * 40,
      r: 1.1 + layer * 2.6,
      vy: 0.45 + layer * 1.15,
      vx: (Math.random() - 0.5) * 0.35,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.32 + layer * 0.55,
      ix: 0,
      iy: 0
    };
  }

  window.addEventListener('pointermove', function (e) {
    if (off) return;
    if (mouse.active) {
      mouse.vx = Math.max(-18, Math.min(18, e.clientX - mouse.x));
      mouse.vy = Math.max(-18, Math.min(18, e.clientY - mouse.y));
    }
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;

    /* Sweep bottom snow drift when cursor passes near the bottom */
    if (H - mouse.y < 42) {
      var col = Math.floor((mouse.x / Math.max(1, W)) * driftCols);
      for (var c = Math.max(0, col - 3); c <= Math.min(driftCols - 1, col + 3); c++) {
        drift[c] *= 0.55;
      }
    }
  }, { passive: true });

  window.addEventListener('resize', resize);
  resize();

  function step() {
    if (off || document.hidden) { raf = 0; return; }
    t += 0.012;
    ctx.clearRect(0, 0, W, H);

    var wind = Math.sin(t * 0.7) * 0.28;
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      /* Cursor swirl impulse */
      if (mouse.active) {
        var dx = f.x - mouse.x;
        var dy = f.y - mouse.y;
        var dist2 = dx * dx + dy * dy;
        if (dist2 < 6400 && dist2 > 1) {
          var dist = Math.sqrt(dist2);
          var force = (1 - dist / 80) * 1.4;
          f.ix += (dx / dist) * force + mouse.vx * 0.04;
          f.iy += (dy / dist) * force * 0.5 + mouse.vy * 0.03;
        }
      }

      f.ix *= 0.92;
      f.iy *= 0.92;
      f.x += f.vx + wind + Math.sin(t * 1.8 + f.phase) * 0.32 + f.ix;
      f.y += f.vy + f.iy;

      if (f.x > W + 12) f.x = -12;
      else if (f.x < -12) f.x = W + 12;

      if (f.y > H - 4) {
        var col = Math.max(0, Math.min(driftCols - 1, Math.floor((f.x / Math.max(1, W)) * driftCols)));
        if (drift[col] < 16) drift[col] += 0.35;
        flakes[i] = makeFlake(false);
        continue;
      }

      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, ' + f.alpha.toFixed(2) + ')';
      ctx.fill();
    }

    /* Soft bottom snow drift */
    ctx.beginPath();
    ctx.moveTo(0, H);
    var stepW = W / (driftCols - 1);
    for (var j = 0; j < driftCols; j++) {
      var h = drift[j];
      ctx.lineTo(j * stepW, H - h);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fill();

    mouse.vx *= 0.8;
    mouse.vy *= 0.8;
    raf = requestAnimationFrame(step);
  }

  /* Subtle Winter Toggle Pill (bottom-left) */
  var toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.setAttribute('aria-label', 'Toggle winter snow');
  toggle.title = 'Qor yog‘ishini yoqish / o‘chirish';
  toggle.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:8901;width:38px;height:38px;border-radius:50%;border:1px solid rgba(0,48,73,.14);background:rgba(255,255,255,.82);color:#003049;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 8px 20px -8px rgba(0,48,73,.35);display:grid;place-items:center;cursor:pointer;transition:transform .2s,opacity .2s';
  toggle.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07"/></svg>';
  toggle.style.opacity = off ? '0.5' : '0.92';
  toggle.onclick = function () {
    off = !off;
    try { localStorage.setItem(KEY, off ? '1' : '0'); } catch (e) { /* ignore */ }
    canvas.style.opacity = off ? '0' : '1';
    toggle.style.opacity = off ? '0.5' : '0.92';
    if (!off && !raf) raf = requestAnimationFrame(step);
  };
  document.body.appendChild(toggle);

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && !off && !raf) raf = requestAnimationFrame(step);
  });

  if (!off) raf = requestAnimationFrame(step);
})();
