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
    restore: null,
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

  function adminFetch(url, opts) {
    var token = getToken();
    if (!token) return Promise.reject(new Error('Missing auth token'));
    var headers = Object.assign({ Authorization: 'Bearer ' + token }, (opts && opts.headers) || {});
    return fetch(url, Object.assign({}, opts || {}, { headers: headers })).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('Request failed (' + r.status + ')'));
        return j;
      });
    });
  }

  function openRestorePreview(folder) {
    if (!folder || state.role !== 'owner') return;
    state.restore = {
      folder: folder,
      tablesLoading: true,
      tables: [],
      table: '',
      diffLoading: false,
      diff: null,
      selected: {},
      confirmText: '',
      applying: false,
      error: '',
      notice: '',
    };
    draw();

    adminFetch('/api/admin?op=restore-preview&date=' + encodeURIComponent(folder), { method: 'GET' })
      .then(function (data) {
        if (!state.restore || state.restore.folder !== folder) return;
        state.restore.tablesLoading = false;
        state.restore.tables = Array.isArray(data && data.tables) ? data.tables : [];
        draw();
      })
      .catch(function (err) {
        if (!state.restore || state.restore.folder !== folder) return;
        state.restore.tablesLoading = false;
        state.restore.error = (err && err.message) || 'Could not load backup tables.';
        draw();
      });
  }

  function loadTableDiff(tableName) {
    var rs = state.restore;
    if (!rs || !tableName) return;
    rs.table = tableName;
    rs.diffLoading = true;
    rs.diff = null;
    rs.selected = {};
    rs.error = '';
    rs.notice = '';
    draw();

    adminFetch(
      '/api/admin?op=restore-preview&date=' + encodeURIComponent(rs.folder) + '&table=' + encodeURIComponent(tableName),
      { method: 'GET' }
    )
      .then(function (data) {
        if (!state.restore || state.restore.folder !== rs.folder || state.restore.table !== tableName) return;
        state.restore.diffLoading = false;
        state.restore.diff = data;
        draw();
      })
      .catch(function (err) {
        if (!state.restore || state.restore.folder !== rs.folder || state.restore.table !== tableName) return;
        state.restore.diffLoading = false;
        state.restore.error = (err && err.message) || 'Could not diff table.';
        draw();
      });
  }

  function applyRestoreRows() {
    var rs = state.restore;
    if (!rs || rs.applying || !rs.table) return;
    var ids = Object.keys(rs.selected).filter(function (k) { return rs.selected[k]; });
    if (!ids.length || rs.confirmText !== 'RESTORE') return;

    rs.applying = true;
    rs.error = '';
    rs.notice = '';
    draw();

    adminFetch('/api/admin?op=restore-apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: rs.folder,
        table: rs.table,
        ids: ids,
        confirm: rs.confirmText,
      }),
    })
      .then(function (data) {
        if (!state.restore) return;
        state.restore.applying = false;
        state.restore.confirmText = '';
        state.restore.selected = {};
        state.restore.notice = 'Restored ' + (data.applied || ids.length) + ' row(s) into ' + rs.table + '.';
        if (window.Ufq && typeof window.Ufq.toast === 'function') {
          window.Ufq.toast(state.restore.notice, 'ok');
        }
        loadTableDiff(rs.table);
      })
      .catch(function (err) {
        if (!state.restore) return;
        state.restore.applying = false;
        state.restore.error = (err && err.message) || 'Restore failed.';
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

      var btnGroup = el('div');
      btnGroup.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';

      var previewBtn = el('button', 'btn ghost', 'Restore preview');
      previewBtn.type = 'button';
      previewBtn.style.cssText = 'min-height:36px;padding:0 14px;font-size:13px';
      previewBtn.onclick = function () { openRestorePreview(item.folder); };

      var dlBtn = el('button', 'btn navy', state.downloading === item.folder ? 'Preparing…' : 'Download');
      dlBtn.type = 'button';
      dlBtn.disabled = !!state.downloading;
      dlBtn.style.cssText = 'min-height:36px;padding:0 14px;font-size:13px';
      dlBtn.onclick = function () { downloadBackup(item.folder); };

      btnGroup.appendChild(previewBtn);
      btnGroup.appendChild(dlBtn);

      row.appendChild(left);
      row.appendChild(btnGroup);
      list.appendChild(row);
    });

    card.appendChild(list);

    if (state.restore) {
      card.appendChild(renderRestorePanel());
    }
    return card;
  }

  function renderRestorePanel() {
    var rs = state.restore;
    var box = el('div');
    box.style.cssText =
      'margin-top:8px;padding:14px 16px;border-radius:14px;background:#F8FAFC;' +
      'border:1px solid rgba(0,48,73,.16);display:flex;flex-direction:column;gap:12px';

    var top = el('div');
    top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap';
    var heading = el('b', '', 'Restore preview · ' + rs.folder);
    heading.style.color = '#003049';
    var closeBtn = el('button', 'btn ghost', 'Close');
    closeBtn.type = 'button';
    closeBtn.style.cssText = 'min-height:32px;padding:0 12px;font-size:12px';
    closeBtn.onclick = function () { state.restore = null; draw(); };
    top.appendChild(heading);
    top.appendChild(closeBtn);
    box.appendChild(top);

    if (rs.error) {
      var errP = el('p', '', rs.error);
      errP.style.cssText = 'margin:0;color:#C1121F;font-size:13px;font-weight:600';
      box.appendChild(errP);
    }
    if (rs.notice) {
      var okP = el('p', '', rs.notice);
      okP.style.cssText = 'margin:0;color:#166534;font-size:13px;font-weight:600';
      box.appendChild(okP);
    }

    if (rs.tablesLoading) {
      var tLoad = el('p', '', 'Reading backup archive…');
      tLoad.style.cssText = 'margin:0;font-size:13px;color:rgba(0,48,73,.7)';
      box.appendChild(tLoad);
      return box;
    }

    var pickRow = el('div');
    pickRow.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap';
    var sel = el('select', 'ainp');
    sel.style.cssText = 'min-width:220px;min-height:38px;padding:6px 10px;border-radius:10px;border:1px solid rgba(0,48,73,.2);background:#FFFFFF;color:#003049;font-size:13px';
    var ph = el('option', '', 'Choose a table…');
    ph.value = '';
    sel.appendChild(ph);
    rs.tables.forEach(function (t) {
      var opt = el('option', '', t.name + ' (' + t.backupCount + ' rows)');
      opt.value = t.name;
      if (rs.table === t.name) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.onchange = function () {
      if (sel.value) loadTableDiff(sel.value);
    };
    pickRow.appendChild(sel);
    box.appendChild(pickRow);

    if (rs.diffLoading) {
      var dLoad = el('p', '', 'Comparing backup against live table…');
      dLoad.style.cssText = 'margin:0;font-size:13px;color:rgba(0,48,73,.7)';
      box.appendChild(dLoad);
      return box;
    }

    if (!rs.diff) return box;

    var d = rs.diff;
    var sum = d.summary || {};
    var sumLine = el(
      'div',
      '',
      'Backup: ' + d.backupCount + ' · Live: ' + d.liveCount +
      ' · Only in backup: ' + (sum.only_backup || 0) +
      ' · Only in live: ' + (sum.only_live || 0) +
      ' · Changed: ' + (sum.changed || 0) +
      ' · Unchanged: ' + (sum.unchanged || 0)
    );
    sumLine.style.cssText = 'font-size:13px;font-weight:600;color:#003049';
    box.appendChild(sumLine);

    var candidates = [];
    (d.only_backup || []).forEach(function (item) {
      candidates.push({ id: item.id, kind: 'only_backup', detail: JSON.stringify(item.row).slice(0, 140) });
    });
    (d.changed || []).forEach(function (item) {
      candidates.push({
        id: item.id,
        kind: 'changed',
        detail: 'Fields: ' + (item.changedFields || []).join(', '),
      });
    });

    if (!candidates.length) {
      var sameMsg = el('p', '', 'No missing or changed rows to restore for this table.');
      sameMsg.style.cssText = 'margin:0;font-size:13px;color:rgba(0,48,73,.7)';
      box.appendChild(sameMsg);
      return box;
    }

    var selActions = el('div');
    selActions.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap';
    var selAllBtn = el('button', 'btn ghost', 'Select all (' + candidates.length + ')');
    selAllBtn.type = 'button';
    selAllBtn.style.cssText = 'min-height:30px;padding:0 10px;font-size:12px';
    selAllBtn.onclick = function () {
      candidates.forEach(function (c) { rs.selected[c.id] = true; });
      draw();
    };
    var clearBtn = el('button', 'btn ghost', 'Clear');
    clearBtn.type = 'button';
    clearBtn.style.cssText = 'min-height:30px;padding:0 10px;font-size:12px';
    clearBtn.onclick = function () {
      rs.selected = {};
      draw();
    };
    selActions.appendChild(selAllBtn);
    selActions.appendChild(clearBtn);
    box.appendChild(selActions);

    var rowsBox = el('div');
    rowsBox.style.cssText = 'max-height:220px;overflow:auto;display:flex;flex-direction:column;gap:6px;padding:4px 0';
    candidates.forEach(function (c) {
      var lbl = el('label');
      lbl.style.cssText =
        'display:flex;align-items:flex-start;gap:8px;padding:6px 8px;border-radius:8px;' +
        'background:#FFFFFF;border:1px solid rgba(0,48,73,.1);font-size:12.5px;cursor:pointer';
      var cb = el('input');
      cb.type = 'checkbox';
      cb.checked = !!rs.selected[c.id];
      cb.onchange = function () {
        rs.selected[c.id] = cb.checked;
        draw();
      };
      var txt = el('span', '', '[' + c.kind + '] ' + c.id + ' — ' + c.detail);
      txt.style.cssText = 'color:#003049;word-break:break-word';
      lbl.appendChild(cb);
      lbl.appendChild(txt);
      rowsBox.appendChild(lbl);
    });
    box.appendChild(rowsBox);

    var selectedCount = Object.keys(rs.selected).filter(function (k) { return rs.selected[k]; }).length;
    var applyBar = el('div');
    applyBar.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-top:4px';

    var confInp = el('input');
    confInp.type = 'text';
    confInp.placeholder = 'Type RESTORE to confirm';
    confInp.value = rs.confirmText;
    confInp.style.cssText = 'min-height:36px;padding:6px 10px;border-radius:10px;border:1px solid rgba(0,48,73,.22);font-size:13px;color:#003049;background:#FFFFFF';
    confInp.oninput = function () {
      rs.confirmText = confInp.value;
      applyBtn.disabled = rs.applying || !selectedCount || rs.confirmText !== 'RESTORE';
    };

    var applyBtn = el('button', 'btn', rs.applying ? 'Restoring…' : ('Apply selected rows (' + selectedCount + ')'));
    applyBtn.type = 'button';
    applyBtn.disabled = rs.applying || !selectedCount || rs.confirmText !== 'RESTORE';
    applyBtn.style.cssText = 'min-height:36px;padding:0 14px;font-size:13px;background:#C1121F;color:#FFFFFF';
    applyBtn.onclick = applyRestoreRows;

    applyBar.appendChild(confInp);
    applyBar.appendChild(applyBtn);
    box.appendChild(applyBar);
    return box;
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
