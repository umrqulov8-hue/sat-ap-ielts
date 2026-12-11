(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function mount(host) {
    if (!host || !window.Ufq) return;
    var U = window.Ufq;
    var filter = 'pending';
    var rows = [];

    function load() {
      U.rest('/rest/v1/success_stories?select=id,author_name,score_before,score_after,months,tips,status,created_at&order=created_at.desc&limit=100')
        .then(function (data) {
          rows = Array.isArray(data) ? data : [];
          render();
        })
        .catch(function () {
          rows = [];
          render();
        });
    }

    function setStatus(id, nextStatus, author) {
      U.rest('/rest/v1/success_stories?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: nextStatus })
      }).then(function () {
        if (typeof U.adminLog === 'function') {
          U.adminLog(nextStatus + ' success story #' + id + ' (' + author + ')', 'Moderation');
        }
        if (U.toast) U.toast('Story ' + nextStatus + '.', 'ok');
        load();
      }).catch(function (err) {
        if (U.toast) U.toast((err && err.message) || 'Could not update story.');
      });
    }

    function render() {
      var shown = filter === 'all' ? rows : rows.filter(function (r) { return r.status === filter; });
      var tabs = ['pending', 'approved', 'rejected', 'all'].map(function (k) {
        var cnt = k === 'all' ? rows.length : rows.filter(function (r) { return r.status === k; }).length;
        var active = filter === k;
        return '<button type="button" data-filter="' + k + '" style="min-height:34px;padding:0 14px;border-radius:999px;border:0;cursor:pointer;font:600 13px Inter Tight,sans-serif;background:' + (active ? '#003049' : '#F4F6F8') + ';color:' + (active ? '#fff' : '#003049') + '">' +
          k.charAt(0).toUpperCase() + k.slice(1) + ' (' + cnt + ')</button>';
      }).join('');

      var cards = shown.map(function (r) {
        var when = r.created_at ? new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
        return '<div style="padding:14px 16px;border-radius:16px;background:#FFFFFF;box-shadow:inset 0 0 0 1px rgba(0,48,73,.14);display:flex;flex-direction:column;gap:8px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<div><b>' + esc(r.author_name) + '</b> · ' + esc(r.score_before) + ' → ' + esc(r.score_after) + ' (' + esc(r.months) + ' mo)</div>' +
          '<span style="font-size:12px;color:rgba(0,48,73,.6)">' + esc(r.status) + ' · ' + esc(when) + '</span>' +
          '</div>' +
          '<div style="font-size:14px;line-height:1.45;color:#003049;white-space:pre-wrap;overflow-wrap:anywhere">' + esc(r.tips) + '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          (r.status !== 'approved' ? '<button type="button" data-approve="' + esc(r.id) + '" data-author="' + esc(r.author_name) + '" style="min-height:32px;padding:0 14px;border-radius:999px;border:0;background:#0F766E;color:#fff;font:600 12.5px Inter Tight,sans-serif;cursor:pointer">Approve</button>' : '') +
          (r.status !== 'rejected' ? '<button type="button" data-reject="' + esc(r.id) + '" data-author="' + esc(r.author_name) + '" style="min-height:32px;padding:0 14px;border-radius:999px;border:1px solid rgba(193,18,31,.35);background:transparent;color:#C1121F;font:600 12.5px Inter Tight,sans-serif;cursor:pointer">Reject</button>' : '') +
          '</div></div>';
      }).join('');

      host.innerHTML = '<div style="display:flex;flex-direction:column;gap:14px">' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' + tabs + '</div>' +
        (shown.length ? '<div style="display:flex;flex-direction:column;gap:10px">' + cards + '</div>' : '<div style="padding:18px;border-radius:14px;background:#F4F6F8;color:rgba(0,48,73,.68);font-size:14px">No stories in this queue.</div>') +
        '</div>';

      host.querySelectorAll('[data-filter]').forEach(function (b) {
        b.addEventListener('click', function () { filter = b.getAttribute('data-filter'); render(); });
      });
      host.querySelectorAll('[data-approve]').forEach(function (b) {
        b.addEventListener('click', function () { setStatus(b.getAttribute('data-approve'), 'approved', b.getAttribute('data-author')); });
      });
      host.querySelectorAll('[data-reject]').forEach(function (b) {
        b.addEventListener('click', function () { setStatus(b.getAttribute('data-reject'), 'rejected', b.getAttribute('data-author')); });
      });
    }

    load();
  }

  window.UfqAdminStories = { mount: mount };

  /* the tab's pane only exists while the tab is open: mount whenever it appears */
  var mounted = null;
  function watch() {
    var el = document.getElementById('ufq-admin-stories');
    if (el && el !== mounted) { mounted = el; mount(el); }
    else if (!el) mounted = null;
  }
  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
