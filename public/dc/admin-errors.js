/* Admin -> Errors: client-side error tracking grouped by message with Resolved toggle.
   Mounts into #ufq-admin-errors whenever that tab is open. */
(function () {
  'use strict';

  var host = null;
  var state = {
    loading: false,
    rows: [],
    filter: 'open',
    error: '',
    missing: false,
    busyKey: '',
    expanded: {}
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

  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return String(iso); }
  }

  function groupRows(rows) {
    var map = {};
    (rows || []).forEach(function (r) {
      var key = String(r.message || 'Unknown error');
      if (!map[key]) {
        map[key] = {
          key: key,
          message: key,
          count: 0,
          first: r.created_at,
          last: r.created_at,
          pages: {},
          stack: r.stack || '',
          ids: [],
          allResolved: true
        };
      }
      var g = map[key];
      g.count++;
      g.ids.push(r.id);
      if (r.page) g.pages[r.page] = 1;
      if (r.created_at && (!g.first || r.created_at < g.first)) g.first = r.created_at;
      if (r.created_at && (!g.last || r.created_at > g.last)) g.last = r.created_at;
      if (!g.stack && r.stack) g.stack = r.stack;
      if (!r.resolved) g.allResolved = false;
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
      return String(b.last || '').localeCompare(String(a.last || ''));
    });
  }

  function load() {
    if (!window.Ufq || !window.Ufq.rest) return;
    state.loading = true;
    state.error = '';
    state.missing = false;
    render();
    window.Ufq.rest('/rest/v1/client_errors?select=id,page,message,stack,ua,resolved,resolved_at,created_at&order=created_at.desc&limit=400')
      .then(function (rows) {
        state.loading = false;
        state.rows = Array.isArray(rows) ? rows : [];
        render();
      })
      .catch(function (err) {
        state.loading = false;
        var msg = String((err && err.message) || err || '');
        if (/404|PGRST20|42P01|relation.*does not exist/i.test(msg)) {
          state.missing = true;
          state.error = 'Run migration 20261215_v4_wave1.sql in Supabase to enable client error tracking.';
        } else {
          state.error = msg || 'Could not load client errors.';
        }
        render();
      });
  }

  function toggleResolved(group) {
    if (!window.Ufq || !window.Ufq.rest || !group.ids.length) return;
    var next = !group.allResolved;
    state.busyKey = group.key;
    render();
    var idList = group.ids.join(',');
    window.Ufq.rest('/rest/v1/client_errors?id=in.(' + idList + ')', {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ resolved: next, resolved_at: next ? new Date().toISOString() : null })
    }).then(function () {
      state.rows = state.rows.map(function (r) {
        return group.ids.indexOf(r.id) >= 0 ? Object.assign({}, r, { resolved: next }) : r;
      });
      state.busyKey = '';
      if (window.Ufq.adminLog) {
        window.Ufq.adminLog((next ? 'resolved' : 'reopened') + ' client error "' + group.message.slice(0, 60) + '"', 'Settings');
      }
      render();
    }).catch(function (err) {
      state.busyKey = '';
      if (window.Ufq.toast) window.Ufq.toast((err && err.message) || 'Could not update error status.');
      render();
    });
  }

  function render() {
    if (!host) return;
    host.textContent = '';

    var wrap = el('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px';

    var top = el('div', 'tbar');
    var segs = el('div', 'segs');
    [['open', 'Open'], ['resolved', 'Resolved'], ['all', 'All']].forEach(function (t) {
      var b = btn(t[1], 'sg', function () { state.filter = t[0]; render(); });
      b.setAttribute('aria-pressed', state.filter === t[0] ? 'true' : 'false');
      segs.appendChild(b);
    });
    var refresh = btn(state.loading ? 'Loading…' : 'Refresh', 'ghost', load);
    refresh.style.marginLeft = 'auto';
    refresh.disabled = state.loading;
    top.appendChild(segs);
    top.appendChild(refresh);
    wrap.appendChild(top);

    if (state.error) {
      var errCard = el('div', 'acard');
      errCard.style.background = state.missing ? '#F6DDB0' : '#FBE3E5';
      errCard.style.color = state.missing ? '#780000' : '#C1121F';
      errCard.textContent = state.error;
      wrap.appendChild(errCard);
      host.appendChild(wrap);
      return;
    }

    var groups = groupRows(state.rows).filter(function (g) {
      if (state.filter === 'open') return !g.allResolved;
      if (state.filter === 'resolved') return g.allResolved;
      return true;
    });

    if (!groups.length && !state.loading) {
      var empty = el('div', 'acard');
      empty.textContent = state.filter === 'open' ? 'No open client errors.' : 'No matching client errors.';
      empty.style.color = 'rgba(0,48,73,.65)';
      wrap.appendChild(empty);
      host.appendChild(wrap);
      return;
    }

    groups.forEach(function (g) {
      var card = el('div', 'acard');
      card.style.cssText = 'display:flex;flex-direction:column;gap:10px;min-width:0';

      var head = el('div');
      head.style.cssText = 'display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap';

      var title = el('div');
      title.style.cssText = 'display:flex;flex-direction:column;gap:4px;min-width:0;flex:1';
      var msg = el('b', '', g.message);
      msg.style.cssText = 'font-size:15px;color:#003049;overflow-wrap:anywhere';
      var meta = el('span', '', g.count + ' occurrences · first ' + fmtDate(g.first) + ' · last ' + fmtDate(g.last));
      meta.style.cssText = 'font-size:12px;color:rgba(0,48,73,.65)';
      title.appendChild(msg);
      title.appendChild(meta);

      var acts = el('div');
      acts.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap';
      var badge = el('span', 'pill ' + (g.allResolved ? 'p-live' : 'p-flagged'), g.allResolved ? 'Resolved' : 'Open');
      var resBtn = btn(state.busyKey === g.key ? 'Saving…' : (g.allResolved ? 'Reopen' : 'Mark resolved'), 'ib', function () { toggleResolved(g); });
      resBtn.disabled = state.busyKey === g.key;
      acts.appendChild(badge);
      acts.appendChild(resBtn);
      head.appendChild(title);
      head.appendChild(acts);
      card.appendChild(head);

      var pages = Object.keys(g.pages);
      if (pages.length) {
        var prow = el('div');
        prow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
        pages.slice(0, 8).forEach(function (pg) {
          prow.appendChild(el('span', 'ktag', pg));
        });
        card.appendChild(prow);
      }

      if (g.stack) {
        var showStack = !!state.expanded[g.key];
        var tog = btn(showStack ? 'Hide stack' : 'Show stack', 'lnk2', function () {
          state.expanded[g.key] = !showStack;
          render();
        });
        tog.style.alignSelf = 'flex-start';
        card.appendChild(tog);
        if (showStack) {
          var pre = el('pre', '', g.stack);
          pre.style.cssText = 'margin:0;padding:12px;border-radius:12px;background:#F1F4F7;color:#003049;font-size:12px;overflow-x:auto;white-space:pre-wrap;word-break:break-word';
          card.appendChild(pre);
        }
      }

      wrap.appendChild(card);
    });

    host.appendChild(wrap);
  }

  function mount() {
    var now = document.getElementById('ufq-admin-errors');
    if (now === host) return;
    host = now;
    if (host) {
      if (!state.rows.length && !state.loading && !state.error) load();
      else render();
    }
  }

  var obs = new MutationObserver(mount);
  obs.observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
