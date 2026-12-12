/* UFQ winter: layered snowfall moved by the graphics card (no per-frame script), snow-draped card tops, frost ornaments in the corners. */
(function () {
  'use strict';
  /* This file is added from bridge.js and can run (from the cache) before <body> exists, mostly in Safari:
     wait for the body, otherwise the snow silently never appears on that page. */
  function main() {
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
  /* kept for pages that want to know whether this is the first one of the visit */
  try { if (sessionStorage.getItem('ufq_snow_seen') === '1') root.classList.add('ufq-snow-seen'); else sessionStorage.setItem('ufq_snow_seen', '1'); } catch (e) { /* storage blocked */ }

  /* ---------------- 1. Styles for Flush Snow Caps, Adaptive Corner Frost & Pill ---------------- */
  var style = document.createElement('style');
  style.id = 'ufq-snow-styles';
  style.textContent = [
    '.ufq-snow-host-rel{position:relative}',
    '@keyframes ufqSnowCapIn{from{opacity:0;transform:translateY(-4px) scaleY(.7)}to{opacity:1;transform:none}}',
    '.ufq-snow-cap{position:absolute;top:0;left:0;right:0;height:13px;pointer-events:none;z-index:4;overflow:hidden;border-radius:inherit;animation:ufqSnowCapIn 1s cubic-bezier(.3,.7,.3,1) both;transition:opacity .35s ease,transform .35s ease}',
    '.ufq-snow-cap svg{display:block;width:100%;height:100%}',
    '.ufq-snow-pin{position:sticky;flex:none;align-self:stretch;pointer-events:none;z-index:3;border-radius:inherit}',
    '.ufq-snow-box{position:absolute;border-radius:inherit}',
    '.ufq-snow-frost{position:absolute;inset:0;pointer-events:none;z-index:3;border-radius:inherit;overflow:hidden;transition:opacity .35s ease;color:rgba(116,166,208,.36);background:radial-gradient(125px 82px at 0% 100%,rgba(165,204,236,.18),transparent 72%),radial-gradient(125px 82px at 100% 100%,rgba(165,204,236,.18),transparent 72%),radial-gradient(110px 70px at 100% 0%,rgba(165,204,236,.10),transparent 72%)}',
    '.ufq-snow-host.ufq-snow-dark .ufq-snow-frost{color:rgba(220,238,255,.5);background:radial-gradient(130px 85px at 0% 100%,rgba(220,238,255,.22),transparent 72%),radial-gradient(130px 85px at 100% 100%,rgba(220,238,255,.22),transparent 72%),radial-gradient(115px 72px at 100% 0%,rgba(220,238,255,.12),transparent 72%)}',
    '.ufq-snow-frost svg{position:absolute;width:150px;height:110px;max-width:46%;opacity:.82;animation:ufqFrostIn 2.2s cubic-bezier(.3,.6,.25,1) both;transition:opacity .5s ease}',
    /* each ornament slides out of its own corner */
    '@keyframes ufqFrostIn{from{opacity:0;translate:var(--fx,-44px) var(--fy,34px)}}',
    /* a card plays its entrance when it scrolls into view, not while it is still below the fold */
    '.ufq-snow-host:not(.ufq-in) .ufq-snow-cap,.ufq-snow-host:not(.ufq-in) .ufq-snow-frost svg{animation-play-state:paused}',
    '.ufq-snow-host:hover .ufq-snow-frost svg{opacity:1}',
    '@keyframes ufqGlint{0%,100%{opacity:.15}50%{opacity:1}}',
    '@keyframes ufqTurn{to{rotate:360deg}}',
    /* only the card under the pointer moves its crystals, so a page full of cards costs nothing */
    '.ufq-glint{opacity:.55}',
    '.ufq-snow-host:hover .ufq-glint{animation:ufqGlint 2.6s ease-in-out infinite}',
    '.ufq-snow-host:hover .ufq-turn{animation:ufqTurn 14s linear infinite}',
    '#ufq-snow{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:8900;contain:strict;transition:opacity .4s ease}',
    '.ufq-snow-sway{position:absolute;inset:0 -30px;animation:ufqSway ease-in-out infinite alternate}',
    '@keyframes ufqSway{from{transform:translate3d(calc(var(--sway) * -1),0,0)}to{transform:translate3d(var(--sway),0,0)}}',
    '.ufq-snow-fall{position:absolute;left:0;right:0;top:-480px;bottom:0;background-size:480px 480px;animation:ufqFall linear infinite;will-change:transform}',
    '@keyframes ufqFall{from{transform:translate3d(0,0,0)}to{transform:translate3d(0,480px,0)}}',
    '.ufq-snow-frost .ufq-f-bl{left:0;bottom:0}',
    '.ufq-snow-frost .ufq-f-br{right:0;bottom:0;transform:scaleX(-1);--fx:44px;animation-delay:.25s}',
    '.ufq-snow-frost .ufq-f-tr{right:0;top:0;transform:scale(-1,-1);opacity:.5;--fx:44px;--fy:-34px;animation-delay:.5s}',
    'html.ufq-snow-off .ufq-snow-cap,html.ufq-snow-off .ufq-snow-frost{opacity:0!important;transform:translateY(-3px)}',
    /* the side menu is on every page: its frost must not play its entrance again on each navigation */
    '.side .ufq-snow-cap,.side .ufq-snow-frost svg{animation:none!important}'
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

  /* ---------------- 3. Snowfall ----------------
     Each depth is one picture of scattered crystals that repeats downwards and is only slid by the
     compositor, so scrolling and clicking never wait for the snow. */
  var TILE = 480;
  var touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var weak = touch || (navigator.hardwareConcurrency || 8) <= 4;
  var DEPTHS = [
    /* count, smallest, largest, opacity, pixels per second, sideways, seconds per sway */
    { n: 24, min: 6, max: 10, alpha: 0.55, speed: 26, sway: 10, beat: 7 },
    { n: 12, min: 11, max: 16, alpha: 0.82, speed: 44, sway: 18, beat: 9 },
    { n: 5, min: 17, max: 25, alpha: 0.95, speed: 66, sway: 26, beat: 11 }
  ];
  if (weak) DEPTHS = [DEPTHS[0], DEPTHS[1]];

  var sky = document.createElement('div');
  sky.id = 'ufq-snow';
  sky.setAttribute('aria-hidden', 'true');
  sky.style.opacity = off ? '0' : '1';
  if (off) sky.style.display = 'none';
  document.body.appendChild(sky);

  /* The snow carries on across page changes: the same flakes, at the point they had reached.
     A seed and a start time are kept for the tab; each page paints the same tiles from the seed and
     starts the fall that far in. Without storage it falls from a random point, as before. */
  var seed = 0, t0 = 0;
  try {
    seed = +sessionStorage.getItem('ufq_snow_seed') || 0;
    t0 = +sessionStorage.getItem('ufq_snow_t0') || 0;
    if (!seed || !t0) { seed = 1 + Math.floor(Math.random() * 2147483000); t0 = Date.now(); sessionStorage.setItem('ufq_snow_seed', String(seed)); sessionStorage.setItem('ufq_snow_t0', String(t0)); }
  } catch (e) { seed = 0; }
  function rngFor(k) {
    if (!seed) return Math.random;
    var a = (seed + k * 7919) >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  var elapsed = seed ? (Date.now() - t0) / 1000 : Math.random() * 1000;

  function paintTile(d, done, rnd) {
    var scale = Math.min(weak ? 1.5 : 2, window.devicePixelRatio || 1);
    var c = document.createElement('canvas');
    c.width = c.height = Math.round(TILE * scale);
    var g = c.getContext('2d');
    if (!g) return;
    g.scale(scale, scale);
    /* one crystal per cell of a loose grid, so there are no clumps and no bare patches */
    var cols = Math.ceil(Math.sqrt(d.n)), cell = TILE / cols;
    for (var i = 0; i < d.n; i++) {
      var size = d.min + rnd() * (d.max - d.min);
      var x = (i % cols + 0.1 + rnd() * 0.8) * cell;
      var y = (Math.floor(i / cols) + 0.1 + rnd() * 0.8) * (TILE / Math.ceil(d.n / cols));
      var shape = size < 9 ? 0 : 1 + Math.floor(rnd() * 3);
      var turn = rnd() * Math.PI;
      g.globalAlpha = d.alpha * (0.75 + rnd() * 0.25);
      /* drawn again across the edges, so the repeat has no seam */
      for (var ox = -TILE; ox <= TILE; ox += TILE) {
        for (var oy = -TILE; oy <= TILE; oy += TILE) {
          g.save();
          g.translate(x + ox, y + oy);
          g.rotate(turn);
          g.drawImage(sprites[shape], -size / 2, -size / 2, size, size);
          g.restore();
        }
      }
    }
    if (c.toBlob && window.URL) c.toBlob(function (blob) { if (blob) done(URL.createObjectURL(blob)); });
    else done(c.toDataURL());
  }

  DEPTHS.forEach(function (d, i) {
    var sway = document.createElement('div');
    sway.className = 'ufq-snow-sway';
    sway.style.cssText = '--sway:' + d.sway + 'px;animation-duration:' + d.beat + 's;animation-delay:-' + ((elapsed + i * 2.3) % (2 * d.beat)).toFixed(2) + 's';
    var fall = document.createElement('div');
    fall.className = 'ufq-snow-fall';
    fall.style.animationDuration = (TILE / d.speed).toFixed(2) + 's';
    fall.style.animationDelay = '-' + (elapsed % (TILE / d.speed)).toFixed(2) + 's';
    fall.style.opacity = '0'; fall.style.transition = 'opacity 1.4s ease';
    sway.appendChild(fall);
    sky.appendChild(sway);
    paintTile(d, function (url) { fall.style.backgroundImage = 'url(' + url + ')'; fall.style.opacity = '1'; }, rngFor(i + 1));
  });

  /* ---------------- 4. Flush Snow Caps & Fine Corner Frost on Cards ---------------- */
  var CAP_SVG =
    '<svg viewBox="0 0 600 14" preserveAspectRatio="none" aria-hidden="true">' +
      '<path d="M0,0 L600,0 L600,7.5 C572,11 545,4.5 512,8.5 C478,12.5 446,4 408,8 C370,12 336,4 298,8.5 C260,13 224,4 186,8 C148,12 114,4.5 76,8.5 C44,12 20,5.5 0,7.5 Z" fill="rgba(142,188,226,0.58)"/>' +
      '<path d="M0,0 L600,0 L600,5.5 C572,9 545,2.5 512,6.5 C478,10.5 446,2 408,6 C370,10 336,2 298,6.5 C260,11 224,2 186,6 C148,10 114,2.5 76,6.5 C44,10 20,3.5 0,5.5 Z" fill="#FFFFFF"/>' +
    '</svg>';

  /* a frost fern growing out of the bottom-left corner of a 150 x 110 box, with two six-point
     crystals and a few glints; the other corners are mirror images of it */
  function fern(x, y, angle, len, width) {
    var out = '', rad = angle * Math.PI / 180;
    var ex = x + Math.cos(rad) * len, ey = y - Math.sin(rad) * len;
    var mx = x + Math.cos(rad + 0.09) * len * 0.55, my = y - Math.sin(rad + 0.09) * len * 0.55;
    out += '<path stroke-width="' + width + '" d="M' + x + ',' + y + ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + ex.toFixed(1) + ',' + ey.toFixed(1) + '"/>';
    for (var k = 1; k <= 5; k++) {
      var at = k / 6, bx = x + (ex - x) * at, by = y + (ey - y) * at, bl = len * 0.26 * (1 - at * 0.65);
      [48, -48].forEach(function (side) {
        var r2 = (angle + side) * Math.PI / 180;
        var tx = bx + Math.cos(r2) * bl, ty = by - Math.sin(r2) * bl;
        out += '<path stroke-width="' + (width * 0.65).toFixed(2) + '" d="M' + bx.toFixed(1) + ',' + by.toFixed(1) + ' L' + tx.toFixed(1) + ',' + ty.toFixed(1) + '"/>';
      });
    }
    return out;
  }
  function crystal(x, y, r) {
    var d = '';
    for (var i = 0; i < 6; i++) {
      var a = i * Math.PI / 3, cx = Math.cos(a), cy = Math.sin(a);
      d += 'M' + x + ',' + y + 'L' + (x + cx * r).toFixed(1) + ',' + (y + cy * r).toFixed(1);
      [-0.7, 0.7].forEach(function (s) {
        d += 'M' + (x + cx * r * 0.55).toFixed(1) + ',' + (y + cy * r * 0.55).toFixed(1) + 'L' + (x + cx * r * 0.55 + Math.cos(a + s) * r * 0.34).toFixed(1) + ',' + (y + cy * r * 0.55 + Math.sin(a + s) * r * 0.34).toFixed(1);
      });
    }
    return '<path stroke-width="0.9" d="' + d + '"/>';
  }
  function glint(x, y, r, delay) {
    return '<path class="ufq-glint" style="animation-delay:' + delay + 's" fill="currentColor" stroke="none" d="M' + x + ',' + (y - r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'Q' + x + ',' + y + ' ' + x + ',' + (y + r) + 'Q' + x + ',' + y + ' ' + (x - r) + ',' + y + 'Q' + x + ',' + y + ' ' + x + ',' + (y - r) + 'Z"/>';
  }
  var FROST_CORNER_SVG =
    '<svg viewBox="0 0 150 110" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true">' +
      fern(0, 110, 38, 92, 1.1) + fern(0, 110, 10, 118, 0.9) + fern(0, 110, 68, 78, 0.9) + fern(0, 110, 88, 52, 0.7) +
      '<g class="ufq-turn" style="transform-origin:86px 66px">' + crystal(86, 66, 9) + '</g>' +
      '<g class="ufq-turn" style="transform-origin:38px 30px;animation-direction:reverse">' + crystal(38, 30, 6) + '</g>' +
      glint(112, 88, 5, 0) + glint(60, 44, 4, 1.1) + glint(24, 56, 3.2, 2.3) +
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

  /* A panel that scrolls inside itself (the menu on a tablet or phone) would carry its snow away with
     the text. There the snow sits in a holder that sticks to the visible part of the panel. */
  function pinToView(el) {
    var pin = document.createElement('div'), box = document.createElement('div');
    pin.className = 'ufq-snow-pin';
    pin.setAttribute('aria-hidden', 'true');
    box.className = 'ufq-snow-box';
    pin.appendChild(box);
    el.appendChild(pin);
    function fit() {
      var cs = getComputedStyle(el);
      var row = /flex/.test(cs.display) && cs.flexDirection.indexOf('row') === 0;
      var gap = parseFloat(row ? cs.columnGap : cs.rowGap) || 0;
      /* an empty item at the far end of the panel, taking no room of its own */
      pin.style.cssText = row
        ? 'right:0;width:0;margin-left:auto;margin-right:' + -gap + 'px'
        : 'bottom:0;height:0;margin-top:0;margin-bottom:' + -gap + 'px'; /* no auto margin: it would share the free space with the menu's own bottom block and lift Profile off the bottom */
      box.style.cssText = 'width:' + el.clientWidth + 'px;height:' + el.clientHeight + 'px;' + (row
        ? 'top:-' + cs.paddingTop + ';right:-' + cs.paddingRight
        : 'left:-' + cs.paddingLeft + ';bottom:-' + cs.paddingBottom);
    }
    fit();
    /* turning the tablet changes both the size and the direction of the menu */
    if (window.ResizeObserver) new ResizeObserver(fit).observe(el);
    window.addEventListener('resize', fit);
    return box;
  }

  var inView = null;
  function watchIn(el) {
    if (el.matches && el.matches('.side, .side *')) { el.classList.add('ufq-in'); return; }
    if (!window.IntersectionObserver) { el.classList.add('ufq-in'); return; }
    if (!inView) {
      inView = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add('ufq-in');
          inView.unobserve(e.target);
        });
      }, { threshold: 0.12 });
    }
    inView.observe(el);
  }

  function decorateElement(el, withFrost, position, dark, scrolls) {
    if (!el || el.dataset.ufqSnowDecorated) return;
    if (el.parentElement && el.parentElement.closest && el.parentElement.closest('.ufq-snow-host')) return;
    el.dataset.ufqSnowDecorated = '1';
    el.classList.add('ufq-snow-host');
    if (position === 'static') el.classList.add('ufq-snow-host-rel');
    if (dark) el.classList.add('ufq-snow-dark');

    var into = scrolls ? pinToView(el) : el;
    watchIn(el);

    var cap = document.createElement('div');
    cap.className = 'ufq-snow-cap';
    cap.setAttribute('aria-hidden', 'true');
    cap.innerHTML = CAP_SVG;
    into.appendChild(cap);

    if (withFrost) {
      var frost = document.createElement('div');
      frost.className = 'ufq-snow-frost';
      frost.setAttribute('aria-hidden', 'true');
      frost.innerHTML =
        FROST_CORNER_SVG.replace('<svg ', '<svg class="ufq-f-bl" ') +
        FROST_CORNER_SVG.replace('<svg ', '<svg class="ufq-f-br" ') +
        FROST_CORNER_SVG.replace('<svg ', '<svg class="ufq-f-tr" ');
      into.appendChild(frost);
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
      var position = 'static', dark = false, scrolls = false, cs = null;
      try { cs = getComputedStyle(el); position = cs.position; dark = isDarkColor(cs.backgroundColor); scrolls = /auto|scroll/.test(cs.overflowX + ' ' + cs.overflowY); } catch (e) { /* ignore */ }
      if (el.classList.contains('dk')) dark = true;
      picks.push({ el: el, position: position, dark: dark, scrolls: scrolls });
    }
    for (i = 0; i < picks.length; i++) {
      var p = picks[i];
      decorateElement(p.el, wantsFrost(p.el), p.position, p.dark, p.scrolls);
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
    sky.style.display = '';
    sky.style.opacity = off ? '0' : '1';
    /* hidden altogether once faded out, so no layer keeps moving unseen */
    if (off) setTimeout(function () { if (off) sky.style.display = 'none'; }, 450);
    else scanAndDecorate();
  }

  window.UfqSnow = {
    isOn: function () { return !off; },
    setOn: setSnowOn,
    toggle: function () { setSnowOn(off); return !off; }
  };

  window.addEventListener('storage', function (e) {
    if (e.key === KEY) setSnowOn(e.newValue !== '1');
  });

  }
  if (document.body) main(); else document.addEventListener('DOMContentLoaded', main);
})();
