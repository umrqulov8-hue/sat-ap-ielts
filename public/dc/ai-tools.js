/* Shared AI tools for UFQ Wave 3 (F16, F17, F18, F19, F47).
   Exposes window.UfqAI:
   - similarQuestion(q)
   - explainResult(stats, attemptId)
   - suggestMistakeType(q)
   - summarizeText(text, meta)
   - reviewStatement(draft, title)
   - renderCard(opts) / badgeRow(reportContext) / openReportModal(context) */
(function () {
  'use strict';

  var MISTAKE_TYPES = ['Calculation', 'Misread', "Didn't know", 'Ran out of time', 'Guessed wrong'];
  var RESULT_CACHE_PREFIX = 'ufq_ai_result_v1:';
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, kind) {
    if (window.Ufq && typeof window.Ufq.toast === 'function') {
      window.Ufq.toast(msg, kind);
    }
  }

  function currentUser() {
    return window.Ufq && typeof window.Ufq.user === 'function' ? window.Ufq.user() : null;
  }

  function callApi(body) {
    if (window.Ufq && typeof window.Ufq.aiCall === 'function') {
      return window.Ufq.aiCall(body);
    }
    var sess = null;
    try { sess = JSON.parse(localStorage.getItem('satap_session') || 'null'); } catch (e) { /* ignore */ }
    return fetch('/api/ai', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + ((sess && sess.access_token) || '')
      },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || 'AI error');
        return j;
      });
    });
  }

  function stripHtml(html) {
    var d = document.createElement('div');
    d.innerHTML = String(html || '');
    return (d.textContent || d.innerText || '').replace(/\s+/g, ' ').trim();
  }

  function parseJsonSafe(raw) {
    var s = String(raw || '').trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    var first = s.indexOf('{');
    var last = s.lastIndexOf('}');
    if (first >= 0 && last > first) s = s.slice(first, last + 1);
    return JSON.parse(s);
  }

  function injectStyles() {
    if (document.getElementById('ufq-ai-tools-css')) return;
    var st = document.createElement('style');
    st.id = 'ufq-ai-tools-css';
    st.textContent = [
      '.ufq-ai-card{margin-top:12px;padding:16px 18px;border-radius:16px;background:#FFFFFF;border:1px solid rgba(0,48,73,.14);color:#003049;font-family:"Inter Tight",sans-serif}',
      '.ufq-ai-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap}',
      '.ufq-ai-head-l{display:flex;align-items:center;gap:8px;font-weight:600;font-size:14px;color:#003049}',
      '.ufq-ai-pill{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:#EEF2F5;color:#003049;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}',
      '.ufq-ai-report{background:none;border:0;padding:0;cursor:pointer;font:600 12px "Inter Tight",sans-serif;color:rgba(0,48,73,.68);text-decoration:underline;text-underline-offset:2px}',
      '.ufq-ai-report:hover{color:#C1121F}',
      '.ufq-ai-body{font-size:14px;line-height:1.6;color:#003049}',
      '.ufq-ai-modal-bg{position:fixed;inset:0;z-index:9999;background:rgba(0,48,73,.42);display:grid;place-items:center;padding:16px}',
      '.ufq-ai-modal{width:100%;max-width:440px;background:#FFFFFF;border-radius:20px;padding:22px;box-shadow:0 24px 60px rgba(0,48,73,.22);color:#003049;font-family:"Inter Tight",sans-serif}',
      '.ufq-ai-modal h3{margin:0 0 8px;font-size:18px;font-weight:600}',
      '.ufq-ai-modal textarea{width:100%;min-height:92px;padding:10px 12px;border-radius:12px;border:1px solid rgba(0,48,73,.2);font:inherit;font-size:14px;color:#003049;resize:vertical}',
      '.ufq-ai-modal-act{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}',
      '.ufq-ai-btn{min-height:38px;padding:0 16px;border-radius:999px;border:0;cursor:pointer;font:600 13px "Inter Tight",sans-serif}',
      '.ufq-ai-btn.pri{background:#003049;color:#FFFFFF}',
      '.ufq-ai-btn.sec{background:#EEF2F5;color:#003049}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  function openReportModal(context) {
    injectStyles();
    var u = currentUser();
    if (!u || !u.id) {
      toast('Sign in to report AI content.');
      return;
    }
    var bg = document.createElement('div');
    bg.className = 'ufq-ai-modal-bg';
    bg.setAttribute('role', 'dialog');
    bg.setAttribute('aria-modal', 'true');
    bg.innerHTML =
      '<div class="ufq-ai-modal">' +
      '<h3>Report AI output</h3>' +
      '<p style="margin:0 0 12px;font-size:13px;color:rgba(0,48,73,.72)">Tell us what looked wrong or off so we can review it.</p>' +
      '<textarea placeholder="e.g. Wrong math step, unclear wording, or off-topic…" aria-label="Report details"></textarea>' +
      '<div class="ufq-ai-modal-act">' +
      '<button type="button" class="ufq-ai-btn sec" data-act="cancel">Cancel</button>' +
      '<button type="button" class="ufq-ai-btn pri" data-act="send">Send report</button>' +
      '</div></div>';

    var ta = bg.querySelector('textarea');
    var sendBtn = bg.querySelector('[data-act="send"]');
    var cancelBtn = bg.querySelector('[data-act="cancel"]');
    function close() { if (bg.parentNode) bg.parentNode.removeChild(bg); }
    cancelBtn.onclick = close;
    bg.onclick = function (e) { if (e.target === bg) close(); };

    sendBtn.onclick = function () {
      var note = (ta.value || '').trim();
      var summary = '[AI Report] ' + String(context || 'AI output').slice(0, 160) + (note ? ' — ' + note : '');
      sendBtn.disabled = true;
      sendBtn.textContent = 'Sending…';
      window.Ufq.rest('/rest/v1/feedback', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          user_id: u.id,
          page: (typeof location !== 'undefined' ? location.pathname : '') || '',
          kind: 'content',
          body: summary.slice(0, 1500)
        })
      }).then(function () {
        close();
        toast('Thanks — report sent.', 'ok');
      }).catch(function (err) {
        sendBtn.disabled = false;
        sendBtn.textContent = 'Send report';
        toast((err && err.message) || 'Could not send report.');
      });
    };

    document.body.appendChild(bg);
    if (ta) ta.focus();
  }

  function badgeRow(title, reportContext) {
    injectStyles();
    var head = document.createElement('div');
    head.className = 'ufq-ai-head';

    var left = document.createElement('div');
    left.className = 'ufq-ai-head-l';
    var pill = document.createElement('span');
    pill.className = 'ufq-ai-pill';
    pill.textContent = 'AI';
    left.appendChild(pill);
    if (title) {
      var t = document.createElement('span');
      t.textContent = title;
      left.appendChild(t);
    }

    var rep = document.createElement('button');
    rep.type = 'button';
    rep.className = 'ufq-ai-report';
    rep.textContent = 'Report';
    rep.onclick = function () { openReportModal(reportContext || title || 'AI output'); };

    head.appendChild(left);
    head.appendChild(rep);
    return head;
  }

  function renderCard(opts) {
    injectStyles();
    var o = opts || {};
    var card = document.createElement('div');
    card.className = 'ufq-ai-card' + (o.className ? ' ' + o.className : '');
    card.appendChild(badgeRow(o.title || '', o.reportContext || o.title || 'AI output'));
    var body = document.createElement('div');
    body.className = 'ufq-ai-body';
    if (o.bodyEl) body.appendChild(o.bodyEl);
    else if (o.bodyHtml) body.innerHTML = o.bodyHtml;
    else body.textContent = o.bodyText || '';
    card.appendChild(body);
    if (o.mountEl) {
      o.mountEl.innerHTML = '';
      o.mountEl.appendChild(card);
    }
    return card;
  }

  /* F16: Generate a similar question and queue it as pending in ai_similar_queue (never auto-publishes) */
  function similarQuestion(q) {
    var item = q || {};
    var stemText = stripHtml(item.stemRaw || item.stem || item.question_text || '');
    var domain = String(item.domain || item.subject || item.skill || 'SAT').trim();
    var difficulty = String(item.difficulty || 'medium').trim().toLowerCase();
    if (['easy', 'medium', 'hard'].indexOf(difficulty) < 0) difficulty = 'medium';
    var isMath = !item.english && (item.section === 'math' || /math|algebra|geometry|trigonometry|function|equation/i.test(domain));

    var prompt = [
      'Section: ' + (isMath ? 'SAT Math' : 'SAT Reading & Writing'),
      'Domain/Skill: ' + domain,
      'Difficulty: ' + difficulty,
      'Type: ' + (item.written ? 'Grid-in (student-produced response, options=[])' : 'Multiple choice (4 options)'),
      'Original Question: ' + stemText.slice(0, 1200)
    ].join('\n');

    return callApi({
      purpose: 'similar_question',
      prompt: prompt,
      isMath: isMath
    }).then(function (res) {
      var parsed = res.question || parseJsonSafe(res.content);
      var u = currentUser();
      if (u && u.id && window.Ufq && typeof window.Ufq.rest === 'function') {
        var srcId = item.id && UUID_RE.test(String(item.id)) ? String(item.id) : null;
        window.Ufq.rest('/rest/v1/ai_similar_queue', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            user_id: u.id,
            source_question_id: srcId,
            domain: domain.slice(0, 80),
            difficulty: difficulty,
            stem: parsed.stem,
            options: parsed.options || [],
            correct_index: Number(parsed.correct_index) || 0,
            answer: String(parsed.answer || ''),
            explanation: String(parsed.explanation || ''),
            status: 'pending'
          })
        }).catch(function () { /* degrade gracefully if migration not run */ });
      }
      return parsed;
    });
  }

  /* F17: Explain my mock result (cached per attempt in localStorage) */
  function explainResult(stats, attemptId) {
    var cacheKey = attemptId ? RESULT_CACHE_PREFIX + String(attemptId) : '';
    if (cacheKey) {
      try {
        var cached = localStorage.getItem(cacheKey);
        if (cached) return Promise.resolve({ content: cached, cached: true });
      } catch (e) { /* ignore */ }
    }
    var payload = stats || {};
    var prompt = [
      'Total score: ' + (payload.score || 0) + ' / ' + (payload.total || 0),
      'Duration (min): ' + (payload.minutes || 0),
      'Domain breakdown: ' + JSON.stringify(payload.domains || []),
      'Top missed skills: ' + JSON.stringify(payload.missedSkills || []),
      'Module breakdown: ' + JSON.stringify(payload.modules || [])
    ].join('\n');

    return callApi({
      purpose: 'result_summary',
      prompt: prompt
    }).then(function (res) {
      var content = String(res.content || '').trim();
      if (cacheKey && content) {
        try { localStorage.setItem(cacheKey, content); } catch (e) { /* ignore */ }
      }
      return { content: content, cached: false };
    });
  }

  /* F18: Suggest mistake type */
  function suggestMistakeType(q) {
    var item = q || {};
    var prompt = [
      'Subject/Domain: ' + String(item.subject || item.domain || ''),
      'Question: ' + stripHtml(item.stem || item.question_text || '').slice(0, 900),
      'Student answer: ' + String(item.userAnswer || item.selected || '(blank)'),
      'Correct answer: ' + String(item.correctAnswer || item.answer || '')
    ].join('\n');

    return callApi({
      purpose: 'mistake_type',
      prompt: prompt
    }).then(function (res) {
      var label = res.mistake_type || '';
      var reason = res.reason || '';
      if (!label) {
        try {
          var parsed = parseJsonSafe(res.content);
          label = parsed.mistake_type || '';
          reason = parsed.reason || '';
        } catch (e) { /* ignore */ }
      }
      var match = MISTAKE_TYPES.filter(function (t) {
        return t.toLowerCase() === String(label || '').trim().toLowerCase();
      })[0] || "Didn't know";
      return { mistake_type: match, reason: String(reason || '').trim() };
    });
  }

  /* F19: Summarize Book Box text (up to 12k chars) */
  function summarizeText(text, meta) {
    var chunk = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 12000);
    if (!chunk) return Promise.reject(new Error('No text to summarize.'));
    var header = meta && meta.title ? ('Title: ' + meta.title + (meta.chapter ? ' — ' + meta.chapter : '') + '\n\n') : '';
    return callApi({
      purpose: 'text_summary',
      prompt: (header + chunk).slice(0, 12400)
    }).then(function (res) {
      return { content: String(res.content || '').trim() };
    });
  }

  /* F47: Personal statement structured review (at most 3 suggested edits, never rewrites whole essay) */
  function reviewStatement(draft, title) {
    var text = String(draft || '').trim();
    if (text.length < 40) return Promise.reject(new Error('Write at least a few sentences first.'));
    var prompt = (title ? 'Title: ' + String(title).trim() + '\n\n' : '') + 'Draft:\n' + text.slice(0, 16000);
    return callApi({
      purpose: 'personal_statement',
      prompt: prompt
    }).then(function (res) {
      var parsed = parseJsonSafe(res.content);
      var edits = Array.isArray(parsed.suggested_edits) ? parsed.suggested_edits.slice(0, 3) : [];
      return {
        clarity: String(parsed.clarity || ''),
        specificity: String(parsed.specificity || ''),
        story: String(parsed.story || ''),
        length: String(parsed.length || ''),
        grammar: String(parsed.grammar || ''),
        suggested_edits: edits
      };
    });
  }

  window.UfqAI = {
    MISTAKE_TYPES: MISTAKE_TYPES,
    similarQuestion: similarQuestion,
    explainResult: explainResult,
    suggestMistakeType: suggestMistakeType,
    summarizeText: summarizeText,
    reviewStatement: reviewStatement,
    renderCard: renderCard,
    badgeRow: badgeRow,
    openReportModal: openReportModal,
    esc: esc
  };
})();
