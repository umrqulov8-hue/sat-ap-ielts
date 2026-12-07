/* UFQ Winter Snowfall & Frost — Antigravity-inspired multi-shape crystal snowflakes, flush snow-draped card tops, adaptive corner frost, smooth bottom drift & top-right toggle pill. */
(function () {
  'use strict';
  if (window.__ufqSnowInit) return;
  window.__ufqSnowInit = true;

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;

  var path = location.pathname || '';
  var isExam = /^\/(practice\/session|mock-test|games\/(speed|survival|duel))(\/|$)/i.test(path) || /\/(Practice|MockTest|SpeedRound|Survival|Duel)\.dc\.html$/i.test(path);
  if (isExam) return;

  var KEY = 'ufq_snow_off';
  var off = false;
  try { off = localStorage.getItem(KEY) === '1'; } catch (e) { /* ignore */ }

  var root = document.documentElement;
  if (off) root.classList.add('ufq-snow-off');

  /* ---------------- 1. Styles for Flush Snow Caps, Adaptive Corner Frost & Pill ---------------- */
  var style = document.createElement('style');
  style.id = 'ufq-snow-styles';
  style.textContent = [
    '.ufq-snow-host-rel{position:relative}',
    '@keyframes ufqSnowCapIn{from{opacity:0;transform:translateY(-4px) scaleY(.7)}to{opacity:1;transform:none}}',
    '.ufq-snow-cap{position:absolute;top:0;left:0;right:0;height:13px;pointer-events:none;z-index:4;overflow:hidden;border-radius:inherit;animation:ufqSnowCapIn .7s cubic-bezier(.16,1,.3,1) both;transition:opacity .35s ease,transform .35s ease}',
    '.ufq-snow-cap svg{display:block;width:100%;height:100%}',
    '.ufq-snow-frost{position:absolute;inset:0;pointer-events:none;z-index:3;border-radius:inherit;overflow:hidden;transition:opacity .35s ease;color:rgba(116,166,208,.36);background:radial-gradient(125px 82px at 0% 100%,rgba(165,204,236,.18),transparent 72%),radial-gradient(125px 82px at 100% 100%,rgba(165,204,236,.18),transparent 72%),radial-gradient(110px 70px at 100% 0%,rgba(165,204,236,.10),transparent 72%)}',
    '.ufq-snow-host.ufq-snow-dark .ufq-snow-frost{color:rgba(220,238,255,.5);background:radial-gradient(130px 85px at 0% 100%,rgba(220,238,255,.22),transparent 72%),radial-gradient(130px 85px at 100% 100%,rgba(220,238,255,.22),transparent 72%),radial-gradient(115px 72px at 100% 0%,rgba(220,238,255,.12),transparent 72%)}',
    '.ufq-snow-frost svg{position:absolute;width:128px;height:84px;opacity:.75}',
    '.ufq-snow-frost .ufq-f-bl{left:0;bottom:0}',
    '.ufq-snow-frost .ufq-f-br{right:0;bottom:0;transform:scaleX(-1)}',
    '.ufq-snow-frost .ufq-f-tr{right:0;top:0;transform:scale(-1,-1);opacity:.48}',
    'html.ufq-snow-off .ufq-snow-cap,html.ufq-snow-off .ufq-snow-frost{opacity:0!important;transform:translateY(-3px)}'
  ].join('');
  (document.head || document.documentElement).appendChild(style);

  /* ---------------- 2. Pre-rendered Snowflake Crystal Sprites (4 Distinct Shapes) ---------------- */
  function buildSnowSprite(shapeIndex) {
    var size = 44;
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var g = c.getContext('2d');
    if (!g) return c;

    var cx = size / 2;
    var cy = size / 2;
    var R = 15;

    function strokeShape(strokeColor, lineWidth) {
      g.save();
      g.translate(cx, cy);
      g.strokeStyle = strokeColor;
      g.lineWidth = lineWidth;
      g.lineCap = 'round';
      g.lineJoin = 'round';

      if (shapeIndex === 0) {
        /* Shape 0: Crisp 4-point diamond ice glint (replaces plain round dots) */
        for (var q = 0; q < 2; q++) {
          g.rotate(Math.PI / 2);
          g.beginPath();
          g.moveTo(-R * 0.68, 0);
          g.lineTo(R * 0.68, 0);
          g.stroke();
        }
        g.rotate(Math.PI / 4);
        for (var q2 = 0; q2 < 2; q2++) {
          g.rotate(Math.PI / 2);
          g.beginPath();
          g.moveTo(-R * 0.34, 0);
          g.lineTo(R * 0.34, 0);
          g.stroke();
        }
      } else if (shapeIndex === 1) {
        /* Shape 1: Classic 6-arm dendritic snowflake with double branches */
        for (var i = 0; i < 6; i++) {
          g.rotate(Math.PI / 3);
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(0, -R);
          g.moveTo(0, -R * 0.44);
          g.lineTo(-R * 0.25, -R * 0.64);
          g.moveTo(0, -R * 0.44);
          g.lineTo(R * 0.25, -R * 0.64);
          g.moveTo(0, -R * 0.72);
          g.lineTo(-R * 0.18, -R * 0.88);
          g.moveTo(0, -R * 0.72);
          g.lineTo(R * 0.18, -R * 0.88);
          g.stroke();
        }
      } else if (shapeIndex === 2) {
        /* Shape 2: Hexagonal core + 6 feathered fern arms */
        g.beginPath();
        for (var h = 0; h < 6; h++) {
          var a = (h * Math.PI) / 3;
          var hx = Math.cos(a) * (R * 0.28);
          var hy = Math.sin(a) * (R * 0.28);
          if (h === 0) g.moveTo(hx, hy);
          else g.lineTo(hx, hy);
        }
        g.closePath();
        g.stroke();

        for (var j = 0; j < 6; j++) {
          g.rotate(Math.PI / 3);
          g.beginPath();
          g.moveTo(0, -R * 0.26);
          g.lineTo(0, -R);
          g.moveTo(0, -R * 0.52);
          g.lineTo(-R * 0.22, -R * 0.66);
          g.moveTo(0, -R * 0.52);
          g.lineTo(R * 0.22, -R * 0.66);
          g.moveTo(0, -R * 0.78);
          g.lineTo(-R * 0.14, -R * 0.9);
          g.moveTo(0, -R * 0.78);
          g.lineTo(R * 0.14, -R * 0.9);
          g.stroke();
        }
      } else {
        /* Shape 3: Geometric 6-point crystal star with diamond tips */
        for (var k = 0; k < 6; k++) {
          g.rotate(Math.PI / 3);
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(0, -R * 0.98);
          g.moveTo(-R * 0.14, -R * 0.76);
          g.lineTo(0, -R * 0.98);
          g.lineTo(R * 0.14, -R * 0.76);
          g.lineTo(0, -R * 0.6);
          g.closePath();
          g.moveTo(0, -R * 0.36);
          g.lineTo(-R * 0.18, -R * 0.48);
          g.moveTo(0, -R * 0.36);
          g.lineTo(R * 0.18, -R * 0.48);
          g.stroke();
        }
      }
      g.restore();
    }

    /* Cool-ice outer halo so every crystal reads clearly on both white and navy surfaces */
    strokeShape('rgba(126, 174, 218, 0.52)', 2.7);
    strokeShape('rgba(255, 255, 255, 0.96)', 1.35);
    return c;
  }

  var sprites = [
    buildSnowSprite(0),
    buildSnowSprite(1),
    buildSnowSprite(2),
    buildSnowSprite(3)
  ];

  /* ---------------- 3. Canvas Snowfall ---------------- */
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
  var driftCols = 96;
  var drift = new Float32Array(driftCols);
  var mouse = { x: -9999, y: -9999, vx: 0, vy: 0, active: false };
  var raf = 0, t = 0, lastDraw = 0;

  function resize() {
    /* 1.5x is plenty for soft snow: 44% fewer pixels to clear and draw each frame than 2x */
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var target = Math.min(92, Math.max(40, Math.floor((W * H) / 18000)));
    while (flakes.length < target) flakes.push(makeFlake(true));
    if (flakes.length > target) flakes.length = target;
  }

  function makeFlake(randomY) {
    var layer = Math.random();
    /* 18% distant 4-point ice glints, 82% varied 6-arm crystal snowflakes */
    var shape = layer < 0.18 ? 0 : (1 + Math.floor(Math.random() * 3));
    var size = shape === 0 ? (7 + Math.random() * 5) : (10 + layer * 13);
    return {
      x: Math.random() * (W || 1200),
      y: randomY ? Math.random() * (H || 800) : -20 - Math.random() * 44,
      size: size,
      shape: shape,
      vy: 0.38 + layer * 1.1,
      vx: (Math.random() - 0.5) * 0.25,
      phase: Math.random() * Math.PI * 2,
      swayAmp: 0.24 + Math.random() * 0.36,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.022,
      alpha: shape === 0 ? (0.48 + Math.random() * 0.32) : (0.58 + Math.random() * 0.38),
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

    if (H - mouse.y < 52) {
      var col = Math.floor((mouse.x / Math.max(1, W)) * driftCols);
      for (var c = Math.max(0, col - 5); c <= Math.min(driftCols - 1, col + 5); c++) {
        drift[c] *= 0.48;
      }
    }
  }, { passive: true });

  window.addEventListener('resize', resize);
  resize();

  /* A rAF loop repaints 60 times a second, and every paint makes the browser recompute style and
     layout for the whole page (that is what makes the animated SVG art elsewhere on the page
     expensive). Snow falls slowly, so 30 fps is invisible and halves that cost: drive it with a
     timer instead of requestAnimationFrame. */
  var FRAME_MS = 33;
  function schedule() {
    if (raf || off || document.hidden) return;
    raf = setTimeout(step, FRAME_MS);
  }

  function step() {
    raf = 0;
    if (off || document.hidden) return;
    raf = setTimeout(step, FRAME_MS);
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    var elapsed = lastDraw ? now - lastDraw : 16.7;
    lastDraw = now;
    /* Motion is scaled by the real elapsed time so the snow keeps the same speed. */
    var fstep = Math.max(0.35, Math.min(2.6, elapsed / 16.7));

    t += 0.012 * fstep;
    ctx.clearRect(0, 0, W, H);

    var wind = Math.sin(t * 0.55) * 0.28 + Math.sin(t * 1.35) * 0.12;
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      if (mouse.active) {
        var dx = f.x - mouse.x;
        var dy = f.y - mouse.y;
        var dist2 = dx * dx + dy * dy;
        if (dist2 < 7200 && dist2 > 1) {
          var dist = Math.sqrt(dist2);
          var force = (1 - dist / 85) * 1.45;
          f.ix += ((dx / dist) * force + mouse.vx * 0.045) * fstep;
          f.iy += ((dy / dist) * force * 0.5 + mouse.vy * 0.03) * fstep;
        }
      }

      var damp = Math.pow(0.91, fstep);
      f.ix *= damp;
      f.iy *= damp;
      f.x += (f.vx + wind + Math.sin(t * 1.65 + f.phase) * f.swayAmp + f.ix) * fstep;
      f.y += (f.vy + f.iy) * fstep;
      f.rot += f.vrot * fstep;

      if (f.x > W + 20) f.x = -20;
      else if (f.x < -20) f.x = W + 20;

      if (f.y > H - 2) {
        var col = Math.max(0, Math.min(driftCols - 1, Math.floor((f.x / Math.max(1, W)) * driftCols)));
        if (drift[col] < 15) drift[col] += 0.24 * fstep;
        flakes[i] = makeFlake(false);
        continue;
      }

      var shimmer = 0.85 + 0.15 * Math.sin(t * 2.4 + f.phase);
      ctx.save();
      ctx.globalAlpha = f.alpha * shimmer;
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      var s = f.size;
      ctx.drawImage(sprites[f.shape], -s * 0.5, -s * 0.5, s, s);
      ctx.restore();
    }

    /* Smooth curved bottom snow drift with icy rim */
    var hasDrift = false;
    for (var d = 0; d < driftCols; d++) {
      if (drift[d] > 0.2) { hasDrift = true; break; }
    }
    if (hasDrift) {
      ctx.beginPath();
      ctx.moveTo(0, H);
      var stepW = W / (driftCols - 1);
      ctx.lineTo(0, H - drift[0]);
      for (var j = 0; j < driftCols - 1; j++) {
        var x0 = j * stepW;
        var y0 = H - drift[j];
        var x1 = (j + 1) * stepW;
        var y1 = H - drift[j + 1];
        ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
      }
      ctx.lineTo(W, H - drift[driftCols - 1]);
      ctx.lineTo(W, H);
      ctx.closePath();
      var grad = ctx.createLinearGradient(0, H - 18, 0, H);
      grad.addColorStop(0, 'rgba(242, 248, 255, 0.92)');
      grad.addColorStop(1, 'rgba(218, 235, 250, 0.85)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 192, 228, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    var mdamp = Math.pow(0.8, fstep);
    mouse.vx *= mdamp;
    mouse.vy *= mdamp;
  }

  /* ---------------- 4. Flush Snow Caps & Fine Corner Frost on Cards ---------------- */
  var CAP_SVG =
    '<svg viewBox="0 0 600 14" preserveAspectRatio="none" aria-hidden="true">' +
      '<path d="M0,0 L600,0 L600,7.5 C572,11 545,4.5 512,8.5 C478,12.5 446,4 408,8 C370,12 336,4 298,8.5 C260,13 224,4 186,8 C148,12 114,4.5 76,8.5 C44,12 20,5.5 0,7.5 Z" fill="rgba(142,188,226,0.58)"/>' +
      '<path d="M0,0 L600,0 L600,5.5 C572,9 545,2.5 512,6.5 C478,10.5 446,2 408,6 C370,10 336,2 298,6.5 C260,11 224,2 186,6 C148,10 114,2.5 76,6.5 C44,10 20,3.5 0,5.5 Z" fill="#FFFFFF"/>' +
    '</svg>';

  var FROST_CORNER_SVG =
    '<svg viewBox="0 0 128 84" fill="none" aria-hidden="true">' +
      '<g stroke="currentColor" stroke-width="0.7" stroke-linecap="round">' +
        '<path d="M1,83 L40,42 M14,69 L10,56 M14,69 L27,73 M25,58 L22,46 M25,58 L37,61 M34,48 L32,39 M34,48 L43,50"/>' +
        '<path d="M1,83 L66,68 M22,78 L18,68 M22,78 L31,82 M42,73 L39,64 M42,73 L50,79 M57,70 L55,63"/>' +
        '<path d="M1,83 L16,20 M7,56 L1,47 M7,56 L17,52 M11,38 L4,30 M11,38 L20,34 M14,26 L9,19"/>' +
        '<path d="M1,83 L52,55 M28,68 L26,59 M28,68 L37,70"/>' +
      '</g>' +
      '<g fill="currentColor">' +
        '<circle cx="19" cy="41" r="0.9"/><circle cx="48" cy="54" r="0.8"/><circle cx="72" cy="74" r="0.75"/>' +
        '<circle cx="29" cy="28" r="0.7"/><circle cx="58" cy="46" r="0.65"/><circle cx="84" cy="77" r="0.65"/>' +
        '<circle cx="11" cy="24" r="0.6"/><circle cx="38" cy="66" r="0.75"/>' +
      '</g>' +
    '</svg>';

  function isDarkColor(bg) {
    try {
      var m = String(bg || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (!m) return false;
      var lum = (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255;
      return lum < 0.42;
    } catch (e) { return false; }
  }

  function wantsFrost(el) {
    return el.classList.contains('dk') || el.classList.contains('tile') || el.classList.contains('gcard') ||
      el.classList.contains('bnr') || el.classList.contains('lob') || el.classList.contains('card') ||
      el.hasAttribute('data-snow-frost');
  }

  function decorateElement(el, withFrost, position, dark) {
    if (!el || el.dataset.ufqSnowDecorated) return;
    if (el.parentElement && el.parentElement.closest && el.parentElement.closest('.ufq-snow-host')) return;
    el.dataset.ufqSnowDecorated = '1';
    el.classList.add('ufq-snow-host');
    if (position === 'static') el.classList.add('ufq-snow-host-rel');
    if (dark) el.classList.add('ufq-snow-dark');

    var cap = document.createElement('div');
    cap.className = 'ufq-snow-cap';
    cap.setAttribute('aria-hidden', 'true');
    cap.innerHTML = CAP_SVG;
    el.appendChild(cap);

    if (withFrost) {
      var frost = document.createElement('div');
      frost.className = 'ufq-snow-frost';
      frost.setAttribute('aria-hidden', 'true');
      frost.innerHTML =
        FROST_CORNER_SVG.replace('<svg ', '<svg class="ufq-f-bl" ') +
        FROST_CORNER_SVG.replace('<svg ', '<svg class="ufq-f-br" ') +
        FROST_CORNER_SVG.replace('<svg ', '<svg class="ufq-f-tr" ');
      el.appendChild(frost);
    }
  }

  var CAP_SEL = '.tile, .side.dk, .gcard, .rcard2, .histc, .bnr, .pod, .stat2, .lob, .dom, .card, [data-snow-cap], [data-snow-frost]';

  /* Measure every candidate first, decorate afterwards: one layout pass instead of a
     read/write/read/write loop that forced a reflow for every single card. */
  function decorateBatch(nodes) {
    if (!nodes || !nodes.length) return;
    var picks = [], i;
    for (i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || el.nodeType !== 1 || el.dataset.ufqSnowDecorated) continue;
      if (el.parentElement && el.parentElement.closest && el.parentElement.closest('.ufq-snow-host')) continue;
      if (el.querySelector('.ufq-snow-cap')) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width < 110 || rect.height < 48) continue;
      var position = 'static', dark = false, cs = null;
      try { cs = getComputedStyle(el); position = cs.position; dark = isDarkColor(cs.backgroundColor); } catch (e) { /* ignore */ }
      if (el.classList.contains('dk')) dark = true;
      picks.push({ el: el, position: position, dark: dark });
    }
    for (i = 0; i < picks.length; i++) {
      var p = picks[i];
      decorateElement(p.el, wantsFrost(p.el), p.position, p.dark);
    }
  }

  function scanAndDecorate() {
    decorateBatch(document.querySelectorAll(CAP_SEL));
  }

  /* Only look at the nodes a mutation actually added, instead of re-querying the whole page. */
  var pending = [], pendingSet = null;
  try { pendingSet = new Set(); } catch (e) { pendingSet = null; }
  var scanTimer = 0;

  function queueNode(el) {
    if (!el || el.nodeType !== 1) return;
    if (pendingSet) {
      if (pendingSet.has(el)) return;
      pendingSet.add(el);
    } else if (pending.indexOf(el) !== -1) return;
    pending.push(el);
  }

  function flushScan() {
    scanTimer = 0;
    var list = pending;
    pending = [];
    if (pendingSet && pendingSet.clear) pendingSet.clear();
    decorateBatch(list);
  }

  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(flushScan, 140);
  }

  if (window.MutationObserver && document.body) {
    var mo = new MutationObserver(function (records) {
      var queued = false;
      for (var r = 0; r < records.length; r++) {
        var added = records[r].addedNodes;
        for (var a = 0; a < added.length; a++) {
          var node = added[a];
          if (!node || node.nodeType !== 1) continue;
          if (node.matches && node.matches(CAP_SEL)) { queueNode(node); queued = true; }
          if (node.querySelectorAll) {
            var found = node.querySelectorAll(CAP_SEL);
            for (var f = 0; f < found.length; f++) { queueNode(found[f]); queued = true; }
          }
        }
      }
      if (queued) scheduleScan();
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }
  setTimeout(scanAndDecorate, 120);
  setTimeout(scanAndDecorate, 900);
  setTimeout(scanAndDecorate, 2400);

  /* ---------------- 5. Settings-controlled Snow API ---------------- */
  function setSnowOn(nextOn) {
    off = !nextOn;
    try { localStorage.setItem(KEY, off ? '1' : '0'); } catch (e) { /* ignore */ }
    root.classList.toggle('ufq-snow-off', off);
    canvas.style.opacity = off ? '0' : '1';
    if (!off) {
      scanAndDecorate();
      lastDraw = 0;
      schedule();
    }
  }

  window.UfqSnow = {
    isOn: function () { return !off; },
    setOn: setSnowOn,
    toggle: function () { setSnowOn(off); return !off; }
  };

  window.addEventListener('storage', function (e) {
    if (e.key === KEY) setSnowOn(e.newValue !== '1');
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && !off) { lastDraw = 0; schedule(); }
  });

  schedule();
})();
