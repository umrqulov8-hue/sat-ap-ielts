/* Admin -> Announcements: create, edit, schedule, toggle and delete site-wide banners.
   Drawn into #ufq-admin-announce whenever that tab is open. The database only lets admins write. */
(function () {
  'use strict';
  var U, rows = null, statsMap = null, statsAvailable = false, editing = null, host = null;

  var LEVEL_STYLE = {
    info: { bg: '#669BBC', fg: '#003049', label: 'Info' },
    warning: { bg: '#F6DDB0', fg: '#780000', label: 'Warning' },
    warn: { bg: '#F6DDB0', fg: '#780000', label: 'Warning' },
    success: { bg: '#003049', fg: '#F1F4F7', label: 'Success' }
  };
  var AUDIENCE_LABEL = { all: 'All users', students: 'Students', teachers: 'Teachers' };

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
  function field(label, node) {
    var l = el('label', 'flab', label);
    l.appendChild(node);
    return l;
  }
  function input(value, placeholder, type) {
    var i = el('input', 'ainp');
    i.type = type || 'text';
    i.value = value || '';
    i.placeholder = placeholder || '';
    return i;
  }
  function selectEl(options, value) {
    var s = el('select', 'ainp');
    options.forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      if (opt.value === value) o.selected = true;
      s.appendChild(o);
    });
    return s;
  }
  function normLevel(lvl) {
    if (lvl === 'warn') return 'warning';
    return LEVEL_STYLE[lvl] ? lvl : 'info';
  }
  function toLocalInput(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function toIsoOrNull(val) {
    if (!val) return null;
    var d = new Date(val);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function clearCache() {
    var keys = ['ufq_ann_cache', 'ufq_announcements', 'ufq_announce', 'ufq_announce_cache'];
    try { localStorage.removeItem('ufq_ann_cache'); } catch (e) { /* storage blocked */ }
    [window.localStorage, window.sessionStorage].forEach(function (store) {
      if (!store) return;
      try {
        keys.forEach(function (k) { store.removeItem(k); });
        Object.keys(store).forEach(function (k) {
          if (/announce/i.test(k) && !/dismiss/i.test(k)) store.removeItem(k);
        });
      } catch (e) { /* storage blocked */ }
    });
  }
  function logAction(msg) {
    if (U && typeof U.adminLog === 'function') {
      U.adminLog(msg, 'Settings');
    }
  }
  function isTableMissing(err) {
    if (!err) return false;
    var msg = String(err.message || err || '');
    return err.status === 404 || err.status === 400 || /404|400|does not exist|PGRST205|schema cache/i.test(msg);
  }

  function load() {
    var annReq = U.rest('/rest/v1/announcements?select=id,title,body,level,audience,active,starts_at,ends_at,created_by,created_at&order=created_at.desc&limit=200');
    var statsReq = U.rest('/rest/v1/rpc/admin_announcement_stats', { method: 'POST', body: '{}' })
      .then(function (data) { return Array.isArray(data) ? data : null; })
      .catch(function () { return null; });
    Promise.all([annReq, statsReq]).then(function (res) {
      rows = res[0] || [];
      var stList = res[1];
      if (Array.isArray(stList)) {
        statsAvailable = true;
        statsMap = {};
        stList.forEach(function (item) {
          if (item && item.id !== undefined) statsMap[item.id] = item;
        });
      } else {
        statsAvailable = false;
        statsMap = null;
      }
      draw();
    }, function (err) {
      rows = isTableMissing(err) ? false : [];
      statsAvailable = false;
      statsMap = null;
      if (rows !== false) U.toast((err && err.message) || 'Could not load announcements.');
      draw();
    });
  }

  function renderPreview(box, state) {
    box.textContent = '';
    var st = LEVEL_STYLE[normLevel(state.level)] || LEVEL_STYLE.info;
    box.style.cssText = 'padding:14px 18px;border-radius:14px;display:flex;flex-direction:column;gap:6px;background:' + st.bg + ';color:' + st.fg + ';border:1px solid ' + st.fg;
    var top = el('div');
    top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap';
    var titleEl = el('strong', '', state.title || 'Announcement title');
    titleEl.style.fontSize = '15px';
    var meta = el('span', '', st.label + ' · ' + (AUDIENCE_LABEL[state.audience] || 'All users') + (state.active ? '' : ' · Inactive'));
    meta.style.cssText = 'font-size:12px;font-weight:600;opacity:.85';
    top.appendChild(titleEl);
    top.appendChild(meta);
    box.appendChild(top);
    if (state.body) {
      var bodyEl = el('div', '', state.body);
      bodyEl.style.cssText = 'font-size:14px;line-height:1.45;white-space:pre-wrap';
      box.appendChild(bodyEl);
    }
  }

  function form(a) {
    var box = el('div', 'acard');
    box.style.cssText = 'display:flex;flex-direction:column;gap:12px';

    var title = input(a.title, 'Announcement title');
    var body = el('textarea', 'ainp ta');
    body.value = a.body || '';
    body.rows = 4;
    body.placeholder = 'Optional details shown beneath the banner title.';

    var row1 = el('div');
    row1.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px';
    var level = selectEl([
      { value: 'info', label: 'Info' },
      { value: 'warning', label: 'Warning' },
      { value: 'success', label: 'Success' }
    ], normLevel(a.level));
    var audience = selectEl([
      { value: 'all', label: 'All users' },
      { value: 'students', label: 'Students' },
      { value: 'teachers', label: 'Teachers' }
    ], a.audience || 'all');
    row1.appendChild(field('Level', level));
    row1.appendChild(field('Audience', audience));

    var row2 = el('div');
    row2.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px';
    var startsAt = input(toLocalInput(a.starts_at), '', 'datetime-local');
    var endsAt = input(toLocalInput(a.ends_at), '', 'datetime-local');
    row2.appendChild(field('Starts at (optional)', startsAt));
    row2.appendChild(field('Ends at (optional)', endsAt));

    var active = el('input');
    active.type = 'checkbox';
    active.checked = a.active !== false;
    var activeL = el('label');
    activeL.style.cssText = 'display:flex;gap:8px;align-items:center;font-weight:600;color:#003049';
    activeL.appendChild(active);
    activeL.appendChild(document.createTextNode('Active (visible during schedule window)'));

    var previewWrap = el('div');
    previewWrap.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    previewWrap.appendChild(el('span', 'cap', 'Live banner preview'));
    var previewBox = el('div');
    previewWrap.appendChild(previewBox);

    function syncPreview() {
      renderPreview(previewBox, {
        title: title.value.trim(),
        body: body.value.trim(),
        level: level.value,
        audience: audience.value,
        active: active.checked
      });
    }
    [title, body, startsAt, endsAt].forEach(function (n) { n.addEventListener('input', syncPreview); });
    [level, audience, active].forEach(function (n) { n.addEventListener('change', syncPreview); });
    syncPreview();

    var acts = el('div');
    acts.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap';
    var save = btn('btn', a.id ? 'Save changes' : 'Create announcement', function () {
      var t = title.value.trim();
      if (!t) return U.toast('Give the announcement a title.');
      var sIso = toIsoOrNull(startsAt.value);
      var eIso = toIsoOrNull(endsAt.value);
      if (sIso && eIso && new Date(eIso) <= new Date(sIso)) {
        return U.toast('End time must be after start time.');
      }
      var payload = {
        title: t,
        body: body.value.trim(),
        level: normLevel(level.value),
        audience: audience.value,
        active: active.checked,
        ends_at: eIso
      };
      if (sIso) payload.starts_at = sIso;
      if (!a.id && U.user && U.user() && U.user().id) payload.created_by = U.user().id;

      save.disabled = true;
      U.rest('/rest/v1/announcements' + (a.id ? '?id=eq.' + a.id : ''), {
        method: a.id ? 'PATCH' : 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(payload)
      }).then(function () {
        clearCache();
        logAction((a.id ? 'edited' : 'created') + ' announcement "' + t + '"');
        editing = null;
        U.toast('Announcement saved.');
        load();
      }, function (e) {
        save.disabled = false;
        U.toast((e && e.message) || 'Could not save announcement.');
      });
    });
    save.style.minHeight = '46px';
    acts.appendChild(save);
    if (a.id) {
      acts.appendChild(btn('sg', 'Cancel', function () { editing = null; draw(); }));
    }

    [
      el('span', 'cap', a.id ? 'Edit announcement' : 'New announcement'),
      field('Title', title),
      field('Message', body),
      row1,
      row2,
      activeL,
      previewWrap,
      acts
    ].forEach(function (n) { box.appendChild(n); });
    return box;
  }

  function statusText(a) {
    if (!a.active) return 'Inactive';
    var now = Date.now();
    if (a.starts_at && new Date(a.starts_at).getTime() > now) return 'Scheduled';
    if (a.ends_at && new Date(a.ends_at).getTime() <= now) return 'Expired';
    return 'Active';
  }

  function draw() {
    if (!host || !host.isConnected) return;
    host.textContent = '';
    host.style.cssText = 'display:flex;flex-direction:column;gap:16px';
    if (rows === null) { host.appendChild(el('p', '', 'Loading...')); return; }
    if (rows === false) {
      host.appendChild(el('p', '', 'The announcements table is not available yet. Run supabase/migrations/20261212_admin_v2.sql in the Supabase SQL Editor, then reload.'));
      return;
    }

    host.appendChild(form(editing || {}));

    rows.forEach(function (a) {
      var row = el('div', 'qrow');
      var st = LEVEL_STYLE[normLevel(a.level)] || LEVEL_STYLE.info;

      var swatch = el('span');
      swatch.style.cssText = 'width:10px;align-self:stretch;border-radius:999px;flex-shrink:0;background:' + st.bg + ';border:1px solid ' + st.fg;
      row.appendChild(swatch);

      var text = el('div');
      text.style.cssText = 'display:flex;flex-direction:column;gap:4px;min-width:0;flex:1';
      text.appendChild(el('b', '', a.title));
      if (a.body) {
        var previewBody = el('small', '', a.body.length > 140 ? a.body.slice(0, 140) + '...' : a.body);
        previewBody.style.color = '#003049';
        text.appendChild(previewBody);
      }
      var metaParts = [
        statusText(a),
        st.label,
        AUDIENCE_LABEL[a.audience] || a.audience || 'All users'
      ];
      if (a.starts_at) metaParts.push('From ' + fmtDate(a.starts_at));
      if (a.ends_at) metaParts.push('Until ' + fmtDate(a.ends_at));
      text.appendChild(el('small', '', metaParts.join(' · ')));

      var reachText;
      if (statsAvailable) {
        var rStat = (statsMap && statsMap[a.id]) || {};
        var seen = Number(rStat.seen) || 0;
        var total = Number(rStat.audience_size) || 0;
        var dismissed = Number(rStat.dismissed) || 0;
        var pct = total > 0 ? Math.round((seen / total) * 100) : 0;
        reachText = 'Seen by ' + seen + ' / ' + total + ' (' + pct + '%) · dismissed ' + dismissed;
      } else {
        reachText = 'Reach stats unavailable';
      }
      var reachEl = el('small', '', reachText);
      reachEl.style.color = statsAvailable ? '#003049' : 'rgba(0,48,73,.55)';
      text.appendChild(reachEl);
      row.appendChild(text);

      if (statusText(a) === 'Active') {
        var endBtn = btn('sg', 'End now', function () {
          endBtn.disabled = true;
          U.rest('/rest/v1/announcements?id=eq.' + a.id, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ active: false, ends_at: new Date().toISOString() })
          }).then(function () {
            clearCache();
            logAction('ended announcement "' + a.title + '"');
            U.toast('Announcement ended.');
            load();
          }, function (e) {
            endBtn.disabled = false;
            U.toast((e && e.message) || 'Could not end announcement.');
          });
        });
        row.appendChild(endBtn);
      }

      var toggleBtn = btn('sg', a.active ? 'Deactivate' : 'Activate', function () {
        toggleBtn.disabled = true;
        var nextActive = !a.active;
        U.rest('/rest/v1/announcements?id=eq.' + a.id, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ active: nextActive })
        }).then(function () {
          clearCache();
          logAction((nextActive ? 'activated' : 'deactivated') + ' announcement "' + a.title + '"');
          load();
        }, function (e) {
          toggleBtn.disabled = false;
          U.toast((e && e.message) || 'Could not update announcement.');
        });
      });
      row.appendChild(toggleBtn);

      row.appendChild(btn('sg', 'Edit', function () {
        editing = a;
        draw();
        window.scrollTo(0, 0);
      }));

      var delBtn = btn('sg', 'Delete', function () {
        if (!window.confirm('Delete the announcement "' + a.title + '"?')) return;
        delBtn.disabled = true;
        U.rest('/rest/v1/announcements?id=eq.' + a.id, {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' }
        }).then(function () {
          clearCache();
          logAction('deleted announcement "' + a.title + '"');
          if (editing && editing.id === a.id) editing = null;
          load();
        }, function (e) {
          delBtn.disabled = false;
          U.toast((e && e.message) || 'Could not delete announcement.');
        });
      });
      delBtn.style.color = '#C1121F';
      row.appendChild(delBtn);

      host.appendChild(row);
    });

    if (!rows.length) host.appendChild(el('p', '', 'No announcements yet.'));
  }

  function watch() {
    var now = document.getElementById('ufq-admin-announce');
    if (now && now !== host && window.Ufq) {
      host = now;
      U = window.Ufq;
      editing = null;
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
