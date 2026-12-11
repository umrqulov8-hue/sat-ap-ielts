/* Admin -> Live Mock: schedule monthly live mocks, auto-announce, and view leaderboards.
   Mounts into #ufq-admin-livemock whenever that tab is open. */
(function () {
  'use strict';

  var U, host = null, tests = [], mocks = [], entries = [], selectedId = null, loading = false;

  function el(tag, cls, text, css) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    if (css) e.style.cssText = css;
    return e;
  }
  function btn(cls, label, fn, css) {
    var b = el('button', cls, label, css);
    b.type = 'button';
    if (fn) b.onclick = fn;
    return b;
  }
  function field(label, node) {
    var l = el('label', 'flab', label);
    l.style.cssText = 'display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#003049';
    l.appendChild(node);
    return l;
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function defaultLocalInput() {
    var d = new Date(Date.now() + 24 * 3600000);
    d.setMinutes(0, 0, 0);
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function clearAnnCache() {
    try { localStorage.removeItem('ufq_ann_cache'); } catch (e) { /* ignore */ }
  }
  function statusOf(m) {
    var now = Date.now();
    var start = new Date(m.starts_at).getTime();
    var end = start + (Number(m.window_minutes) || 120) * 60000;
    if (now < start) return { label: 'Upcoming', bg: '#DCEAF3', fg: '#003049' };
    if (now <= end) return { label: 'Open now', bg: '#FCE9E6', fg: '#C1121F' };
    return { label: 'Ended', bg: '#F4F6F8', fg: 'rgba(0,48,73,.6)' };
  }

  function loadEntries(liveMockId) {
    if (!liveMockId || !U) { entries = []; draw(); return Promise.resolve(); }
    return U.rest('/rest/v1/live_mock_entries?select=live_mock_id,user_id,nickname,score,total,opt_in,created_at&live_mock_id=eq.' + encodeURIComponent(liveMockId) + '&order=score.desc,created_at.asc&limit=200')
      .then(function (rows) {
        entries = Array.isArray(rows) ? rows : [];
        draw();
      })
      .catch(function () {
        entries = [];
        draw();
      });
  }

  function load() {
    if (!U || loading) return;
    loading = true;
    Promise.all([
      U.rest('/rest/v1/mock_tests?select=id,title,module_size,difficulty_tier,created_at&order=created_at.asc&limit=500').catch(function () { return []; }),
      U.rest('/rest/v1/live_mocks?select=id,test_id,title,starts_at,window_minutes,created_by,created_at&order=starts_at.desc&limit=50').catch(function (err) {
        if (err && (err.status === 404 || /does not exist|PGRST205/i.test(String(err.message || '')))) return null;
        return [];
      })
    ]).then(function (res) {
      loading = false;
      tests = Array.isArray(res[0]) ? res[0] : [];
      mocks = res[1];
      if (Array.isArray(mocks) && mocks.length) {
        if (!selectedId || !mocks.some(function (m) { return m.id === selectedId; })) selectedId = mocks[0].id;
        loadEntries(selectedId);
      } else {
        entries = [];
        draw();
      }
    });
  }

  function draw() {
    if (!host) return;
    host.textContent = '';
    var wrap = el('div', '', '', 'display:flex;flex-direction:column;gap:20px');

    if (mocks === null) {
      wrap.appendChild(el('p', '', 'The live_mocks table is not available yet. Run supabase/migrations/20261216_v4_wave2.sql in Supabase first.', 'color:#C1121F;font-weight:600'));
      host.appendChild(wrap);
      return;
    }

    /* Schedule form */
    var card = el('form', '', '', 'background:#FFFFFF;border-radius:20px;padding:20px;box-shadow:inset 0 0 0 1px rgba(0,48,73,.12);display:flex;flex-direction:column;gap:14px');
    card.appendChild(el('h3', 'srf', 'Schedule a Live Mock', 'margin:0;font-size:26px;color:#003049'));

    var grid = el('div', '', '', 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px');
    var testSel = el('select', 'ainp', '', 'min-height:42px;border-radius:10px;border:1px solid rgba(0,48,73,.2);padding:0 10px;font:inherit');
    if (!tests.length) {
      var opt0 = el('option', '', 'No mock tests found'); opt0.value = ''; testSel.appendChild(opt0);
    } else {
      tests.forEach(function (t) {
        var o = el('option', '', t.title + (t.difficulty_tier ? ' (' + t.difficulty_tier + ')' : ''));
        o.value = t.id;
        testSel.appendChild(o);
      });
    }
    var titleInp = el('input', 'ainp', '', 'min-height:42px;border-radius:10px;border:1px solid rgba(0,48,73,.2);padding:0 12px;font:inherit');
    titleInp.type = 'text'; titleInp.placeholder = 'e.g. Monthly Live Mock · Dec'; titleInp.required = true;

    var startInp = el('input', 'ainp', '', 'min-height:42px;border-radius:10px;border:1px solid rgba(0,48,73,.2);padding:0 12px;font:inherit');
    startInp.type = 'datetime-local'; startInp.value = defaultLocalInput(); startInp.required = true;

    var winInp = el('input', 'ainp', '', 'min-height:42px;border-radius:10px;border:1px solid rgba(0,48,73,.2);padding:0 12px;font:inherit');
    winInp.type = 'number'; winInp.min = '15'; winInp.max = '1440'; winInp.value = '120'; winInp.required = true;

    grid.appendChild(field('Published mock test', testSel));
    grid.appendChild(field('Live mock title', titleInp));
    grid.appendChild(field('Start date & time', startInp));
    grid.appendChild(field('Window (minutes)', winInp));
    card.appendChild(grid);

    var submitBtn = el('button', 'btn', 'Schedule live mock & announce', 'align-self:flex-start');
    submitBtn.type = 'submit';
    card.appendChild(submitBtn);

    card.onsubmit = function (e) {
      e.preventDefault();
      var testId = testSel.value;
      var title = titleInp.value.trim();
      var startVal = startInp.value;
      var winMins = Math.max(15, Math.min(1440, parseInt(winInp.value, 10) || 120));
      if (!testId || !title || !startVal) {
        U.toast('Please fill in mock test, title, and start time.');
        return;
      }
      var startDate = new Date(startVal);
      if (isNaN(startDate.getTime())) {
        U.toast('Invalid start date/time.');
        return;
      }
      var isoStart = startDate.toISOString();
      var isoEnd = new Date(startDate.getTime() + winMins * 60000).toISOString();
      var me = (U.user && U.user()) || {};

      submitBtn.disabled = true;
      submitBtn.textContent = 'Scheduling…';

      U.rest('/rest/v1/live_mocks', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          test_id: testId,
          title: title,
          starts_at: isoStart,
          window_minutes: winMins,
          created_by: me.id || null
        })
      }).then(function (created) {
        var row = Array.isArray(created) ? created[0] : created;
        if (row && row.id) selectedId = row.id;
        return U.rest('/rest/v1/announcements', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            title: 'Live Mock: ' + title,
            body: 'Starts ' + fmtDate(isoStart) + ' (' + winMins + ' min window). Join from your Dashboard!',
            level: 'info',
            audience: 'all',
            active: true,
            starts_at: null,
            ends_at: isoEnd,
            created_by: me.id || null
          })
        }).catch(function () { /* announcement best-effort */ });
      }).then(function () {
        clearAnnCache();
        if (typeof U.adminLog === 'function') U.adminLog('Scheduled live mock: ' + title, 'Content');
        U.toast('Live mock scheduled and announced.');
        titleInp.value = '';
        submitBtn.disabled = false;
        submitBtn.textContent = 'Schedule live mock & announce';
        load();
      }).catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Schedule live mock & announce';
        U.toast((err && err.message) || 'Could not schedule live mock.');
      });
    };

    wrap.appendChild(card);

    /* Scheduled Live Mocks list */
    var listCard = el('div', '', '', 'background:#FFFFFF;border-radius:20px;padding:20px;box-shadow:inset 0 0 0 1px rgba(0,48,73,.12);display:flex;flex-direction:column;gap:12px');
    listCard.appendChild(el('h3', 'srf', 'Scheduled Live Mocks', 'margin:0;font-size:24px;color:#003049'));
    if (!mocks.length) {
      listCard.appendChild(el('p', '', 'No live mocks scheduled yet.', 'margin:0;color:rgba(0,48,73,.65)'));
    } else {
      mocks.forEach(function (m) {
        var st = statusOf(m);
        var tObj = tests.filter(function (t) { return t.id === m.test_id; })[0];
        var row = el('div', '', '', 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 14px;border-radius:14px;background:' + (m.id === selectedId ? '#F4F6F8' : '#FFFFFF') + ';box-shadow:inset 0 0 0 1px rgba(0,48,73,.1)');
        var info = el('div', '', '', 'display:flex;flex-direction:column;gap:3px;min-width:200px;flex:1');
        var top = el('div', '', '', 'display:flex;align-items:center;gap:8px;flex-wrap:wrap');
        top.appendChild(el('b', '', m.title, 'font-size:16px;color:#003049'));
        top.appendChild(el('span', '', st.label, 'font:700 10px "Inter Tight",sans-serif;text-transform:uppercase;letter-spacing:.08em;padding:3px 8px;border-radius:999px;background:' + st.bg + ';color:' + st.fg));
        info.appendChild(top);
        info.appendChild(el('span', '', (tObj ? tObj.title + ' · ' : '') + fmtDate(m.starts_at) + ' · ' + m.window_minutes + ' min', 'font-size:13px;color:rgba(0,48,73,.7)'));
        row.appendChild(info);

        var acts = el('div', '', '', 'display:flex;gap:8px;align-items:center');
        acts.appendChild(btn('ghost', m.id === selectedId ? 'Leaderboard ✓' : 'Leaderboard', function () {
          selectedId = m.id;
          loadEntries(m.id);
        }, 'min-height:36px;padding:0 12px;font-size:13px'));
        var del = btn('ghost', 'Delete', function () {
          if (!window.confirm('Delete live mock "' + m.title + '"?')) return;
          del.disabled = true;
          U.rest('/rest/v1/live_mocks?id=eq.' + encodeURIComponent(m.id), {
            method: 'DELETE',
            headers: { Prefer: 'return=minimal' }
          }).then(function () {
            if (typeof U.adminLog === 'function') U.adminLog('Deleted live mock: ' + m.title, 'Content');
            if (selectedId === m.id) selectedId = null;
            load();
          }).catch(function (err) {
            del.disabled = false;
            U.toast((err && err.message) || 'Could not delete live mock.');
          });
        }, 'min-height:36px;padding:0 12px;font-size:13px;color:#C1121F');
        acts.appendChild(del);
        row.appendChild(acts);
        listCard.appendChild(row);
      });
    }
    wrap.appendChild(listCard);

    /* Leaderboard for selected Live Mock */
    if (selectedId) {
      var selMock = mocks.filter(function (m) { return m.id === selectedId; })[0];
      var lbCard = el('div', '', '', 'background:#FFFFFF;border-radius:20px;padding:20px;box-shadow:inset 0 0 0 1px rgba(0,48,73,.12);display:flex;flex-direction:column;gap:12px');
      lbCard.appendChild(el('h3', 'srf', 'Leaderboard' + (selMock ? ' · ' + selMock.title : ''), 'margin:0;font-size:24px;color:#003049'));
      if (!entries.length) {
        lbCard.appendChild(el('p', '', 'No entries yet for this live mock.', 'margin:0;color:rgba(0,48,73,.65)'));
      } else {
        var table = el('div', '', '', 'display:flex;flex-direction:column;gap:6px');
        entries.forEach(function (r, idx) {
          var row = el('div', '', '', 'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-radius:12px;background:#F4F6F8;font-size:14px');
          row.appendChild(el('span', '', '#' + (idx + 1) + '  ' + r.nickname + (r.opt_in ? '' : ' (private)'), 'font-weight:600;color:#003049'));
          row.appendChild(el('span', '', r.score + ' / ' + r.total, 'font-weight:700;color:#C1121F'));
          table.appendChild(row);
        });
        lbCard.appendChild(table);
      }
      wrap.appendChild(lbCard);
    }

    host.appendChild(wrap);
  }

  function watch() {
    var now = document.getElementById('ufq-admin-livemock');
    if (now && now !== host && window.Ufq) {
      host = now;
      U = window.Ufq;
      draw();
      load();
    } else if (!now) {
      host = null;
    }
  }

  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
