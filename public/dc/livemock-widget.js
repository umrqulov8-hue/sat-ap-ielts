/* Dashboard Live Mock widget: mounts into #ufq-live-mock-card when a live mock
   is within 48h before start or currently open. */
(function () {
  'use strict';

  var U, host = null, activeMock = null, entries = [], myEntry = null, timer = 0;

  function el(tag, cls, text, css) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    if (css) e.style.cssText = css;
    return e;
  }
  function fmtCountdown(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return (h > 0 ? h + 'h ' : '') + pad(m) + 'm ' + pad(sec) + 's';
  }
  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  function loadLeaderboard(mockId) {
    var me = (U.user && U.user()) || {};
    return Promise.all([
      U.rest('/rest/v1/live_mock_entries?select=user_id,nickname,score,total,opt_in,created_at&live_mock_id=eq.' + encodeURIComponent(mockId) + '&opt_in=eq.true&order=score.desc,created_at.asc&limit=10').catch(function () { return []; }),
      me.id ? U.rest('/rest/v1/live_mock_entries?select=user_id,nickname,score,total,opt_in&live_mock_id=eq.' + encodeURIComponent(mockId) + '&user_id=eq.' + encodeURIComponent(me.id)).catch(function () { return []; }) : Promise.resolve([])
    ]).then(function (res) {
      entries = Array.isArray(res[0]) ? res[0] : [];
      myEntry = (Array.isArray(res[1]) && res[1][0]) || null;
      draw();
    });
  }

  function draw() {
    if (!host) return;
    clearInterval(timer);
    host.textContent = '';
    if (!activeMock) {
      host.style.display = 'none';
      return;
    }
    host.style.display = '';

    var startMs = new Date(activeMock.starts_at).getTime();
    var endMs = startMs + (Number(activeMock.window_minutes) || 120) * 60000;
    var now = Date.now();
    var isOpen = now >= startMs && now <= endMs;

    var card = el('section', 'tile ti', '', 'background:#003049;color:#FFFFFF;padding:clamp(20px,2.4vw,28px);display:flex;flex-direction:column;gap:14px');
    var top = el('div', '', '', 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap');
    top.appendChild(el('span', 'cap', isOpen ? 'Live Mock · Open now' : 'Upcoming Live Mock', 'color:#F6DDB0'));
    var countEl = el('span', 'cap', '', 'color:#FFFFFF;background:rgba(255,255,255,.16);padding:6px 12px;border-radius:999px;font-variant-numeric:tabular-nums');
    top.appendChild(countEl);
    card.appendChild(top);

    var headRow = el('div', '', '', 'display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap');
    var titleBox = el('div', '', '', 'display:flex;flex-direction:column;gap:4px');
    titleBox.appendChild(el('h2', 'srf', activeMock.title, 'margin:0;font-size:clamp(28px,3vw,40px);line-height:1.05;color:#FFFFFF'));
    titleBox.appendChild(el('span', '', fmtDate(activeMock.starts_at) + ' · ' + activeMock.window_minutes + ' min window', 'font-size:14px;color:rgba(255,255,255,.78)'));
    headRow.appendChild(titleBox);

    var joinBtn = el('a', 'btn', isOpen ? 'Join live mock →' : 'Opens at ' + fmtDate(activeMock.starts_at), '');
    joinBtn.href = '/mock-test';
    if (!isOpen) {
      joinBtn.style.opacity = '0.55';
      joinBtn.style.pointerEvents = 'none';
    } else {
      joinBtn.onclick = function () {
        window.__ufqMock = activeMock.test_id;
        window.__ufqMockSec = 'both';
        window.__ufqMockTimed = true;
        try { sessionStorage.setItem('ufq_live_mock_id', activeMock.id); } catch (e) { /* ignore */ }
      };
    }
    headRow.appendChild(joinBtn);
    card.appendChild(headRow);

    /* Opt-in nickname + leaderboard */
    var lbWrap = el('div', '', '', 'display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;padding-top:10px;border-top:1px solid rgba(255,255,255,.16)');
    var optForm = el('form', '', '', 'display:flex;flex-direction:column;gap:8px');
    optForm.appendChild(el('span', 'cap', 'Leaderboard opt-in', 'color:#F6DDB0'));
    var inpRow = el('div', '', '', 'display:flex;gap:8px;flex-wrap:wrap');
    var nickInp = el('input', '', '', 'flex:1;min-width:140px;min-height:38px;border:0;border-radius:999px;padding:0 14px;font:inherit;font-size:14px;color:#003049;background:#FFFFFF');
    nickInp.type = 'text';
    nickInp.maxLength = 40;
    nickInp.placeholder = 'Your nickname';
    nickInp.value = (myEntry && myEntry.nickname) || (U.firstName && U.firstName()) || '';
    var optCheck = el('input', '', '', 'accent-color:#F6DDB0;width:16px;height:16px');
    optCheck.type = 'checkbox';
    optCheck.checked = myEntry ? !!myEntry.opt_in : true;
    var optLbl = el('label', '', '', 'display:inline-flex;align-items:center;gap:6px;font-size:13px;color:rgba(255,255,255,.85);cursor:pointer');
    optLbl.appendChild(optCheck);
    optLbl.appendChild(document.createTextNode('Show on leaderboard'));
    var saveBtn = el('button', 'ghost', 'Save', 'min-height:38px;padding:0 16px;color:#FFFFFF;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35)');
    saveBtn.type = 'submit';
    inpRow.appendChild(nickInp);
    inpRow.appendChild(saveBtn);
    optForm.appendChild(inpRow);
    optForm.appendChild(optLbl);

    optForm.onsubmit = function (e) {
      e.preventDefault();
      var me = (U.user && U.user()) || {};
      if (!me.id) return;
      var nick = (nickInp.value || '').trim().slice(0, 40) || 'Student';
      saveBtn.disabled = true;
      U.rest('/rest/v1/live_mock_entries?on_conflict=live_mock_id,user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          live_mock_id: activeMock.id,
          user_id: me.id,
          nickname: nick,
          opt_in: !!optCheck.checked,
          score: (myEntry && myEntry.score) || 0,
          total: (myEntry && myEntry.total) || 0
        })
      }).then(function () {
        saveBtn.disabled = false;
        U.toast('Leaderboard preference saved.');
        loadLeaderboard(activeMock.id);
      }).catch(function (err) {
        saveBtn.disabled = false;
        U.toast((err && err.message) || 'Could not save entry.');
      });
    };
    lbWrap.appendChild(optForm);

    var lbBox = el('div', '', '', 'display:flex;flex-direction:column;gap:6px');
    lbBox.appendChild(el('span', 'cap', 'Live leaderboard', 'color:#F6DDB0'));
    if (!entries.length) {
      lbBox.appendChild(el('span', '', 'Be the first to opt in and post a score.', 'font-size:13px;color:rgba(255,255,255,.72)'));
    } else {
      entries.slice(0, 5).forEach(function (r, idx) {
        var row = el('div', '', '', 'display:flex;justify-content:space-between;gap:10px;font-size:13.5px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,.1)');
        row.appendChild(el('span', '', '#' + (idx + 1) + ' ' + r.nickname));
        row.appendChild(el('b', '', r.score + ' / ' + r.total, 'color:#F6DDB0'));
        lbBox.appendChild(row);
      });
    }
    lbWrap.appendChild(lbBox);
    card.appendChild(lbWrap);

    function tick() {
      if (!card.isConnected) { clearInterval(timer); return; }
      var t = Date.now();
      if (t < startMs) {
        countEl.textContent = 'Starts in ' + fmtCountdown(startMs - t);
      } else if (t <= endMs) {
        countEl.textContent = 'Closes in ' + fmtCountdown(endMs - t);
        if (joinBtn.style.pointerEvents === 'none') {
          joinBtn.style.opacity = '';
          joinBtn.style.pointerEvents = '';
          joinBtn.textContent = 'Join live mock →';
        }
      } else {
        countEl.textContent = 'Window closed';
        joinBtn.style.opacity = '0.55';
        joinBtn.style.pointerEvents = 'none';
        clearInterval(timer);
      }
    }
    tick();
    timer = setInterval(tick, 1000);
    host.appendChild(card);
  }

  function load() {
    if (!U || typeof U.rest !== 'function') return;
    U.rest('/rest/v1/live_mocks?select=id,test_id,title,starts_at,window_minutes&order=starts_at.asc&limit=20')
      .then(function (rows) {
        var now = Date.now();
        var list = Array.isArray(rows) ? rows : [];
        activeMock = list.filter(function (m) {
          var start = new Date(m.starts_at).getTime();
          var end = start + (Number(m.window_minutes) || 120) * 60000;
          return end >= now && (start - now) <= 48 * 3600000;
        })[0] || null;
        if (activeMock) loadLeaderboard(activeMock.id);
        else draw();
      })
      .catch(function () { activeMock = null; draw(); });
  }

  function watch() {
    var now = document.getElementById('ufq-live-mock-card');
    if (now && now !== host && window.Ufq && !now.closest('x-dc')) {
      host = now;
      U = window.Ufq;
      load();
    } else if (!now) {
      host = null;
      clearInterval(timer);
    }
  }

  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
