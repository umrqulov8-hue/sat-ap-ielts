/* Live Desmos Graphing Calculator Explanation controller */
(function () {
  'use strict';

  var DESMOS_URL = 'https://www.desmos.com/api/v1.9/calculator.js?apiKey=dcb31709b452b1cf9dc26972add0fda6';
  var cache = {};
  var indexBySlug = {};
  var desmosP = null;
  var calcInst = null;
  var calcMount = null;

  function normPrompt(s) {
    return String(s || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function fuzzyKey(s) {
    return normPrompt(s).replace(/\\frac|\\sqrt|\\cdot|\\times|\$|[{}\[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureDesmos() {
    if (window.Desmos && window.Desmos.GraphingCalculator) return Promise.resolve(window.Desmos);
    if (desmosP) return desmosP;
    desmosP = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = DESMOS_URL;
      s.async = true;
      s.onload = function () {
        if (window.Desmos && window.Desmos.GraphingCalculator) resolve(window.Desmos);
        else reject(new Error('Desmos failed to initialize'));
      };
      s.onerror = function () { desmosP = null; reject(new Error('Could not load Desmos')); };
      document.head.appendChild(s);
    });
    return desmosP;
  }


  /* A "Desmos way" is a list of real Desmos expressions that end in the answer. No prose: only maths. */
  var COLORS = ['#2d70b3', '#c74440', '#388c46', '#6042a6', '#fa7e19', '#000000'];
  function buildExpressions(data) {
    var out = [];
    (data.l || []).forEach(function (ln, i) {
      var latex = typeof ln === 'string' ? ln : ln.latex;
      if (!latex) return;
      var ex = { id: 'e' + (i + 1), latex: latex, color: (ln && ln.color) || COLORS[i % COLORS.length] };
      if (ln && ln.hidden) ex.hidden = true;
      out.push(ex);
    });
    return out;
  }

  function none(mountEl) {
    mountEl.style.display = 'flex';
    mountEl.innerHTML = '<p class="expl-none">No Desmos way</p>';
  }

  function mountInDrawer(data, mountEl) {
    if (!mountEl) return Promise.resolve();
    if (!data || !data.l || !data.l.length) { if (calcInst && calcMount === mountEl) { calcInst.destroy(); calcInst = null; } none(mountEl); return Promise.resolve(); }
    mountEl.style.display = 'block';
    return ensureDesmos().then(function (Desmos) {
      if (!calcInst || calcMount !== mountEl || !mountEl.querySelector('.dcg-container')) {
        mountEl.innerHTML = '';
        calcInst = Desmos.GraphingCalculator(mountEl, {
          expressions: true, keypad: false, settingsMenu: false, zoomButtons: true,
          expressionsTopbar: false, border: false
        });
        calcMount = mountEl;
      }
      calcInst.setBlank();
      calcInst.setExpressions(buildExpressions(data));
      var b = data.b;
      if (b && b.length === 4) calcInst.setMathBounds({ left: b[0], right: b[1], bottom: b[2], top: b[3] });
      setTimeout(function () { if (calcInst) calcInst.resize(); }, 60);
    }).catch(function () {
      mountEl.style.display = 'flex';
      mountEl.innerHTML = '<p class="expl-none">Could not load Desmos.</p>';
    });
  }

  function loadDomain(slug) {
    if (!slug) return Promise.resolve({});
    if (indexBySlug[slug]) return Promise.resolve(indexBySlug[slug]);
    if (cache[slug]) return cache[slug];
    cache[slug] = fetch('/dc/desmos/' + encodeURIComponent(slug) + '.json')
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (obj) { indexBySlug[slug] = obj || {}; return indexBySlug[slug]; })
      .catch(function () { delete cache[slug]; return {}; });
    return cache[slug];
  }

  /* only an exact match: a Desmos way for a similar question would show a wrong answer */
  function answerOf(q) {
    var raw = q.raw || {};
    if (raw.question_type === 'written') return String(raw.explanation || '');
    var o = raw.options || [];
    return String(o[raw.correct_index] == null ? '' : o[raw.correct_index]);
  }

  window.UfqMathExpl = {
    normPrompt: normPrompt,
    mountInDrawer: mountInDrawer,
    loadForQuestion: function (q) {
      if (!q) return Promise.resolve(null);
      var slug = q.slug || (q.raw && q.raw.subject_slug) || '';
      var text = (q.raw && q.raw.question_text) || q.stemRaw || q.stem || '';
      var key = normPrompt(text), withAns = key + '#' + normPrompt(answerOf(q));
      var trySlugs = slug ? [slug] : ['algebra', 'advanced-math', 'geometry', 'problem-solving', 'data-analysis'];
      return Promise.all(trySlugs.map(loadDomain)).then(function (maps) {
        for (var i = 0; i < maps.length; i++) {
          if (maps[i][withAns]) return maps[i][withAns];
          if (maps[i][key]) return maps[i][key];
        }
        return null;
      });
    }
  };
})();
