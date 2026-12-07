/* Entrance motion for the pages whose content is drawn by scripts (Friends, Meet, Music, Community):
   blocks rise into place when the page opens and when a click brings new ones. Background refreshes stay still. */
(function () {
  'use strict';
  var LIGHT = 'main>header,main>section,main>div:not([id]),.fcard,.frow,.fstat,.um-card,.um-sec,.um-room-card,#ufq-community>*,.clist>*';
  var SHADOW = '.wrap>.card,.wrap>.chips,.list>*';
  var EASE = 'cubic-bezier(.16,1,.3,1)';
  var openUntil = Date.now() + 5000, seen = new WeakSet(), queue = [], queued = false, watched = new WeakSet();

  function off() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    try { var s = JSON.parse(localStorage.getItem('ufq_settings') || 'null'); return !!(s && s.motion); } catch (e) { return false; }
  }
  if (off() || !Element.prototype.animate) return;

  function flush() {
    queued = false;
    var list = queue; queue = [];
    var i = 0;
    list.forEach(function (el) {
      if (!el.isConnected || getComputedStyle(el).animationName !== 'none') return;
      el.animate([{ opacity: 0, translate: '0 22px', scale: '.985' }, { opacity: 1, translate: '0 0', scale: '1' }],
        { duration: 640, delay: Math.min(i++, 12) * 55, easing: EASE, fill: 'backwards' });
    });
  }
  function add(el) {
    if (seen.has(el)) return;
    seen.add(el); queue.push(el);
    if (!queued) { queued = true; queueMicrotask(flush); }
  }
  function sign(el) { return el.className + '|' + (el.textContent || '').slice(0, 80); }
  function matches(node, selector) {
    var out = [];
    if (node.nodeType !== 1) return out;
    if (node.matches(selector)) out.push(node);
    node.querySelectorAll(selector).forEach(function (x) { out.push(x); });
    return out;
  }
  function watch(root, selector) {
    if (watched.has(root)) return;
    watched.add(root);
    matches(root.nodeType === 1 ? root : root.firstElementChild || document.createElement('i'), selector).forEach(add);
    root.querySelectorAll(selector).forEach(add);
    new MutationObserver(function (records) {
      music();
      if (Date.now() > openUntil) return;
      /* a redraw removes and adds the same thing: that must not flash again */
      var gone = {};
      records.forEach(function (r) { r.removedNodes.forEach(function (n) { matches(n, selector).forEach(function (x) { gone[sign(x)] = 1; }); }); });
      records.forEach(function (r) { r.addedNodes.forEach(function (n) { matches(n, selector).forEach(function (x) { if (gone[sign(x)]) seen.add(x); else add(x); }); }); });
    }).observe(root, { childList: true, subtree: true });
  }
  /* the Music page draws inside its own shadow tree */
  function music() {
    var box = document.getElementById('ufq-music');
    if (box && box.shadowRoot) watch(box.shadowRoot, SHADOW);
  }
  function touched() { openUntil = Math.max(openUntil, Date.now() + 1200); }
  document.addEventListener('click', touched, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter') touched(); }, true);
  function start() {
    watch(document.body, LIGHT);
    music();
    var tries = 0, iv = setInterval(function () { music(); if (++tries > 20) clearInterval(iv); }, 150);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
