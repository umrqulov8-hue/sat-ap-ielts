/* Admin → Reports: review reported chat messages, dismiss reports, delete messages, mute or suspend authors.
   Drawn into #ufq-admin-reports whenever that tab is open. */
(function () {
  'use strict';

  var U = null;
  var host = null;
  var state = { loading: true, error: '', reports: [], storage: null, role: '' };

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

  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || isNaN(bytes) || bytes < 0) return null;
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }

  function emitCount(count) {
    try {
      window.dispatchEvent(new CustomEvent('ufq:reports-count', { detail: count }));
    } catch (e) { /* ignore */ }
  }

  function rpc(name, params) {
    return U.rest('/rest/v1/rpc/' + name, {
      method: 'POST',
      body: JSON.stringify(params || {})
    });
  }

  function logAction(action) {
    if (U && typeof U.adminLog === 'function') {
      U.adminLog(action, 'Moderation');
    }
  }

  function nickTag(item, fallback) {
    if (item && item.nick) return '@' + String(item.nick).replace(/^@/, '');
    return fallback || 'unknown';
  }

  function toast(msg) {
    if (U && typeof U.toast === 'function') U.toast(msg);
  }

  function errMsg(err, fallback) {
    return (err && err.message) || fallback || 'Something went wrong.';
  }

  function loadRole() {
    if (state.role) return Promise.resolve(state.role);
    var me = U && typeof U.user === 'function' ? U.user() : null;
    if (!me || !me.id) return Promise.resolve('');
    return U.rest('/rest/v1/profiles?select=role&id=eq.' + encodeURIComponent(me.id))
      .then(function (rows) {
        var r = rows && rows[0] && rows[0].role ? String(rows[0].role).toLowerCase() : '';
        state.role = r;
        return r;
      })
      .catch(function () { return ''; });
  }

  function load() {
    if (!U) return;
    state.loading = true;
    state.error = '';
    draw();
    Promise.all([loadRole(), rpc('chat_reports_list', {})])
      .then(function (res) {
        var data = res[1];
        var list = Array.isArray(data) ? data : (data && Array.isArray(data.reports) ? data.reports : []);
        state.reports = list;
        state.storage = data && typeof data.storage === 'number' ? data.storage : null;
        state.loading = false;
        state.error = '';
        emitCount(list.length);
        draw();
      })
      .catch(function (err) {
        state.loading = false;
        state.error = errMsg(err, 'Could not load reported messages.');
        draw();
      });
  }

  function canSuspend() {
    return state.role === 'admin' || state.role === 'owner';
  }

  function handleDismiss(item, button) {
    button.disabled = true;
    rpc('chat_report_dismiss', { p_id: item.id })
      .then(function () {
        logAction('dismissed report on message #' + item.id + ' by ' + nickTag(item));
        toast('Report dismissed.');
        load();
      })
      .catch(function (err) {
        button.disabled = false;
        toast(errMsg(err, 'Could not dismiss report.'));
      });
  }

  function handleDelete(item, button) {
    if (!window.confirm('Delete reported message #' + item.id + ' by ' + (item.nick || 'this user') + '? This cannot be undone.')) return;
    button.disabled = true;
    rpc('chat_delete_message', { p_id: item.id })
      .then(function () {
        logAction('deleted reported message #' + item.id + ' by ' + nickTag(item));
        toast('Message deleted.');
        load();
      })
      .catch(function (err) {
        button.disabled = false;
        toast(errMsg(err, 'Could not delete message.'));
      });
  }

  function handleMute(item, button) {
    var userId = item.userId || item.user_id || '';
    if (!userId) {
      toast('Author ID is unavailable for this report.');
      return;
    }
    if (!item.chatId) {
      toast('Chat ID is unavailable for this report.');
      return;
    }
    button.disabled = true;
    rpc('chat_mute', { p_chat: item.chatId, p_user: userId, p_muted: true })
      .then(function () {
        logAction('muted ' + nickTag(item, userId) + ' in ' + (item.chat || item.chatId));
        toast((item.nick || 'Author') + ' muted in ' + (item.chat || 'this chat') + '.');
        button.disabled = false;
      })
      .catch(function (err) {
        button.disabled = false;
        toast(errMsg(err, 'Could not mute author.'));
      });
  }

  function handleSuspend(item, button) {
    if (!canSuspend()) return;
    var userId = item.userId || item.user_id || '';
    if (!userId) {
      toast('Author ID is unavailable for this report.');
      return;
    }
    if (!window.confirm('Suspend ' + (item.nick || 'this user') + ' from Ufq? They will be signed out and blocked from signing in.')) return;
    button.disabled = true;
    rpc('admin_set_suspended', { target: userId, flag: true })
      .then(function () {
        logAction('suspended ' + nickTag(item, userId) + ' from reports');
        toast((item.nick || 'User') + ' suspended.');
        button.disabled = false;
      })
      .catch(function (err) {
        button.disabled = false;
        toast(errMsg(err, 'Could not suspend user.'));
      });
  }

  function renderHeader() {
    var top = el('div', 'acard');
    top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:#F1F4F7;box-shadow:inset 0 0 0 1px rgba(0,48,73,.12)';

    var left = el('div');
    left.style.cssText = 'display:flex;flex-direction:column;gap:4px';
    var cap = el('span', 'cap', 'Community moderation');
    cap.style.color = '#003049';
    left.appendChild(cap);

    var summaryParts = [state.reports.length + ' reported ' + (state.reports.length === 1 ? 'message' : 'messages')];
    var storageText = formatBytes(state.storage);
    if (storageText !== null) summaryParts.push('Chat media storage: ' + storageText);
    var sub = el('span', '', summaryParts.join(' · '));
    sub.style.cssText = 'font-size:14px;color:#003049;font-weight:600';
    left.appendChild(sub);

    top.appendChild(left);

    var refreshBtn = btn('sg', 'Refresh', load);
    refreshBtn.style.cssText = 'background:#FFFFFF;color:#003049;box-shadow:inset 0 0 0 1px rgba(0,48,73,.15)';
    top.appendChild(refreshBtn);

    return top;
  }

  function renderReportCard(item) {
    var card = el('div', 'acard');
    card.style.cssText = 'display:flex;flex-direction:column;gap:12px;background:#FFFFFF;box-shadow:inset 0 0 0 1px rgba(0,48,73,.12)';

    var head = el('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap';

    var meta = el('div');
    meta.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';

    var idTag = el('span', 'cap', '#' + item.id);
    idTag.style.cssText = 'color:#669BBC;font-weight:700';
    meta.appendChild(idTag);

    var author = el('b', '', item.nick || 'Unknown user');
    author.style.color = '#003049';
    meta.appendChild(author);

    var roomText = item.chat ? ('in ' + item.chat) : (item.chatId ? ('in ' + item.chatId) : '');
    if (roomText) {
      var room = el('span', '', roomText);
      room.style.cssText = 'font-size:13px;color:rgba(0,48,73,.72)';
      meta.appendChild(room);
    }

    if (item.chatId) {
      var roomId = el('span', '', '(' + String(item.chatId).slice(0, 8) + ')');
      roomId.style.cssText = 'font-size:12px;color:rgba(0,48,73,.5)';
      roomId.title = item.chatId;
      meta.appendChild(roomId);
    }

    head.appendChild(meta);

    var badges = el('div');
    badges.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';

    var kindBadge = el('span', '', String(item.kind || 'text').toUpperCase());
    kindBadge.style.cssText = 'padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.04em;background:#F1F4F7;color:#003049';
    badges.appendChild(kindBadge);

    var count = Number(item.count) || 1;
    var countBadge = el('span', '', count + ' ' + (count === 1 ? 'report' : 'reports'));
    countBadge.style.cssText = 'padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;background:#F6DDB0;color:#780000';
    badges.appendChild(countBadge);

    head.appendChild(badges);
    card.appendChild(head);

    var bodyBox = el('div');
    bodyBox.style.cssText = 'padding:12px 14px;border-radius:12px;background:#F1F4F7;color:#003049;font-size:14px;line-height:1.5;word-break:break-word';
    var msgText = item.text && String(item.text).trim()
      ? item.text
      : '[' + (item.kind || 'message') + ' without text]';
    bodyBox.textContent = msgText;
    card.appendChild(bodyBox);

    var actions = el('div');
    actions.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';

    var dismissBtn = btn('sg', 'Dismiss', function () { handleDismiss(item, dismissBtn); });
    dismissBtn.style.cssText = 'background:#F1F4F7;color:#003049';
    actions.appendChild(dismissBtn);

    var deleteBtn = btn('sg', 'Delete message', function () { handleDelete(item, deleteBtn); });
    deleteBtn.style.cssText = 'background:#C1121F;color:#FFFFFF';
    actions.appendChild(deleteBtn);

    var muteBtn = btn('sg', 'Mute author', function () { handleMute(item, muteBtn); });
    muteBtn.style.cssText = 'background:#669BBC;color:#FFFFFF';
    actions.appendChild(muteBtn);

    if (canSuspend()) {
      var suspendBtn = btn('sg', 'Suspend author', function () { handleSuspend(item, suspendBtn); });
      suspendBtn.style.cssText = 'background:#780000;color:#FFFFFF';
      actions.appendChild(suspendBtn);
    }

    card.appendChild(actions);
    return card;
  }

  function draw() {
    if (!host || !host.isConnected) return;
    host.textContent = '';
    host.style.cssText = 'display:flex;flex-direction:column;gap:14px';

    if (state.loading) {
      var loadingCard = el('div', 'acard', 'Loading reported messages…');
      loadingCard.style.cssText = 'color:#003049;background:#F1F4F7';
      host.appendChild(loadingCard);
      return;
    }

    if (state.error) {
      var errCard = el('div', 'acard');
      errCard.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:#F6DDB0;color:#780000;box-shadow:none';
      errCard.appendChild(el('span', '', state.error));
      var retry = btn('sg', 'Try again', load);
      retry.style.cssText = 'background:#780000;color:#FFFFFF';
      errCard.appendChild(retry);
      host.appendChild(errCard);
      return;
    }

    host.appendChild(renderHeader());

    if (!state.reports.length) {
      var empty = el('div', 'acard', 'No reported messages.');
      empty.style.cssText = 'color:rgba(0,48,73,.72);background:#FFFFFF;text-align:center;padding:28px';
      host.appendChild(empty);
      return;
    }

    state.reports.forEach(function (item) {
      host.appendChild(renderReportCard(item));
    });
  }

  function watch() {
    var now = document.getElementById('ufq-admin-reports');
    if (now && now !== host && window.Ufq) {
      host = now;
      U = window.Ufq;
      load();
    } else if (!now) {
      host = null;
    }
  }

  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
