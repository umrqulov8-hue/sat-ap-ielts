/* The test calculator window: drag it by its top bar, resize it from any side or corner.
   While it is open the question moves to the free side, so it is never hidden behind it. */
(function () {
  'use strict';
  var KEY = 'ufq_calcbox', GAP = 6, MIN_W = 300, MIN_H = 300, ROOM = 360, SHEET = 640;
  var root = document.documentElement;
  var panel = null, watch = null, box = null, open = false, drag = null;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(v, Math.max(lo, hi))); }
  function sheet() { return window.innerWidth <= SHEET; }
  function viewW() { return root.clientWidth || window.innerWidth; }
  /* the free area between the test's top bar and its Back / Next bar: the calculator stays inside it */
  function area() {
    var h = document.querySelector('.app-shell header'), f = document.querySelector('.app-shell footer');
    var top = h ? Math.max(0, h.getBoundingClientRect().bottom) : 0;
    var bottom = window.innerHeight;
    if (f && f.offsetHeight) bottom = Math.min(bottom, f.getBoundingClientRect().top);
    return { left: GAP, top: top + GAP, right: viewW() - GAP, bottom: bottom - GAP };
  }
  function limits(a) {
    var w = a.right - a.left, h = a.bottom - a.top;
    return { minW: Math.min(MIN_W, w), maxW: clamp(viewW() - ROOM, MIN_W, w), minH: Math.min(MIN_H, h), maxH: h };
  }
  function fit(b) {
    var a = area(), m = limits(a), out = {};
    if (sheet()) {
      out.w = viewW(); out.x = 0;
      out.h = clamp(b.sh || Math.round((a.bottom - a.top) * 0.5), Math.min(220, m.maxH), m.maxH - 120);
      out.y = a.bottom + GAP - out.h;
      return out;
    }
    out.w = clamp(b.w, m.minW, m.maxW); out.h = clamp(b.h, m.minH, m.maxH);
    out.x = clamp(b.x, a.left, a.right - out.w); out.y = clamp(b.y, a.top, a.bottom - out.h);
    return out;
  }
  function saved() { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(box)); } catch (e) { /* storage blocked */ } }
  function first() {
    var a = area(), s = saved(), w = s.w || Math.min(480, viewW() - ROOM), h = s.h || (a.bottom - a.top);
    return { w: w, h: h, x: s.x === undefined ? a.right - w : s.x, y: s.y === undefined ? a.top : s.y, sh: s.sh };
  }

  /* move the question into the wider free side */
  function dock(r) {
    if (sheet()) { set('bottom', r.h, false); return; }
    var left = r.x, right = viewW() - (r.x + r.w);
    var side = right >= left ? 'right' : 'left';
    var free = Math.max(left, right);
    if (free < 240) { clear(); return; }
    var pad = viewW() - free;
    set(side, pad, free < 760);
  }
  function set(side, pad, narrow) {
    root.setAttribute('data-calc-side', side);
    root.style.setProperty('--calc-pad', Math.round(pad) + 'px');
    root.toggleAttribute('data-calc-narrow', !!narrow);
  }
  function clear() {
    root.removeAttribute('data-calc-side'); root.removeAttribute('data-calc-narrow');
    root.style.removeProperty('--calc-pad');
  }
  function place() {
    if (!panel || !open) return;
    var r = fit(box);
    panel.style.left = r.x + 'px'; panel.style.top = r.y + 'px';
    panel.style.width = r.w + 'px'; panel.style.height = r.h + 'px';
    dock(r);
  }
  /* what is on screen becomes the stored box, so the next drag starts from there */
  function keep() {
    var r = fit(box);
    if (sheet()) box.sh = r.h; else { box.x = r.x; box.y = r.y; box.w = r.w; box.h = r.h; }
  }

  /* let go in the middle of a small screen and neither side has room for the question: slide to the nearer edge */
  function snap() {
    if (sheet()) return;
    var left = box.x, right = viewW() - (box.x + box.w);
    if (Math.max(left, right) >= 320) return;
    box.x = left < right ? GAP : viewW() - GAP - box.w;
    place(); keep();
  }

  function resized(start, dir, dx, dy) {
    var a = area(), m = limits(a), b = { x: start.x, y: start.y, w: start.w, h: start.h, sh: start.sh };
    if (sheet()) { b.sh = dir.indexOf('n') > -1 || dir === 'move' ? start.h - dy : start.h; return b; }
    if (dir === 'move') { b.x = start.x + dx; b.y = start.y + dy; return b; }
    if (dir.indexOf('e') > -1) b.w = clamp(start.w + dx, m.minW, Math.min(m.maxW, a.right - start.x));
    if (dir.indexOf('w') > -1) { b.w = clamp(start.w - dx, m.minW, Math.min(m.maxW, start.x + start.w - a.left)); b.x = start.x + start.w - b.w; }
    if (dir.indexOf('s') > -1) b.h = clamp(start.h + dy, m.minH, a.bottom - start.y);
    if (dir.indexOf('n') > -1) { b.h = clamp(start.h - dy, m.minH, start.y + start.h - a.top); b.y = start.y + start.h - b.h; }
    return b;
  }

  function down(e) {
    if (drag || e.button > 0) return;
    var rz = e.target.closest('[data-rz]'), bar = e.target.closest('.calch');
    if (!rz && (!bar || e.target.closest('button'))) return;
    e.preventDefault();
    keep();
    var r = fit(box);
    drag = { id: e.pointerId, dir: rz ? rz.getAttribute('data-rz') : 'move', px: e.clientX, py: e.clientY, start: { x: r.x, y: r.y, w: r.w, h: r.h, sh: box.sh } };
    try { panel.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    /* the calculator is another site's page: it must not swallow the pointer while dragging */
    panel.classList.add('busy');
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var b = resized(drag.start, drag.dir, e.clientX - drag.px, e.clientY - drag.py);
    if (sheet()) box.sh = b.sh; else { box.x = b.x; box.y = b.y; box.w = b.w; box.h = b.h; }
    place();
  }
  function up(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    drag = null; panel.classList.remove('busy');
    keep(); snap(); save();
  }
  /* arrows on the grip move the window; with Shift they resize it */
  function key(e) {
    if (!e.target.closest('.calcgrip')) return;
    var d = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    keep();
    var r = fit(box), b = resized({ x: r.x, y: r.y, w: r.w, h: r.h, sh: box.sh }, e.shiftKey ? 'se' : 'move', d[0], d[1]);
    if (sheet()) box.sh = b.sh; else { box.x = b.x; box.y = b.y; box.w = b.w; box.h = b.h; }
    place(); keep(); save();
  }


  function state() {
    var now = !!panel && panel.isConnected && panel.style.display !== 'none';
    if (now === open) return;
    open = now;
    if (open) { if (!box) box = first(); place(); } else { if (drag) { drag = null; panel.classList.remove('busy'); } clear(); }
  }
  function bind() {
    var el = document.querySelector('.calcp');
    if (el === panel) { state(); return; }
    if (watch) watch.disconnect();
    panel = el; open = false; clear();
    if (!panel) return;
    panel.addEventListener('pointerdown', down);
    panel.addEventListener('pointermove', move);
    panel.addEventListener('pointerup', up);
    panel.addEventListener('pointercancel', up);
    panel.addEventListener('lostpointercapture', up);
    panel.addEventListener('keydown', key);
    watch = new MutationObserver(state);
    watch.observe(panel, { attributes: true, attributeFilter: ['style'] });
    state();
  }
  setInterval(bind, 300);
  window.addEventListener('resize', place);
})();
