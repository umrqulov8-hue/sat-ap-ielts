/* Admin -> Feedback Inbox: review user bug reports, ideas, and content issues.
   Drawn into #ufq-admin-feedback whenever that tab is open. */
(function () {
  'use strict';
  var U, rows = null, profiles = {}, host = null;
  var filterStatus = 'all', filterKind = 'all', counts = null;

  var STATUSES = [
    ['all', 'All'],
    ['new', 'New'],
    ['seen', 'Seen'],
    ['fixed', 'Fixed'],
    ['wontfix', "Won't fix"]
  ];
  var KINDS = [
    ['all', 'All'],
    ['bug', 'Bug'],
    ['idea', 'Idea'],
    ['content', 'Content'],
    ['other', 'Other']
  ];
  var STATUS_STYLE = {
    'new': 'background:#FDECEC;color:#C1121F',
    seen: 'background:#EEF2F5;color:#003049',
    fixed: 'background:#E6F4EA;color:#137333',
    wontfix: 'background:#F4F6F8;color:rgba(0,48,73,.65)'
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function btn(cls, label, fn) {
    var b = el('button', cls, label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function fmtDate(iso) {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString(); } catch (e) { return String(iso); }
  }
  function labelFor(list, val) {
    for (var i = 0; i < list.length; i++) {
      if (list[i][0] === val) return list[i][1];
    }
    return val || '';
  }

  function emitCounts(c) {
    counts = c || computeCounts(Array.isArray(rows) ? rows : []);
    try {
      window.dispatchEvent(new CustomEvent('ufq:feedback-count', { detail: counts }));
    } catch (e) { /* ignore */ }
  }
  function computeCounts(list) {
    var out = { 'new': 0, seen: 0, fixed: 0, wontfix: 0, total: list.length };
    list.forEach(function (r) {
      if (r && r.status && out[r.status] !== undefined) out[r.status] += 1;
    });
    return out;
  }
  function refreshCounts() {
    if (!U) return;
    U.rest('/rest/v1/rpc/feedback_counts', { method: 'POST', body: '{}', keepCache: true })
      .then(function (c) { emitCounts(c); })
      .catch(function () { emitCounts(null); });
  }

  function loadProfiles(list) {
    var seen = {}, ids = [];
    (list || []).forEach(function (r) {
      if (r.user_id && !profiles[r.user_id] && !seen[r.user_id]) {
        seen[r.user_id] = true;
        ids.push(r.user_id);
      }
    });
    if (!ids.length) return Promise.resolve();
    return U.rest('/rest/v1/profiles?select=id,email,display_name&id=in.(' + ids.slice(0, 100).join(',') + ')', { keepCache: true })
      .then(function (ps) {
        (ps || []).forEach(function (p) { if (p && p.id) profiles[p.id] = p; });
      })
      .catch(function () { /* profiles lookup is best-effort */ });
  }

  function load() {
    U.rest('/rest/v1/feedback?select=id,user_id,page,kind,body,status,admin_note,reply,replied_at,created_at&order=created_at.desc&limit=300', { keepCache: true })
      .catch(function (err) {
        var msg = String((err && err.message) || err || '');
        if (err && (err.status === 400 || err.status === 404 || /column|reply|PGRST/i.test(msg))) {
          return U.rest('/rest/v1/feedback?select=id,user_id,page,kind,body,status,admin_note,created_at&order=created_at.desc&limit=300', { keepCache: true });
        }
        return Promise.reject(err);
      })
      .then(function (r) {
        rows = r || [];
        refreshCounts();
        loadProfiles(rows).then(draw);
      }, function () {
        rows = false;
        draw();
      });
  }

  function openUserDetail(userId) {
    if (!userId) return;
    try {
      window.dispatchEvent(new CustomEvent('ufq:open-user-detail', {
        detail: { userId: userId, user_id: userId }
      }));
    } catch (e) { /* ignore */ }
  }

  function renderFilterBar() {
    var wrap = el('div', 'acard');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:12px;padding:16px 18px';

    var sRow = el('div');
    sRow.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';
    sRow.appendChild(el('span', 'cap', 'Status'));
    STATUSES.forEach(function (pair) {
      var val = pair[0], label = pair[1];
      if (counts && counts[val] !== undefined) label += ' (' + counts[val] + ')';
      var b = btn('sg', label, function () { filterStatus = val; draw(); });
      b.setAttribute('aria-pressed', filterStatus === val ? 'true' : 'false');
      sRow.appendChild(b);
    });

    var kRow = el('div');
    kRow.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';
    kRow.appendChild(el('span', 'cap', 'Kind'));
    KINDS.forEach(function (pair) {
      var val = pair[0], label = pair[1];
      var b = btn('sg', label, function () { filterKind = val; draw(); });
      b.setAttribute('aria-pressed', filterKind === val ? 'true' : 'false');
      kRow.appendChild(b);
    });

    var top = el('div');
    top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap';
    top.appendChild(sRow);
    top.appendChild(btn('ib xs', 'Refresh', function () { rows = null; draw(); load(); }));

    wrap.appendChild(top);
    wrap.appendChild(kRow);
    return wrap;
  }

  function renderItem(r) {
    var card = el('div', 'acard');
    card.style.cssText = 'display:flex;flex-direction:column;gap:12px;padding:18px';

    var meta = el('div');
    meta.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';

    var stPill = el('span', 'pill', labelFor(STATUSES, r.status));
    stPill.style.cssText = STATUS_STYLE[r.status] || STATUS_STYLE.seen;
    meta.appendChild(stPill);

    meta.appendChild(el('span', 'ktag', labelFor(KINDS, r.kind)));
    if (r.page) meta.appendChild(el('span', 'ktag', r.page));

    if (r.user_id) {
      var p = profiles[r.user_id];
      var userLabel = (p && (p.email || p.display_name)) ? (p.email || p.display_name) : r.user_id.slice(0, 8) + '…';
      var uBtn = btn('ib xs', userLabel, function () { openUserDetail(r.user_id); });
      uBtn.title = 'Open user detail (' + r.user_id + ')';
      meta.appendChild(uBtn);
    } else {
      meta.appendChild(el('span', 'ktag', 'Anonymous'));
    }

    var dateEl = el('small', '', fmtDate(r.created_at));
    dateEl.style.cssText = 'margin-left:auto;color:rgba(0,48,73,.6);font-size:12px';
    meta.appendChild(dateEl);
    card.appendChild(meta);

    var msg = el('div', '', r.body || '');
    msg.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px;line-height:1.55;color:#003049';
    card.appendChild(msg);

    var ctrl = el('div');
    ctrl.style.cssText = 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding-top:4px;border-top:1px solid rgba(0,48,73,.08)';

    var sel = el('select', 'ainp');
    sel.style.cssText = 'width:auto;min-width:130px;min-height:40px;height:40px';
    sel.setAttribute('aria-label', 'Feedback status');
    STATUSES.slice(1).forEach(function (pair) {
      var opt = el('option', '', pair[1]);
      opt.value = pair[0];
      if (r.status === pair[0]) opt.selected = true;
      sel.appendChild(opt);
    });

    var note = el('input', 'ainp');
    note.type = 'text';
    note.value = r.admin_note || '';
    note.placeholder = 'Admin note (private)…';
    note.setAttribute('aria-label', 'Admin note');
    note.style.cssText = 'flex:1;min-width:180px;min-height:40px;height:40px';

    var replyInp = el('textarea', 'ainp');
    replyInp.rows = 1;
    replyInp.value = r.reply || '';
    replyInp.placeholder = 'Reply to user…';
    replyInp.setAttribute('aria-label', 'Reply to user');
    replyInp.style.cssText = 'flex:1.2;min-width:200px;min-height:40px;padding:9px 12px;resize:vertical';

    var saveBtn = btn('ib strong', 'Save', function () {
      var nextStatus = sel.value;
      var nextNote = note.value.trim();
      var nextReply = replyInp.value.trim();
      var prevNote = (r.admin_note || '').trim();
      var prevReply = (r.reply || '').trim();
      var replyChanged = nextReply !== prevReply;
      var noteChanged = nextNote !== prevNote;

      saveBtn.disabled = true;

      var op;
      if (replyChanged || nextReply) {
        op = U.rest('/rest/v1/rpc/feedback_reply', {
          method: 'POST',
          body: JSON.stringify({ p_id: r.id, p_reply: nextReply, p_status: nextStatus })
        }).catch(function (err) {
          var msg = String((err && err.message) || err || '');
          if (err && (err.status === 404 || /404|PGRST202|could not find|does not exist/i.test(msg))) {
            var patch = { status: nextStatus, reply: nextReply };
            if (nextReply && replyChanged) patch.replied_at = new Date().toISOString();
            return U.rest('/rest/v1/feedback?id=eq.' + r.id, {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify(patch)
            });
          }
          return Promise.reject(err);
        }).then(function () {
          if (!noteChanged) return;
          return U.rest('/rest/v1/feedback?id=eq.' + r.id, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ admin_note: nextNote })
          });
        });
      } else {
        op = U.rest('/rest/v1/feedback?id=eq.' + r.id, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ status: nextStatus, admin_note: nextNote })
        });
      }

      op.then(function () {
        r.status = nextStatus;
        r.admin_note = nextNote;
        r.reply = nextReply;
        if (nextReply && replyChanged) r.replied_at = new Date().toISOString();
        saveBtn.disabled = false;
        if (U.adminLog) {
          var parts = ['updated feedback #' + r.id + ' -> ' + nextStatus];
          if (replyChanged && nextReply) parts.push('replied');
          else if (noteChanged) parts.push('note updated');
          U.adminLog(parts.join(' · '), 'Content');
        }
        refreshCounts();
        U.toast('Feedback updated.', 'ok');
        draw();
      }, function (e) {
        saveBtn.disabled = false;
        U.toast((e && e.message) || 'Could not update feedback.');
      });
    });

    ctrl.appendChild(sel);
    ctrl.appendChild(note);
    ctrl.appendChild(replyInp);
    ctrl.appendChild(saveBtn);
    card.appendChild(ctrl);

    return card;
  }

  function draw() {
    if (!host || !host.isConnected) return;
    host.textContent = '';
    host.style.cssText = 'display:flex;flex-direction:column;gap:14px';
    if (rows === null) {
      host.appendChild(el('p', '', 'Loading…'));
      return;
    }
    if (rows === false) {
      host.appendChild(el('p', '', 'The feedback table is not available yet. Run supabase/migrations/20261212_admin_v2.sql in the Supabase SQL Editor, then reload.'));
      return;
    }

    host.appendChild(renderFilterBar());

    var filtered = rows.filter(function (r) {
      if (filterStatus !== 'all' && r.status !== filterStatus) return false;
      if (filterKind !== 'all' && r.kind !== filterKind) return false;
      return true;
    });

    if (!filtered.length) {
      var empty = el('p', '', 'No feedback matches these filters.');
      empty.style.cssText = 'margin:0;padding:20px;text-align:center;color:rgba(0,48,73,.6)';
      host.appendChild(empty);
      return;
    }

    filtered.forEach(function (r) {
      host.appendChild(renderItem(r));
    });
  }

  function watch() {
    var now = document.getElementById('ufq-admin-feedback');
    if (now && now !== host && window.Ufq) {
      host = now;
      U = window.Ufq;
      rows = null;
      draw();
      load();
    } else if (!now) {
      host = null;
    }
  }

  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
