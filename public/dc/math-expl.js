/* Desmos-first Math Explanation renderer + crisp SVG coordinate plotter */
(function () {
  'use strict';

  var cache = {};
  var indexBySlug = {};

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

  function formatDesmosExpr(s) {
    return esc(String(s == null ? '' : s)
      .replace(/x_1/g, 'x₁').replace(/y_1/g, 'y₁')
      .replace(/\^2\b/g, '²').replace(/\^3\b/g, '³')
      .replace(/\*/g, ' · '));
  }

  /* Safe math expression evaluator for plotting y = f(x) */
  function compileFn(expr) {
    try {
      var s = String(expr || '')
        .replace(/\^/g, '**')
        .replace(/\bpi\b/gi, 'Math.PI')
        .replace(/\be\b/g, 'Math.E')
        .replace(/\bsqrt\s*\(/gi, 'Math.sqrt(')
        .replace(/\babs\s*\(/gi, 'Math.abs(')
        .replace(/\bsin\s*\(/gi, 'Math.sin(')
        .replace(/\bcos\s*\(/gi, 'Math.cos(')
        .replace(/\btan\s*\(/gi, 'Math.tan(')
        .replace(/\bln\s*\(/gi, 'Math.log(')
        .replace(/\blog\s*\(/gi, 'Math.log10(')
        .replace(/(\d)(x|\()/gi, '$1*$2')
        .replace(/(\))(x|\d|\()/gi, '$1*$2')
        .replace(/\bx\s*\(/gi, 'x*(');
      if (/[^0-9xX+\-*/().,\sMathPIEsincostanlgqrab]/.test(s.replace(/Math\.\w+/g, ''))) return null;
      var fn = new Function('x', 'return (' + s + ');');
      fn(0);
      return fn;
    } catch (e) {
      return null;
    }
  }

  /* Nice grid step for axis ticks */
  function niceStep(span) {
    var raw = span / 6;
    if (raw <= 0 || !isFinite(raw)) return 2;
    var pow = Math.pow(10, Math.floor(Math.log10(raw)));
    var f = raw / pow;
    if (f <= 1.2) return pow;
    if (f <= 2.5) return 2 * pow;
    if (f <= 5.5) return 5 * pow;
    return 10 * pow;
  }

  function renderSvgPlot(g) {
    if (!g) return '';
    var xmin = Array.isArray(g.xlim) ? Number(g.xlim[0]) : -10;
    var xmax = Array.isArray(g.xlim) ? Number(g.xlim[1]) : 10;
    var ymin = Array.isArray(g.ylim) ? Number(g.ylim[0]) : -10;
    var ymax = Array.isArray(g.ylim) ? Number(g.ylim[1]) : 10;

    /* Auto-expand bounds so points, circles, and segments never clip at edges */
    (g.circles || []).forEach(function (c) {
      var pad = Math.max(1.5, c.r * 0.25);
      xmin = Math.min(xmin, c.cx - c.r - pad);
      xmax = Math.max(xmax, c.cx + c.r + pad);
      ymin = Math.min(ymin, c.cy - c.r - pad);
      ymax = Math.max(ymax, c.cy + c.r + pad);
    });
    (g.points || []).forEach(function (p) {
      var px = Math.max(2, (xmax - xmin) * 0.14);
      var py = Math.max(2, (ymax - ymin) * 0.14);
      xmin = Math.min(xmin, p.x - px);
      xmax = Math.max(xmax, p.x + px);
      ymin = Math.min(ymin, p.y - py);
      ymax = Math.max(ymax, p.y + py);
    });
    (g.segments || []).forEach(function (s) {
      xmin = Math.min(xmin, s.x1 - 1.5, s.x2 - 1.5);
      xmax = Math.max(xmax, s.x1 + 1.5, s.x2 + 1.5);
      ymin = Math.min(ymin, s.y1 - 1.5, s.y2 - 1.5);
      ymax = Math.max(ymax, s.y1 + 1.5, s.y2 + 1.5);
    });

    if (!(xmax > xmin)) { xmin = -10; xmax = 10; }
    if (!(ymax > ymin)) { ymin = -10; ymax = 10; }

    var W = 320, H = 240, PAD = 18;
    var sx = function (x) { return PAD + ((x - xmin) / (xmax - xmin)) * (W - 2 * PAD); };
    var sy = function (y) { return H - PAD - ((y - ymin) / (ymax - ymin)) * (H - 2 * PAD); };
    var ux = (W - 2 * PAD) / (xmax - xmin);
    var uy = (H - 2 * PAD) / (ymax - ymin);

    var out = [];
    out.push('<svg class="expl-svg" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Desmos coordinate graph">');
    out.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" rx="10" fill="#ffffff"/>');

    /* Gridlines */
    var xStep = niceStep(xmax - xmin);
    var yStep = niceStep(ymax - ymin);
    out.push('<g stroke="#e2e8f0" stroke-width="1">');
    for (var gx = Math.ceil(xmin / xStep) * xStep; gx <= xmax; gx += xStep) {
      var xPx = sx(gx).toFixed(1);
      out.push('<line x1="' + xPx + '" y1="' + PAD + '" x2="' + xPx + '" y2="' + (H - PAD) + '"/>');
    }
    for (var gy = Math.ceil(ymin / yStep) * yStep; gy <= ymax; gy += yStep) {
      var yPx = sy(gy).toFixed(1);
      out.push('<line x1="' + PAD + '" y1="' + yPx + '" x2="' + (W - PAD) + '" y2="' + yPx + '"/>');
    }
    out.push('</g>');

    /* Axes */
    if (ymin <= 0 && ymax >= 0) {
      var ay = sy(0).toFixed(1);
      out.push('<line x1="' + PAD + '" y1="' + ay + '" x2="' + (W - PAD) + '" y2="' + ay + '" stroke="#64748b" stroke-width="1.5"/>');
    }
    if (xmin <= 0 && xmax >= 0) {
      var ax = sx(0).toFixed(1);
      out.push('<line x1="' + ax + '" y1="' + PAD + '" x2="' + ax + '" y2="' + (H - PAD) + '" stroke="#64748b" stroke-width="1.5"/>');
    }

    /* Circles (drawn as ellipse in pixel space if aspect ratio differs) */
    (g.circles || []).forEach(function (c) {
      var col = c.color || '#6042a6';
      var cx = sx(c.cx).toFixed(1), cy = sy(c.cy).toFixed(1);
      var rx = (c.r * ux).toFixed(1), ry = (c.r * uy).toFixed(1);
      out.push('<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="rgba(96,66,166,0.07)" stroke="' + esc(col) + '" stroke-width="2.4"/>');
    });

    /* Curves y = f(x) */
    (g.curves || []).forEach(function (cv) {
      var fn = compileFn(cv.fn);
      if (!fn) return;
      var col = cv.color || '#2d70b3';
      var N = 120;
      var d = '';
      var penDown = false;
      for (var i = 0; i <= N; i++) {
        var xv = xmin + (i / N) * (xmax - xmin);
        var yv;
        try { yv = fn(xv); } catch (e) { yv = NaN; }
        if (!isFinite(yv) || yv < ymin - (ymax - ymin) * 0.4 || yv > ymax + (ymax - ymin) * 0.4) {
          penDown = false;
          continue;
        }
        var px = sx(xv).toFixed(1), py = sy(yv).toFixed(1);
        d += (penDown ? ' L ' : ' M ') + px + ' ' + py;
        penDown = true;
      }
      if (d) {
        out.push('<path d="' + d.trim() + '" fill="none" stroke="' + esc(col) + '" stroke-width="2.5" stroke-linecap="round"' + (cv.dashed ? ' stroke-dasharray="6 4"' : '') + '/>');
      }
    });

    /* Segments (e.g. radius, shift arrow, height) with offset label */
    (g.segments || []).forEach(function (s) {
      var col = s.color || '#C1121F';
      var x1 = sx(s.x1), y1 = sy(s.y1), x2 = sx(s.x2), y2 = sy(s.y2);
      out.push('<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + esc(col) + '" stroke-width="2.2"' + (s.dashed ? ' stroke-dasharray="5 3"' : '') + '/>');
      if (s.label) {
        var mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        var dx = x2 - x1, dy = y2 - y1;
        var isVert = Math.abs(dx) < Math.abs(dy);
        var lx = isVert ? mx - 10 : mx;
        var ly = isVert ? my : my - 10;
        var anchor = isVert ? 'end' : 'middle';
        if (lx < PAD + 36) { lx = mx + 10; anchor = 'start'; }
        out.push('<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '" font-size="11.5" font-weight="800" fill="' + esc(col) + '" stroke="#ffffff" stroke-width="4" paint-order="stroke" stroke-linejoin="round">' + esc(s.label) + '</text>');
      }
    });

    /* Points + smart non-clipping haloed labels */
    (g.points || []).forEach(function (p) {
      var col = p.color || '#003049';
      var px = sx(p.x), py = sy(p.y);
      out.push('<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="4.5" fill="' + esc(col) + '" stroke="#ffffff" stroke-width="1.8"/>');
      if (p.label) {
        var anchor = px > W - 88 ? 'end' : 'start';
        var tx = px + (anchor === 'end' ? -8 : 8);
        var ty = py < 28 ? py + 15 : (py > H - 22 ? py - 9 : py - 7);
        out.push('<text x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" text-anchor="' + anchor + '" font-size="11.5" font-weight="700" fill="' + esc(col) + '" stroke="#ffffff" stroke-width="4" paint-order="stroke" stroke-linejoin="round">' + esc(p.label) + '</text>');
      }
    });

    out.push('</svg>');
    return out.join('');
  }

  function renderHtml(data) {
    if (!data) return '<p class="expl-note">Explanation is not available for this question yet.</p>';
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) {
        return '<div class="expl-plain">' + cleanTex(data) + '</div>';
      }
    }
    var html = '';
    if (data.note) {
      html += '<p class="expl-note">' + cleanTex(data.note) + '</p>';
    }
    if (Array.isArray(data.lines) && data.lines.length) {
      html += '<div class="desmos-box">';
      html += '<div class="desmos-bar"><span>Desmos Graphing Calculator</span><span>' + data.lines.length + (data.lines.length === 1 ? ' line' : ' lines') + '</span></div>';
      data.lines.forEach(function (ln, idx) {
        var dot = ln.color ? '<span class="d-dot" style="background:' + esc(ln.color) + '"></span>' : '';
        html += '<div class="d-row">';
        html += '<div class="d-num">' + (idx + 1) + dot + '</div>';
        html += '<div class="d-cell">';
        html += '<div class="d-expr">' + formatDesmosExpr(ln.expr) + '</div>';
        if (ln.out) html += '<div class="d-out">' + cleanTex(ln.out) + '</div>';
        if (ln.hint) html += '<div class="d-hint">' + cleanTex(ln.hint) + '</div>';
        html += '</div></div>';
      });
      html += '</div>';
    }
    if (data.graph) {
      html += '<div class="expl-graph-wrap">' + renderSvgPlot(data.graph) + (data.graph.caption ? '<div class="expl-graph-cap">' + cleanTex(data.graph.caption) + '</div>' : '') + '</div>';
    }
    if (data.ans) {
      html += '<div class="expl-ans"><span class="expl-ans-lbl">Final Answer</span><span class="expl-ans-val">' + cleanTex(data.ans) + '</span></div>';
    }
    return html;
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

  function fuzzyKey(s) {
    return normPrompt(s).replace(/\\frac|\\sqrt|\\cdot|\\times|\$|[{}\[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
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
    renderHtml: renderHtml,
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
