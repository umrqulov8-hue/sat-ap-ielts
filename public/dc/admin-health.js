/* Admin -> System Health: live status of Supabase and external content APIs.
   Mounts into #ufq-admin-health whenever that tab is open. */
(function () {
  'use strict';

  var host = null;
  var state = { loading: false, data: null, error: '' };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function getToken() {
    try {
      if (window.Ufq && typeof window.Ufq.token === 'function') {
        var t = window.Ufq.token();
        if (t) return t;
      }
      if (window.Ufq && typeof window.Ufq.session === 'function') {
        var s = window.Ufq.session();
        if (s && s.access_token) return s.access_token;
      }
      var raw = localStorage.getItem('satap_session');
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.access_token) return parsed.access_token;
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  function formatTime(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString();
    } catch (e) {
      return String(iso);
    }
  }

  function load(refresh) {
    var token = getToken();
    if (!token) {
      state.loading = false;
      state.error = 'Sign in with an admin account to view system health.';
      draw();
      return;
    }

    state.loading = true;
    state.error = '';
    draw();

    var endpoint = '/api/admin?op=health' + (refresh ? '&refresh=1' : '');
    fetch(endpoint, {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token },
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) {
            throw new Error((j && j.error) || ('Request failed (' + r.status + ')'));
          }
          return j;
        });
      })
      .then(function (data) {
        state.loading = false;
        state.data = data;
        state.error = '';
        draw();
      })
      .catch(function (err) {
        state.loading = false;
        state.error = (err && err.message) || 'Could not check system health.';
        draw();
      });
  }

  function badge(isUp) {
    var b = el('span', '', isUp ? 'UP' : 'DOWN');
    b.style.cssText =
      'display:inline-flex;align-items:center;justify-content:center;min-width:56px;padding:4px 10px;' +
      'border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.04em;' +
      (isUp
        ? 'background:#DCFCE7;color:#166534;'
        : 'background:#FEE2E2;color:#C1121F;');
    return b;
  }

  function draw() {
    if (!host || !host.isConnected) return;
    host.textContent = '';
    host.style.cssText = 'display:flex;flex-direction:column;gap:16px';

    var headerCard = el('div', 'acard');
    headerCard.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;' +
      'background:#FFFFFF;border:1px solid rgba(0,48,73,.12);border-radius:16px;padding:16px 20px';

    var meta = el('div');
    meta.style.cssText = 'display:flex;flex-direction:column;gap:4px';
    var title = el('span', 'cap', 'System Health');
    title.style.color = '#669BBC';
    meta.appendChild(title);

    var subtitleText = 'Last checked: ';
    if (state.loading && !state.data) {
      subtitleText = 'Checking external services…';
    } else if (state.data && state.data.checkedAt) {
      subtitleText += formatTime(state.data.checkedAt) + (state.data.cached ? ' (cached)' : '');
    } else {
      subtitleText += 'Not checked yet';
    }
    var sub = el('span', '', subtitleText);
    sub.style.cssText = 'font-size:13px;color:rgba(0,48,73,.65)';
    meta.appendChild(sub);

    var recheckBtn = el('button', 'btn navy', state.loading ? 'Checking…' : 'Re-check');
    recheckBtn.type = 'button';
    recheckBtn.disabled = state.loading;
    recheckBtn.style.cssText = 'min-height:42px;padding:0 18px;font-size:14px';
    recheckBtn.onclick = function () { load(true); };

    headerCard.appendChild(meta);
    headerCard.appendChild(recheckBtn);
    host.appendChild(headerCard);

    if (state.error) {
      var errBox = el('div', 'acard');
      errBox.style.cssText =
        'background:#FEE2E2;color:#991B1B;border:1px solid rgba(193,18,31,.25);border-radius:14px;padding:14px 18px;font-size:14px;font-weight:600';
      errBox.textContent = state.error;
      host.appendChild(errBox);
    }

    if (state.loading && !state.data) {
      var loadingText = el('p', '', 'Running parallel health checks…');
      loadingText.style.cssText = 'margin:0;padding:12px 4px;color:rgba(0,48,73,.65);font-size:14px';
      host.appendChild(loadingText);
      return;
    }

    var services = (state.data && Array.isArray(state.data.services)) ? state.data.services : [];
    if (!services.length && !state.error) {
      var empty = el('p', '', 'No service checks available.');
      empty.style.cssText = 'margin:0;padding:12px 4px;color:rgba(0,48,73,.65);font-size:14px';
      host.appendChild(empty);
      return;
    }

    services.forEach(function (svc) {
      var row = el('div', 'qrow');
      row.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;' +
        'background:#FFFFFF;border:1px solid rgba(0,48,73,.12);border-radius:14px;padding:14px 18px';

      var left = el('div');
      left.style.cssText = 'display:flex;flex-direction:column;gap:3px;min-width:180px;flex:1';
      var nameEl = el('b', '', svc.name || 'Service');
      nameEl.style.color = '#003049';
      left.appendChild(nameEl);

      var urlEl = el('small', '', svc.url || '');
      urlEl.style.cssText = 'color:rgba(0,48,73,.6);word-break:break-all';
      left.appendChild(urlEl);

      if (svc.error) {
        var errEl = el('small', '', svc.error);
        errEl.style.cssText = 'color:#C1121F;font-weight:600';
        left.appendChild(errEl);
      }

      var right = el('div');
      right.style.cssText = 'display:flex;align-items:center;gap:14px;flex-wrap:wrap';

      var statusText = svc.status ? ('HTTP ' + svc.status) : 'No response';
      var statusEl = el('span', '', statusText);
      statusEl.style.cssText = 'font-size:13px;font-weight:600;color:#003049;min-width:74px;text-align:right';

      var latencyEl = el('span', '', (typeof svc.latencyMs === 'number' ? svc.latencyMs : '—') + ' ms');
      latencyEl.style.cssText = 'font-size:13px;color:rgba(0,48,73,.65);min-width:64px;text-align:right;font-variant-numeric:tabular-nums';

      right.appendChild(statusEl);
      right.appendChild(latencyEl);
      right.appendChild(badge(!!svc.ok));

      row.appendChild(left);
      row.appendChild(right);
      host.appendChild(row);
    });
  }

  function watch() {
    var now = document.getElementById('ufq-admin-health');
    if (now && now !== host) {
      host = now;
      draw();
      load(false);
    } else if (!now) {
      host = null;
    }
  }

  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
