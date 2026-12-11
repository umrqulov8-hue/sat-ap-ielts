/* Admin -> AI queue (F16: review AI-generated similar questions, Promote to bank or Dismiss).
   Mounts into #ufq-admin-ai-queue whenever that tab is open. */
(function () {
  'use strict';

  var host = null;
  var state = {
    loading: false,
    error: '',
    missingTable: false,
    items: [],
    subjects: [],
    busyId: 0
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function btn(label, cls, onClick) {
    var b = el('button', cls || 'ib', label);
    b.type = 'button';
    b.onclick = onClick;
    return b;
  }

  function isMissingTable(err) {
    var msg = String((err && err.message) || err || '');
    return (err && err.status === 404) || /PGRST20|42P01|relation.*does not exist/i.test(msg);
  }

  function toast(msg, kind) {
    if (window.Ufq && typeof window.Ufq.toast === 'function') window.Ufq.toast(msg, kind);
  }

  function logAction(action) {
    if (window.Ufq && typeof window.Ufq.adminLog === 'function') window.Ufq.adminLog(action, 'Content');
  }

  function load() {
    if (!window.Ufq || typeof window.Ufq.rest !== 'function') return;
    state.loading = true;
    state.error = '';
    state.missingTable = false;
    render();

    var qP = window.Ufq.rest('/rest/v1/ai_similar_queue?select=*&status=eq.pending&order=created_at.desc&limit=200')
      .catch(function (err) {
        if (isMissingTable(err)) { state.missingTable = true; return []; }
        throw err;
      });
    var subP = typeof window.Ufq.subjects === 'function'
      ? window.Ufq.subjects().catch(function () { return []; })
      : Promise.resolve([]);

    Promise.all([qP, subP]).then(function (res) {
      state.loading = false;
      state.items = Array.isArray(res[0]) ? res[0] : [];
      state.subjects = Array.isArray(res[1]) ? res[1] : [];
      render();
    }).catch(function (err) {
      state.loading = false;
      state.error = (err && err.message) || 'Could not load AI queue.';
      render();
    });
  }

  function resolveSubjectId(item) {
    var srcP = item.source_question_id
      ? window.Ufq.rest('/rest/v1/questions?select=subject_id,skill&id=eq.' + encodeURIComponent(item.source_question_id))
          .then(function (rows) { return rows && rows[0] ? rows[0] : null; })
          .catch(function () { return null; })
      : Promise.resolve(null);

    return srcP.then(function (src) {
      if (src && src.subject_id) return { subject_id: src.subject_id, skill: src.skill || item.domain || '' };
      var dom = String(item.domain || '').toLowerCase();
      var subs = state.subjects || [];
      var match = subs.filter(function (s) {
        var t = String(s.title || '').toLowerCase();
        var sl = String(s.slug || '').toLowerCase();
        return (dom && (t.indexOf(dom) >= 0 || dom.indexOf(t) >= 0 || sl.indexOf(dom) >= 0));
      })[0] || subs[0];
      return { subject_id: match ? match.id : null, skill: item.domain || '' };
    });
  }

  function promote(item) {
    if (!item || state.busyId) return;
    state.busyId = item.id;
    render();

    resolveSubjectId(item).then(function (meta) {
      if (!meta.subject_id) throw new Error('No matching subject found in bank.');
      var opts = Array.isArray(item.options) ? item.options : [];
      var isMcq = opts.length >= 2;
      var payload = {
        subject_id: meta.subject_id,
        question_text: item.stem,
        question_type: isMcq ? 'mcq' : 'written',
        options: isMcq ? opts : [],
        correct_index: isMcq ? (Number(item.correct_index) || 0) : 0,
        explanation: isMcq ? (item.explanation || '') : (item.answer || item.explanation || ''),
        difficulty: item.difficulty || 'medium',
        skill: meta.skill || ''
      };
      return window.Ufq.rest('/rest/v1/questions', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload)
      });
    }).then(function () {
      return window.Ufq.rest('/rest/v1/ai_similar_queue?id=eq.' + encodeURIComponent(item.id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'promoted' })
      });
    }).then(function () {
      state.busyId = 0;
      state.items = state.items.filter(function (x) { return x.id !== item.id; });
      logAction('Promoted AI question #' + item.id + ' to bank');
      toast('Promoted to question bank.', 'ok');
      render();
    }).catch(function (err) {
      state.busyId = 0;
      toast((err && err.message) || 'Could not promote question.');
      render();
    });
  }

  function dismiss(item) {
    if (!item || state.busyId) return;
    state.busyId = item.id;
    render();
    window.Ufq.rest('/rest/v1/ai_similar_queue?id=eq.' + encodeURIComponent(item.id), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'dismissed' })
    }).then(function () {
      state.busyId = 0;
      state.items = state.items.filter(function (x) { return x.id !== item.id; });
      logAction('Dismissed AI question #' + item.id);
      toast('Dismissed.', 'ok');
      render();
    }).catch(function (err) {
      state.busyId = 0;
      toast((err && err.message) || 'Could not dismiss item.');
      render();
    });
  }

  function render() {
    if (!host) return;
    host.innerHTML = '';

    var wrap = el('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px';

    var top = el('div', 'acard');
    top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap';
    var tl = el('div');
    tl.appendChild(el('span', 'cap', 'AI Similar Question Queue'));
    var sub = el('p', null, 'AI-generated practice questions wait here until an admin or editor promotes them into the official bank.');
    sub.style.cssText = 'margin:4px 0 0;font-size:13px;color:rgba(0,48,73,.72)';
    tl.appendChild(sub);
    top.appendChild(tl);
    top.appendChild(btn(state.loading ? 'Refreshing…' : 'Refresh', 'ib', load));
    wrap.appendChild(top);

    if (state.missingTable) {
      var note = el('div', 'acard', 'The ai_similar_queue table is not created yet. Run the Wave 3 SQL migration in Supabase first.');
      wrap.appendChild(note);
      host.appendChild(wrap);
      return;
    }

    if (state.error) {
      var errEl = el('div', 'acard', state.error);
      errEl.style.color = '#C1121F';
      wrap.appendChild(errEl);
      host.appendChild(wrap);
      return;
    }

    if (state.loading && !state.items.length) {
      wrap.appendChild(el('div', 'acard', 'Loading pending AI questions…'));
      host.appendChild(wrap);
      return;
    }

    if (!state.items.length) {
      wrap.appendChild(el('div', 'acard', 'No pending AI questions in the queue.'));
      host.appendChild(wrap);
      return;
    }

    state.items.forEach(function (item) {
      var card = el('div', 'acard');
      card.style.cssText = 'display:flex;flex-direction:column;gap:10px';

      var meta = el('div');
      meta.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap';
      var tags = el('div');
      tags.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';
      var aiPill = el('span', 'ktag', 'AI');
      aiPill.style.cssText = 'background:#EEF2F5;color:#003049;font-weight:700';
      tags.appendChild(aiPill);
      if (item.domain) tags.appendChild(el('span', 'ktag', item.domain));
      if (item.difficulty) tags.appendChild(el('span', 'ktag', item.difficulty));
      meta.appendChild(tags);

      var dt = item.created_at ? new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
      if (dt) {
        var dtEl = el('span', null, dt);
        dtEl.style.cssText = 'font-size:12px;color:rgba(0,48,73,.55)';
        meta.appendChild(dtEl);
      }
      card.appendChild(meta);

      var stemEl = el('div', null, item.stem);
      stemEl.style.cssText = 'font-size:14px;line-height:1.55;color:#003049;font-weight:500';
      card.appendChild(stemEl);

      var opts = Array.isArray(item.options) ? item.options : [];
      if (opts.length) {
        var ul = el('div');
        ul.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:6px';
        opts.forEach(function (o, idx) {
          var isCor = idx === Number(item.correct_index);
          var op = el('div', null, 'ABCD'[idx] + '. ' + o);
          op.style.cssText = 'padding:8px 10px;border-radius:10px;font-size:13px;' + (isCor ? 'background:#E6F4EA;color:#137333;font-weight:600' : 'background:#F4F6F8;color:#003049');
          ul.appendChild(op);
        });
        card.appendChild(ul);
      } else if (item.answer) {
        var ans = el('div', null, 'Grid-in answer: ' + item.answer);
        ans.style.cssText = 'padding:8px 10px;border-radius:10px;background:#E6F4EA;color:#137333;font-size:13px;font-weight:600;align-self:flex-start';
        card.appendChild(ans);
      }

      if (item.explanation) {
        var exp = el('div', null, item.explanation);
        exp.style.cssText = 'font-size:13px;color:rgba(0,48,73,.78);line-height:1.5';
        card.appendChild(exp);
      }

      var acts = el('div');
      acts.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:4px';
      var busy = state.busyId === item.id;
      var pBtn = btn(busy ? 'Working…' : 'Promote to bank', 'ib', function () { promote(item); });
      pBtn.style.cssText = 'background:#003049;color:#FFFFFF;border-color:#003049';
      pBtn.disabled = busy;
      var dBtn = btn('Dismiss', 'ib', function () { dismiss(item); });
      dBtn.disabled = busy;
      acts.appendChild(pBtn);
      acts.appendChild(dBtn);
      card.appendChild(acts);

      wrap.appendChild(card);
    });

    host.appendChild(wrap);
  }

  function mountIfNeeded() {
    var elHost = document.getElementById('ufq-admin-ai-queue');
    if (!elHost) { host = null; return; }
    if (elHost === host) return;
    host = elHost;
    load();
  }

  var obs = new MutationObserver(mountIfNeeded);
  if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  else document.addEventListener('DOMContentLoaded', function () {
    obs.observe(document.body, { childList: true, subtree: true });
    mountIfNeeded();
  });
  setTimeout(mountIfNeeded, 150);
})();
