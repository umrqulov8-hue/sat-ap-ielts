/* Admin -> System Health: live status of Supabase, external content APIs, and owner-only backups.
   Mounts into #ufq-admin-health whenever that tab is open. */
(function () {
  'use strict';

  var host = null;
  var GROUP_ORDER = ['Books', 'Media', 'AI', 'Platform'];
  var state = {
    loading: false,
    data: null,
    error: '',
    role: '',
    backupsLoading: false,
    backups: [],
    backupsError: '',
    downloading: '',
  };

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

  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function fetchRole() {
    var U = window.Ufq;
    var me = U && typeof U.session === 'function' && U.session() && U.session().user;
    if (!U || typeof U.rest !== 'function' || !me || !me.id) {
      return Promise.resolve('');
    }
    if (state.role) return Promise.resolve(state.role);
    return U.rest('/rest/v1/profiles?select=role&id=eq.' + encodeURIComponent(me.id))
      .then(function (rows) {
        var r = rows && rows[0] && rows[0].role ? String(rows[0].role).toLowerCase() : '';
        state.role = r;
        return r;
      })
      .catch(function () { return ''; });
  }

  function loadBackups() {
    var token = getToken();
    if (!token || state.role !== 'owner') return;

    state.backupsLoading = true;
    state.backupsError = '';
    draw();

    fetch('/api/admin?op=backups', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token },
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.error) || ('Request failed (' + r.status + ')'));
          return j;
        });
      })
      .then(function (data) {
        state.backupsLoading = false;
        state.backups = Array.isArray(data && data.backups) ? data.backups : [];
        state.backupsError = '';
        draw();
      })
      .catch(function (err) {
        state.backupsLoading = false;
        state.backupsError = (err && err.message) || 'Could not load backups.';
        draw();
      });
  }

  function downloadBackup(folder) {
    var token = getToken();
    if (!token || !folder || state.downloading) return;

    state.downloading = folder;
    state.backupsError = '';
    draw();

    var path = folder + '/db.json.gz';
    fetch('/api/admin?op=backup-url&path=' + encodeURIComponent(path), {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token },
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.error) || ('Request failed (' + r.status + ')'));
          return j;
        });
      })
      .then(function (data) {
        state.downloading = '';
        draw();
        if (data && data.url) {
          window.open(data.url, '_blank', 'noopener');
        }
      })
      .catch(function (err) {
        state.downloading = '';
        state.backupsError = (err && err.message) || 'Could not generate download link.';
        draw();
      });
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

    fetchRole().then(function (role) {
      if (role === 'owner' && !state.backups.length && !state.backupsLoading) {
        loadBackups();
      } else {
        draw();
      }
    });
  }

  function badge(svc) {
    var unconfigured = svc && (svc.status === 'unconfigured' || svc.ok === null);
    var isUp = !unconfigured && !!(svc && svc.ok);
    var label = unconfigured ? 'Not configured' : (isUp ? 'UP' : 'DOWN');
    var b = el('span', '', label);
    b.style.cssText =
      'display:inline-flex;align-items:center;justify-content:center;min-width:56px;padding:4px 10px;' +
      'border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.04em;white-space:nowrap;' +
      (unconfigured
        ? 'background:#E2E8F0;color:#475569;'
        : (isUp
          ? 'background:#DCFCE7;color:#166534;'
          : 'background:#FEE2E2;color:#C1121F;'));
    return b;
  }

  function renderServiceRow(svc) {
    var unconfigured = svc.status === 'unconfigured' || svc.ok === null;
    var row = el('div', 'qrow');
    row.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;' +
      'background:#FFFFFF;border:1px solid rgba(0,48,73,.12);border-radius:14px;padding:14px 18px';

    var left = el('div');
    left.style.cssText = 'display:flex;flex-direction:column;gap:3px;min-width:180px;flex:1';
    var nameEl = el('b', '', svc.name || 'Service');
    nameEl.style.color = '#003049';
    left.appendChild(nameEl);

    if (svc.url) {
      var urlEl = el('small', '', svc.url);
      urlEl.style.cssText = 'color:rgba(0,48,73,.6);word-break:break-all';
      left.appendChild(urlEl);
    }

    if (svc.error) {
      var errEl = el('small', '', svc.error);
      errEl.style.cssText = 'color:#C1121F;font-weight:600';
      left.appendChild(errEl);
    }

    var right = el('div');
    right.style.cssText = 'display:flex;align-items:center;gap:14px;flex-wrap:wrap';

    var statusText = unconfigured ? '—' : (svc.status ? ('HTTP ' + svc.status) : 'No response');
    var statusEl = el('span', '', statusText);
    statusEl.style.cssText = 'font-size:13px;font-weight:600;color:#003049;min-width:74px;text-align:right';

    var latencyText = unconfigured
      ? '—'
      : ((typeof svc.latencyMs === 'number' ? svc.latencyMs : '—') + ' ms');
    var latencyEl = el('span', '', latencyText);
    latencyEl.style.cssText = 'font-size:13px;color:rgba(0,48,73,.65);min-width:64px;text-align:right;font-variant-numeric:tabular-nums';

    right.appendChild(statusEl);
    right.appendChild(latencyEl);
    right.appendChild(badge(svc));

    row.appendChild(left);
    row.appendChild(right);
    return row;
  }

  function renderBackupsCard() {
    var card = el('div', 'acard');
    card.style.cssText =
      'display:flex;flex-direction:column;gap:12px;' +
      'background:#FFFFFF;border:1px solid rgba(0,48,73,.12);border-radius:16px;padding:16px 20px';

    var head = el('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap';

    var meta = el('div');
    meta.style.cssText = 'display:flex;flex-direction:column;gap:2px';
    var title = el('span', 'cap', 'Backups');
    title.style.color = '#669BBC';
    var sub = el('span', '', 'Weekly database snapshots (owner only, last 8 kept)');
    sub.style.cssText = 'font-size:13px;color:rgba(0,48,73,.65)';
    meta.appendChild(title);
    meta.appendChild(sub);

    var refreshBtn = el('button', 'btn ghost', state.backupsLoading ? 'Loading…' : 'Refresh');
    refreshBtn.type = 'button';
    refreshBtn.disabled = state.backupsLoading;
    refreshBtn.style.cssText = 'min-height:36px;padding:0 14px;font-size:13px';
    refreshBtn.onclick = function () { loadBackups(); };

    head.appendChild(meta);
    head.appendChild(refreshBtn);
    card.appendChild(head);

    if (state.backupsError) {
      var err = el('p', '', state.backupsError);
      err.style.cssText = 'margin:0;color:#C1121F;font-size:13px;font-weight:600';
      card.appendChild(err);
    }

    if (state.backupsLoading && !state.backups.length) {
      var loading = el('p', '', 'Loading backups…');
      loading.style.cssText = 'margin:0;color:rgba(0,48,73,.65);font-size:13px';
      card.appendChild(loading);
      return card;
    }

    if (!state.backups.length) {
      var empty = el('p', '', 'No backups stored yet.');
      empty.style.cssText = 'margin:0;color:rgba(0,48,73,.65);font-size:13px';
      card.appendChild(empty);
      return card;
    }

    var list = el('div');
    list.style.cssText = 'display:flex;flex-direction:column;gap:8px';

    state.backups.forEach(function (item) {
      var m = item.manifest || {};
      var row = el('div', 'qrow');
      row.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;' +
        'background:#F8FAFC;border:1px solid rgba(0,48,73,.09);border-radius:12px;padding:10px 14px';

      var left = el('div');
      left.style.cssText = 'display:flex;flex-direction:column;gap:2px';
      var dateEl = el('b', '', item.folder || m.date || 'Backup');
      dateEl.style.color = '#003049';
      var infoParts = [];
      if (typeof m.totalRows === 'number') infoParts.push(m.totalRows.toLocaleString() + ' rows');
      if (typeof m.sizeBytes === 'number') infoParts.push(formatBytes(m.sizeBytes));
      if (m.createdAt) infoParts.push(formatTime(m.createdAt));
      var infoEl = el('small', '', infoParts.join(' · ') || 'Manifest unavailable');
      infoEl.style.color = 'rgba(0,48,73,.65)';
      left.appendChild(dateEl);
      left.appendChild(infoEl);

      var dlBtn = el('button', 'btn navy', state.downloading === item.folder ? 'Preparing…' : 'Download');
      dlBtn.type = 'button';
      dlBtn.disabled = !!state.downloading;
      dlBtn.style.cssText = 'min-height:36px;padding:0 14px;font-size:13px';
      dlBtn.onclick = function () { downloadBackup(item.folder); };

      row.appendChild(left);
      row.appendChild(dlBtn);
      list.appendChild(row);
    });

    card.appendChild(list);
    return card;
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
    recheckBtn.onclick = function () {
      if (window.Ufq && typeof window.Ufq.adminLog === 'function') {
        window.Ufq.adminLog('refreshed system health', 'Settings');
      }
      load(true);
    };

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
    } else {
      var services = (state.data && Array.isArray(state.data.services)) ? state.data.services : [];
      if (!services.length && !state.error) {
        var empty = el('p', '', 'No service checks available.');
        empty.style.cssText = 'margin:0;padding:12px 4px;color:rgba(0,48,73,.65);font-size:14px';
        host.appendChild(empty);
      } else if (services.length) {
        var grouped = {};
        var extraGroups = [];
        services.forEach(function (svc) {
          var g = svc.group || 'Platform';
          if (!grouped[g]) {
            grouped[g] = [];
            if (GROUP_ORDER.indexOf(g) === -1) extraGroups.push(g);
          }
          grouped[g].push(svc);
        });

        GROUP_ORDER.concat(extraGroups).forEach(function (groupName) {
          var list = grouped[groupName];
          if (!list || !list.length) return;

          var section = el('div');
          section.style.cssText = 'display:flex;flex-direction:column;gap:10px';

          var heading = el('span', 'cap', groupName);
          heading.style.cssText = 'color:#669BBC;padding:4px 2px 0';
          section.appendChild(heading);

          list.forEach(function (svc) {
            section.appendChild(renderServiceRow(svc));
          });

          host.appendChild(section);
        });
      }
    }

    if (state.role === 'owner') {
      host.appendChild(renderBackupsCard());
    }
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
