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

  function cleanTex(s) {
    var t = String(s == null ? '' : s);
    if (window.Ufq && typeof window.Ufq.tex === 'function') {
      return window.Ufq.tex(t);
    }
    for (var i = 0; i < 4; i++) {
      t = t.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
    }
    return esc(t.replace(/\$/g, '').replace(/\\cdot/g, '·').replace(/\\times/g, '×'));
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

  /* Convert a plain/ASCII math expression into valid Desmos LaTeX */
  function toDesmosLatex(expr) {
    var s = String(expr || '').trim();
    if (!s) return '';
    /* Strip trailing ; ... notes or descriptive prefixes if any */
    s = s.replace(/\s*;\s*.*$/, '').trim();
    /* Convert simple (a)/(b) to \frac{a}{b} */
    for (var i = 0; i < 3; i++) {
      s = s.replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, '\\frac{$1}{$2}');
    }
    s = s
      .replace(/(\w+)\s*\/\s*(\d+|[a-zA-Z])\b/g, '\\frac{$1}{$2}')
      .replace(/~/g, '\\sim ')
      .replace(/\bsqrt\(([^()]+)\)/g, '\\sqrt{$1}')
      .replace(/\brandom\(([^()]+)\)/g, '\\operatorname{random}($1)')
      .replace(/\bmean\(([^()]+)\)/g, '\\operatorname{mean}($1)')
      .replace(/\bmedian\(([^()]+)\)/g, '\\operatorname{median}($1)')
      .replace(/\bstdev\(([^()]+)\)/g, '\\operatorname{stdev}($1)')
      .replace(/\bpi\b/g, '\\pi ')
      .replace(/<=/g, '\\le ')
      .replace(/>=/g, '\\ge ')
      .replace(/\*/g, '\\cdot ');
    return s;
  }

  /* Decide whether a line is actual math vs an English note */
  function isMathExpr(expr) {
    var s = String(expr || '').trim();
    if (!s) return false;
    if (/^(Click|Substitute|Enter|Given|Graph|Evaluate|Compute|Set up|Intersection|Angle sum|Center|Vertex|Parallel|Matches|Inside)/i.test(s)) return false;
    if (/[=~<>^+\-*/()]/.test(s) && !/\s{2,}/.test(s)) return true;
    return false;
  }

  function buildDesmosExpressions(data) {
    var exprs = [];
    if (!data) return exprs;
    var lines = Array.isArray(data.lines) ? data.lines : [];
    var idx = 1;
    lines.forEach(function (ln) {
      var raw = String(ln.expr || '').trim();
      if (!raw) return;
      if (isMathExpr(raw)) {
        /* If multiple comma-separated assignments like "p = 2, r = 3, s = 5", split into separate Desmos lines! */
        if (/^[a-zA-Z]\w*\s*=\s*-?\d+(?:\.\d+)?(?:\s*,\s*[a-zA-Z]\w*\s*=\s*-?\d+(?:\.\d+)?)+$/.test(raw)) {
          raw.split(',').forEach(function (part) {
            exprs.push({ id: 'e' + (idx++), latex: toDesmosLatex(part.trim()), color: ln.color || '#2d70b3' });
          });
        } else {
          exprs.push({ id: 'e' + (idx++), latex: ln.latex || toDesmosLatex(raw), color: ln.color || '#2d70b3' });
        }
        if (ln.hint) {
          exprs.push({ id: 'n' + (idx++), type: 'text', text: ln.hint });
        }
      } else {
        var txt = raw + (ln.out ? ' → ' + ln.out : '');
        exprs.push({ id: 't' + (idx++), type: 'text', text: txt });
      }
    });
    /* Also plot any explicit points from graph spec */
    if (data.graph && Array.isArray(data.graph.points)) {
      data.graph.points.forEach(function (pt) {
        if (isFinite(pt.x) && isFinite(pt.y)) {
          exprs.push({
            id: 'pt' + (idx++),
            latex: '(' + pt.x + ',' + pt.y + ')',
            color: pt.color || '#c74440',
            showLabel: true,
            label: pt.label || ''
          });
        }
      });
    }
    return exprs;
  }

  function mountInDrawer(data, noteEl, mountEl, ansEl) {
    if (noteEl) {
      if (data && data.note) {
        noteEl.innerHTML = cleanTex(data.note);
        noteEl.style.display = 'block';
      } else if (typeof data === 'string') {
        noteEl.innerHTML = cleanTex(data);
        noteEl.style.display = 'block';
      } else {
        noteEl.style.display = 'none';
      }
    }
    if (ansEl) {
      if (data && data.ans) {
        ansEl.innerHTML = '<span class="expl-ans-lbl">Final Answer</span><span class="expl-ans-val">' + cleanTex(data.ans) + '</span>';
        ansEl.style.display = 'flex';
      } else {
        ansEl.style.display = 'none';
      }
    }
    if (!mountEl) return Promise.resolve();
    if (!data || typeof data === 'string') {
      mountEl.style.display = 'none';
      return Promise.resolve();
    }
    mountEl.style.display = 'block';

    return ensureDesmos().then(function (Desmos) {
      if (!calcInst || calcMount !== mountEl) {
        mountEl.innerHTML = '';
        calcInst = Desmos.GraphingCalculator(mountEl, {
          expressions: true,
          keypad: false,
          settingsMenu: false,
          zoomButtons: true,
          expressionsTopbar: false,
          border: false
        });
        calcMount = mountEl;
      }
      calcInst.setBlank();
      var exprs = buildDesmosExpressions(data);
      if (exprs.length) calcInst.setExpressions(exprs);
      if (data.graph && Array.isArray(data.graph.xlim) && Array.isArray(data.graph.ylim)) {
        calcInst.setMathBounds({
          left: Number(data.graph.xlim[0]),
          right: Number(data.graph.xlim[1]),
          bottom: Number(data.graph.ylim[0]),
          top: Number(data.graph.ylim[1])
        });
      }
      setTimeout(function () { if (calcInst) calcInst.resize(); }, 60);
    }).catch(function () {
      mountEl.innerHTML = '<p class="expl-note" style="padding:14px">Could not load Desmos Graphing Calculator.</p>';
    });
  }

  function loadDomain(slug) {
    if (!slug) return Promise.resolve({});
    if (indexBySlug[slug]) return Promise.resolve(indexBySlug[slug]);
    if (cache[slug]) return cache[slug];
    cache[slug] = fetch('/dc/expl/' + encodeURIComponent(slug) + '.json')
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (obj) { indexBySlug[slug] = obj || {}; return indexBySlug[slug]; })
      .catch(function () { indexBySlug[slug] = {}; return {}; });
    return cache[slug];
  }

  function findMatch(map, rawPrompt) {
    if (!map) return null;
    var key = normPrompt(rawPrompt);
    if (map[key]) return map[key];
    var fz = fuzzyKey(rawPrompt);
    var words = fz.split(' ').filter(function (w) { return w.length > 2; });
    if (!words.length) return null;
    var best = null, bestScore = 0;
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      var kf = fuzzyKey(keys[i]);
      if (kf === fz) return map[keys[i]];
      var hit = 0;
      for (var j = 0; j < words.length; j++) {
        if (kf.indexOf(words[j]) > -1) hit++;
      }
      var score = hit / words.length;
      if (score > bestScore && score >= 0.78) {
        bestScore = score;
        best = map[keys[i]];
      }
    }
    return best;
  }

  window.UfqMathExpl = {
    normPrompt: normPrompt,
    toDesmosLatex: toDesmosLatex,
    mountInDrawer: mountInDrawer,
    loadForQuestion: function (q) {
      if (!q) return Promise.resolve(null);
      if (q.explRaw && String(q.explRaw).trim().charAt(0) === '{') {
        try { return Promise.resolve(JSON.parse(q.explRaw)); } catch (e) { /* fall through */ }
      }
      var slug = q.slug || (q.raw && q.raw.subject_slug) || '';
      var promptText = (q.raw && q.raw.question_text) || q.stemRaw || q.stem || '';
      var trySlugs = slug ? [slug] : ['algebra', 'advanced-math', 'geometry', 'problem-solving', 'data-analysis'];
      return Promise.all(trySlugs.map(loadDomain)).then(function (maps) {
        for (var i = 0; i < maps.length; i++) {
          var hit = findMatch(maps[i], promptText);
          if (hit) return hit;
        }
        return q.explRaw || null;
      });
    }
  };
})();
