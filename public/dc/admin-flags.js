/* Admin -> Flags: review automated spam_flags, suspend accounts or dismiss flags.
   Mounts into #ufq-admin-flags whenever that tab is open. */
(function () {
  'use strict';

  var U = null;
  var host = null;
  var state = {
    loading: true,
    error: '',
    flags: [],
    profiles: {},
    filter: 'open',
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

  function toast(msg, kind) {
    if (U && typeof U.toast === 'function') U.toast(msg, kind);
  }

  function logAction(action) {
    if (U && typeof U.adminLog === 'function') {
      U.adminLog(action, 'Moderation');
    }
  }

  function formatTime(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString();
    } catch (e) {
      return String(iso);
    }
  }

  function formatEvidence(ev) {
    if (!ev || typeof ev !== 'object') return String(ev || '');
    var keys = Object.keys(ev);
    if (!keys.length) return '';
    return keys.map(function (k) {
      var val = ev[k];
      if (val && typeof val === 'object') {
        try { val = JSON.stringify(val); } catch (e) { val = String(val); }
      }
      return k + ': ' + val;
    }).join(' · ');
  }

  function userLabel(userId) {
    if (!userId) return 'Unknown user';
    var p = state.profiles[userId];
    if (p) {
      var parts = [];
      if (p.nickname) parts.push('@' + String(p.nickname).replace(/^@/, ''));
      else if (p.display_name) parts.push(p.display_name);
      if (p.email) parts.push(p.email);
      if (parts.length) return parts.join(' · ');
    }
    return userId;
  }

  function loadProfiles(userIds) {
    var missing = userIds.filter(function (id) { return id && !state.profiles[id]; });
    if (!missing.length || !U || typeof U.rest !== 'function') return Promise.resolve();
    var inList = missing.map(encodeURIComponent).join(',');
    return U.rest('/rest/v1/profiles?select=id,nickname,display_name,email,suspended&id=in.(' + inList + ')')
      .then(function (rows) {
        if (Array.isArray(rows)) {
          rows.forEach(function (r) {
            if (r && r.id) state.profiles[r.id] = r;
          });
        }
      })
      .catch(function () { /* non-fatal */ });
  }

  function load() {
    if (!U || typeof U.rest !== 'function') return;
    state.loading = true;
    state.error = '';
    draw();

    U.rest('/rest/v1/spam_flags?select=*&order=created_at.desc&limit=100')
      .then(function (rows) {
        var list = Array.isArray(rows) ? rows : [];
        state.flags = list;
        var ids = [];
        list.forEach(function (f) {
          if (f && f.user_id && ids.indexOf(f.user_id) === -1) ids.push(f.user_id);
        });
        return loadProfiles(ids);
      })
      .then(function () {
        state.loading = false;
        state.error = '';
        draw();
      })
      .catch(function (err) {
        state.loading = false;
        state.error = (err && err.message) || 'Could not load spam flags.';
        draw();
      });
  }

  function updateFlagStatus(id, status) {
    return U.rest('/rest/v1/spam_flags?id=eq.' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: status }),
    });
  }

  function handleDismiss(item, button) {
    button.disabled = true;
    updateFlagStatus(item.id, 'dismissed')
      .then(function () {
        logAction('dismissed spam flag #' + item.id + ' for ' + userLabel(item.user_id));
        toast('Flag dismissed.', 'ok');
        load();
      })
      .catch(function (err) {
        button.disabled = false;
        toast((err && err.message) || 'Could not dismiss flag.', 'err');
      });
  }

  function handleSuspend(item, button) {
    if (!item.user_id) {
      toast('User ID is unavailable for this flag.', 'err');
      return;
    }
    var label = userLabel(item.user_id);
    if (!window.confirm('Suspend ' + label + ' from Ufq? They will be signed out and blocked from signing in.')) return;
    button.disabled = true;
    U.rest('/rest/v1/rpc/admin_set_suspended', {
      method: 'POST',
      body: JSON.stringify({ target: item.user_id, flag: true }),
    })
      .then(function () {
        return updateFlagStatus(item.id, 'suspended');
      })
      .then(function () {
        logAction('suspended ' + label + ' from spam flag #' + item.id);
        toast('User suspended.', 'ok');
        load();
      })
      .catch(function (err) {
        button.disabled = false;
        toast((err && err.message) || 'Could not suspend user.', 'err');
      });
  }

  function statusBadge(status) {
    var s = String(status || 'open').toLowerCase();
    var b = el('span', '', s.toUpperCase());
    var colors = s === 'suspended'
      ? 'background:#FEE2E2;color:#C1121F;'
      : s === 'dismissed'
        ? 'background:#E2E8F0;color:#475569;'
        : 'background:#FEF3C7;color:#92400E;';
    b.style.cssText =
      'display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;' +
      'font-size:11px;font-weight:700;letter-spacing:.04em;' + colors;
    return b;
  }

  function draw() {
    if (!host || !host.isConnected) return;
    host.textContent = '';
    host.style.cssText = 'display:flex;flex-direction:column;gap:14px';

    var top = el('div', 'acard');
    top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:#F1F4F7;box-shadow:inset 0 0 0 1px rgba(0,48,73,.12)';

    var left = el('div');
    left.style.cssText = 'display:flex;flex-direction:column;gap:4px';
    var cap = el('span', 'cap', 'Spam flags');
    cap.style.color = '#003049';
    left.appendChild(cap);

    var openCount = state.flags.filter(function (f) { return f.status === 'open'; }).length;
    var sub = el('span', '', openCount + ' open · ' + state.flags.length + ' total');
    sub.style.cssText = 'font-size:14px;color:#003049;font-weight:600';
    left.appendChild(sub);
    top.appendChild(left);

    var controls = el('div');
    controls.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';
    ['open', 'all', 'dismissed', 'suspended'].forEach(function (fKey) {
      var fb = btn('sg', fKey.charAt(0).toUpperCase() + fKey.slice(1), function () {
        state.filter = fKey;
        draw();
      });
      fb.setAttribute('aria-pressed', state.filter === fKey ? 'true' : 'false');
      controls.appendChild(fb);
    });
    var refreshBtn = btn('sg', 'Refresh', load);
    refreshBtn.style.cssText = 'background:#FFFFFF;color:#003049;box-shadow:inset 0 0 0 1px rgba(0,48,73,.15)';
    controls.appendChild(refreshBtn);
    top.appendChild(controls);
    host.appendChild(top);

    if (state.error) {
      var errBox = el('div', 'acard', state.error);
      errBox.style.cssText = 'background:#FEE2E2;color:#991B1B;border:1px solid rgba(193,18,31,.25);font-size:14px;font-weight:600';
      host.appendChild(errBox);
    }

    if (state.loading) {
      var ld = el('p', '', 'Loading spam flags…');
      ld.style.cssText = 'margin:0;padding:12px 4px;color:rgba(0,48,73,.65);font-size:14px';
      host.appendChild(ld);
      return;
    }

    var visible = state.filter === 'all'
      ? state.flags
      : state.flags.filter(function (f) { return f.status === state.filter; });

    if (!visible.length) {
      var empty = el('div', 'acard', 'No ' + (state.filter === 'all' ? '' : state.filter + ' ') + 'spam flags.');
      empty.style.cssText = 'background:#FFFFFF;color:rgba(0,48,73,.65);font-size:14px;box-shadow:inset 0 0 0 1px rgba(0,48,73,.12)';
      host.appendChild(empty);
      return;
    }

    visible.forEach(function (item) {
      var card = el('div', 'acard');
      card.style.cssText = 'display:flex;flex-direction:column;gap:10px;background:#FFFFFF;box-shadow:inset 0 0 0 1px rgba(0,48,73,.12)';

      var head = el('div');
      head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap';

      var meta = el('div');
      meta.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';
      var idTag = el('span', 'cap', '#' + item.id);
      idTag.style.cssText = 'color:#669BBC;font-weight:700';
      meta.appendChild(idTag);
      var who = el('b', '', userLabel(item.user_id));
      who.style.color = '#003049';
      meta.appendChild(who);
      meta.appendChild(statusBadge(item.status));
      head.appendChild(meta);

      var timeEl = el('small', '', formatTime(item.created_at));
      timeEl.style.color = 'rgba(0,48,73,.6)';
      head.appendChild(timeEl);
      card.appendChild(head);

      var reasonEl = el('div', '', item.reason || 'Flagged activity');
      reasonEl.style.cssText = 'font-size:15px;font-weight:600;color:#003049';
      card.appendChild(reasonEl);

      var evText = formatEvidence(item.evidence);
      if (evText) {
        var evEl = el('pre', '', evText);
        evEl.style.cssText =
          'margin:0;padding:10px 12px;border-radius:10px;background:#F8FAFC;' +
          'border:1px solid rgba(0,48,73,.09);font-size:12.5px;color:#003049;' +
          'white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,SFMono-Regular,Menlo,monospace';
        card.appendChild(evEl);
      }

      if (item.status === 'open') {
        var actions = el('div');
        actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:2px';

        var suspBtn = btn('ib', 'Suspend', function () { handleSuspend(item, suspBtn); });
        suspBtn.style.cssText = 'background:#C1121F;color:#FFFFFF;border-color:#C1121F';

        var dismBtn = btn('ib', 'Dismiss', function () { handleDismiss(item, dismBtn); });

        actions.appendChild(suspBtn);
        actions.appendChild(dismBtn);
        card.appendChild(actions);
      }

      host.appendChild(card);
    });
  }

  function watch() {
    U = window.Ufq || null;
    var now = document.getElementById('ufq-admin-flags');
    if (now && now !== host) {
      host = now;
      draw();
      load();
    } else if (!now) {
      host = null;
    }
  }

  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
