/* Uzbek and Russian for the whole site. The pages are written in English; once someone picks another
   language in Settings, their visible text is swapped here using the dictionary in i18n-dict.js.
   Anything missing from the dictionary simply stays English. Question texts and what people type
   are never in the dictionary. */
(function () {
  'use strict';
  var lang;
  try { lang = localStorage.getItem('ufq_lang'); } catch (e) { return; }
  if (lang !== 'uz' && lang !== 'ru') return;
  var col = lang === 'uz' ? 0 : 1;
  var exact = Object.create(null), shapes = [];

  (window.UFQ_DICT || '').split('\n').forEach(function (line) {
    var p = line.split('|');
    if (p.length < 3) return;
    var en = p[0].trim(), to = (p[col + 1] || '').trim();
    if (!en || !to) return;
    if (en.indexOf('{}') > -1) {
      shapes.push([new RegExp('^' + en.split('{}').map(function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('(.+?)') + '$'), to]);
    } else exact[en] = to;
  });

  var NUM = /\d+(?:[.,:]\d+)*/g;
  var DATE_WORD = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/g;

  function find(s, depth) {
    if (exact[s] !== undefined) return exact[s];
    var nums = s.match(NUM);
    if (nums) {
      var shaped = exact[s.replace(NUM, '#')];
      if (shaped !== undefined) { var i = 0; return shaped.replace(/#/g, function () { return nums[i++] || ''; }); }
    }
    if (depth > 2) return null;
    var m = /^(←\s*|\+\s*)?([\s\S]*?)(\s*(?:→+|✓|…|:))?$/.exec(s);
    if (m && (m[1] || m[3]) && m[2]) { var inner = find(m[2], depth + 1); if (inner !== null) return (m[1] || '') + inner + (m[3] || ''); }
    if (s.indexOf(' · ') > -1) {
      var hit = false;
      var parts = s.split(' · ').map(function (x) { var y = find(x, depth + 1); if (y !== null) hit = true; return y === null ? x : y; });
      if (hit) return parts.join(' · ');
    }
    for (var k = 0; k < shapes.length; k++) {
      var g = shapes[k][0].exec(s);
      if (g) { var n = 1; return shapes[k][1].replace(/\{\}/g, function () { var v = g[n++] || ''; var t = find(v, depth + 1); return t === null ? v : t; }); }
    }
    /* a date such as "Tuesday, December 8" or "Nov 22": only the names change */
    if (nums && /^[A-Za-z]+,? [A-Za-z0-9 ,]*\d+$|^\d+ [A-Za-z]+( \d+)?$/.test(s) && !s.replace(DATE_WORD, '').match(/[A-Za-z]/)) {
      return s.replace(DATE_WORD, function (w) { return exact[w] || w; });
    }
    return null;
  }

  function t(text) {
    var s = String(text == null ? '' : text);
    var core = s.replace(/\s+/g, ' ').trim();
    if (!core || !/[A-Za-z]/.test(core)) return s;
    var out = find(core, 0);
    if (out === null) return s;
    return (/^\s/.test(s) ? ' ' : '') + out + (/\s$/.test(s) ? ' ' : '');
  }

  var SKIP = '[data-notranslate],script,style,textarea,[contenteditable="true"],.katex,.um-msg,.um-tile';
  var ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  var written = new WeakMap();

  function textNode(n) {
    var v = n.nodeValue;
    if (!v || written.get(n) === v) return;
    var p = n.parentElement;
    if (!p || p.closest(SKIP)) return;
    var out = t(v);
    if (out !== v) { written.set(n, out); n.nodeValue = out; }
  }
  function attributes(el) {
    if (el.closest('[data-notranslate]')) return;
    ATTRS.forEach(function (a) {
      var v = el.getAttribute(a);
      if (!v) return;
      var out = t(v);
      if (out !== v) el.setAttribute(a, out);
    });
  }
  function walk(root) {
    if (root.nodeType === 3) { textNode(root); return; }
    if (root.nodeType !== 1) return;
    attributes(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) textNode(n); else attributes(n); }
  }

  function start() {
    if (!document.body) return;
    document.documentElement.lang = lang;
    walk(document.body);
    var title = t(document.title); if (title !== document.title) document.title = title;
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        if (r.type === 'characterData') textNode(r.target);
        else if (r.type === 'attributes') attributes(r.target);
        else Array.prototype.forEach.call(r.addedNodes, walk);
      });
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    document.documentElement.classList.remove('ufq-i18n-wait');
  }

  if (window.Ufq) window.Ufq.t = t;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 0); });
  else start();
})();
