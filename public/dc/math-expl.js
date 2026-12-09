/* AI Step-by-Step Math Explanation controller (ChatGPT / Gemini style via /api/ai) */
(function () {
  'use strict';

  var CACHE_PREFIX = 'ufq_ai_expl_v1:';
  var memCache = {};

  var SYSTEM_PROMPT = [
    'You are an expert Digital SAT Math tutor (clear, concise, step-by-step like ChatGPT/Gemini).',
    'Explain how to solve the given SAT Math question clearly so any student can follow.',
    'Rules:',
    '- Break the solution into clear numbered steps (**Step 1:**, **Step 2:**, ...).',
    '- Write all math expressions and equations in standard LaTeX wrapped in $...$ (inline) or $$...$$ (display), e.g. $\\frac{20}{p}$, $\\sqrt{33}$, $\\sin(30^\\circ)$.',
    '- If an image/diagram is attached, read the values/labels from the image carefully and reference them.',
    '- If a quick Desmos shortcut genuinely helps, add a brief **Desmos Tip:** at the end (only if accurate).',
    '- End with **Final Answer:** followed by the exact answer.',
    '- Keep it focused, accurate, and easy to scan.'
  ].join('\n');

  function hashKey(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function cacheKeyFor(q) {
    if (q && q.id) return CACHE_PREFIX + String(q.id);
    var txt = (q && ((q.raw && q.raw.question_text) || q.stemRaw || q.stem)) || '';
    return CACHE_PREFIX + hashKey(txt);
  }

  function readCache(key) {
    if (memCache[key]) return memCache[key];
    try {
      var v = localStorage.getItem(key);
      if (v) { memCache[key] = v; return v; }
    } catch (e) { /* ignore */ }
    return '';
  }

  function writeCache(key, val) {
    memCache[key] = val;
    try { localStorage.setItem(key, val); } catch (e) { /* ignore */ }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* Render inline text with **bold**, `code`, and $...$ math via Ufq.tex */
  function renderInline(line) {
    var parts = [];
    var s = String(line || '');
    /* Protect $...$ math segments first */
    var mathSegs = [];
    s = s.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, function (m, d, inl) {
      var idx = mathSegs.length;
      var texHtml = (window.Ufq && typeof window.Ufq.tex === 'function')
        ? window.Ufq.tex(d ? ('$$' + d + '$$') : ('$' + inl + '$'))
        : esc(m);
      mathSegs.push(d ? ('<div class="expl-math-blk">' + texHtml + '</div>') : texHtml);
      return '\u0000M' + idx + '\u0000';
    });
    s = esc(s);
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/`([^`\n]+)`/g, '<code class="expl-code">$1</code>');
    s = s.replace(/\u0000M(\d+)\u0000/g, function (_, idx) {
      return mathSegs[Number(idx)] || '';
    });
    return s;
  }

  function renderMarkdown(md) {
    var lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    var out = [];
    var inList = false;
    var flushList = function () {
      if (inList) { out.push('</ul>'); inList = false; }
    };

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].trim();
      if (!raw) { flushList(); continue; }

      /* Multi-line $$ ... $$ block */
      if (raw.indexOf('$$') === 0 && raw.lastIndexOf('$$') === 0) {
        flushList();
        var buf = [raw.slice(2)];
        while (i + 1 < lines.length) {
          i++;
          var nxt = lines[i];
          var endIdx = nxt.indexOf('$$');
          if (endIdx > -1) {
            buf.push(nxt.slice(0, endIdx));
            break;
          }
          buf.push(nxt);
        }
        var tex = '$$' + buf.join('\n').trim() + '$$';
        var rendered = (window.Ufq && typeof window.Ufq.tex === 'function') ? window.Ufq.tex(tex) : esc(tex);
        out.push('<div class="expl-math-blk">' + rendered + '</div>');
        continue;
      }

      if (/^#{1,4}\s+/.test(raw)) {
        flushList();
        out.push('<h4 class="expl-h">' + renderInline(raw.replace(/^#{1,4}\s+/, '')) + '</h4>');
        continue;
      }

      if (/^[-*•]\s+/.test(raw)) {
        if (!inList) { out.push('<ul class="expl-ul">'); inList = true; }
        out.push('<li>' + renderInline(raw.replace(/^[-*•]\s+/, '')) + '</li>');
        continue;
      }

      flushList();
      if (/^\*\*Final Answer/i.test(raw) || /^Final Answer\s*:/i.test(raw)) {
        out.push('<div class="expl-ans-box">' + renderInline(raw) + '</div>');
      } else if (/^\*\*Desmos Tip/i.test(raw) || /^Desmos Tip\s*:/i.test(raw)) {
        out.push('<div class="expl-tip-box">' + renderInline(raw) + '</div>');
      } else {
        out.push('<p class="expl-p">' + renderInline(raw) + '</p>');
      }
    }
    flushList();
    return out.join('');
  }

  function buildPrompt(q) {
    var stem = (q && ((q.raw && q.raw.question_text) || q.stemRaw || q.stem)) || '';
    var parts = ['Question:\n' + stem];
    if (q && q.note) parts.push('Figure note: ' + q.note);
    if (q && !q.written && Array.isArray(q.optsRaw) && q.optsRaw.length) {
      var letters = 'ABCD';
      parts.push('Choices:\n' + q.optsRaw.map(function (c, i) { return letters[i] + ') ' + c; }).join('\n'));
    }
    if (q && q.c) parts.push('Correct Answer: ' + q.c);
    return parts.join('\n\n');
  }

  function fetchExplanation(q, forceRefresh) {
    var key = cacheKeyFor(q);
    if (!forceRefresh) {
      var cached = readCache(key);
      if (cached) return Promise.resolve(cached);
    }
    if (!window.Ufq || typeof window.Ufq.ai !== 'function') {
      return Promise.reject(new Error('AI service is not ready.'));
    }
    var userPrompt = buildPrompt(q);
    var img = (q && q.fig) ? q.fig : '';
    return window.Ufq.ai(SYSTEM_PROMPT, userPrompt, 1000, img).then(function (text) {
      if (text) writeCache(key, text);
      return text;
    });
  }

  function mountInDrawer(q, bodyEl, forceRefresh) {
    if (!bodyEl) return Promise.resolve();
    bodyEl.innerHTML = '<div class="expl-loading"><span class="expl-spin"></span><span>Solving step-by-step with AI…</span></div>';
    return fetchExplanation(q, forceRefresh).then(function (md) {
      bodyEl.innerHTML =
        '<div class="expl-md">' + renderMarkdown(md) + '</div>' +
        '<div class="expl-foot-row"><button type="button" class="tool" id="ufq-expl-regen">↻ Regenerate</button></div>';
      var btn = document.getElementById('ufq-expl-regen');
      if (btn) {
        btn.onclick = function () { mountInDrawer(q, bodyEl, true); };
      }
    }).catch(function (err) {
      var fallback = (q && q.explRaw) ? ('<div class="expl-md">' + renderMarkdown(q.explRaw) + '</div>') : '';
      bodyEl.innerHTML =
        '<p class="expl-err">' + esc((err && err.message) || 'Could not generate explanation.') + '</p>' +
        fallback +
        '<div class="expl-foot-row"><button type="button" class="tool" id="ufq-expl-retry">Try again</button></div>';
      var btn = document.getElementById('ufq-expl-retry');
      if (btn) {
        btn.onclick = function () { mountInDrawer(q, bodyEl, true); };
      }
    });
  }

  window.UfqMathExpl = {
    mountInDrawer: mountInDrawer,
    renderMarkdown: renderMarkdown
  };
})();
