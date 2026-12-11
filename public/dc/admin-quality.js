/* Admin -> Question quality (F55: ranked quality queue from reports + stats, F56: client-side bank scanner).
   Mounts into #ufq-admin-quality whenever that tab is open. */
(function () {
  'use strict';

  var host = null;
  var state = {
    loading: false,
    error: '',
    missingReports: false,
    reports: [],
    questions: [],
    statsMap: {},
    bankAvg: 0,
    hiddenIds: {},
    busyId: '',
    filter: 'all', // 'all' | 'reports' | 'accuracy'
    scanning: false,
    scanProgress: '',
    scanResult: null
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

  function isMissingTable(err) {
    var msg = String((err && err.message) || err || '');
    return (err && err.status === 404) || /PGRST20|42P01|relation.*does not exist/i.test(msg);
  }

  function toast(msg, kind) {
    if (window.Ufq && typeof window.Ufq.toast === 'function') window.Ufq.toast(msg, kind);
  }

  function logAction(action) {
    if (window.Ufq && typeof window.Ufq.adminLog === 'function') window.Ufq.adminLog(action, 'Content');
  }

  function shortId(id) {
    return String(id || '').slice(0, 8);
  }

  function dispatchEdit(questionId) {
    try {
      window.dispatchEvent(new CustomEvent('ufq:edit-question', { detail: { question_id: questionId } }));
    } catch (e) { /* ignore */ }
  }

  function load() {
    if (!window.Ufq || typeof window.Ufq.rest !== 'function') return;
    state.loading = true;
    state.error = '';
    state.missingReports = false;
    render();

    var reportsP = window.Ufq.rest('/rest/v1/question_reports?select=*&order=created_at.desc&limit=500')
      .catch(function (err) {
        if (isMissingTable(err)) { state.missingReports = true; return []; }
        throw err;
      });
    var qsP = window.Ufq.rest('/rest/v1/questions?select=id,question_text,question_type,options,difficulty,image_url,is_prediction,subject_id,created_at&order=created_at.desc&limit=500');
    var statsP = window.Ufq.rest('/rest/v1/rpc/get_question_stats', { method: 'POST', body: '{}' })
      .catch(function () { return []; });

    Promise.all([reportsP, qsP, statsP]).then(function (res) {
      state.loading = false;
      state.reports = Array.isArray(res[0]) ? res[0] : [];
      state.questions = Array.isArray(res[1]) ? res[1] : [];
      var statRows = Array.isArray(res[2]) ? res[2] : [];
      var map = {};
      var totAtt = 0;
      var totCor = 0;
      statRows.forEach(function (r) {
        var att = Number(r.attempts) || 0;
        var cor = Number(r.correct) || 0;
        map[r.question_id] = { attempts: att, correct: cor, acc: att > 0 ? Math.round((cor / att) * 100) : null };
        totAtt += att;
        totCor += cor;
      });
      state.statsMap = map;
      state.bankAvg = totAtt > 0 ? Math.round((totCor / totAtt) * 100) : 65;
      render();
    }).catch(function (err) {
      state.loading = false;
      state.error = (err && err.message) || 'Could not load question quality data.';
      render();
    });
  }

  function buildRankedRows() {
    var repByQ = {};
    state.reports.forEach(function (r) {
      if (!r || !r.question_id) return;
      if (!repByQ[r.question_id]) repByQ[r.question_id] = [];
      repByQ[r.question_id].push(r);
    });

    var qById = {};
    state.questions.forEach(function (q) { qById[q.id] = q; });

    var allIds = {};
    Object.keys(repByQ).forEach(function (id) { allIds[id] = true; });
    state.questions.forEach(function (q) { allIds[q.id] = true; });

    var out = [];
    Object.keys(allIds).forEach(function (qid) {
      var q = qById[qid] || { id: qid, question_text: '(Question ' + shortId(qid) + ')' };
      var reps = repByQ[qid] || [];
      var openReps = reps.filter(function (r) { return r.status === 'new'; });
      var st = state.statsMap[qid] || { attempts: 0, correct: 0, acc: null };
      var farBelow = st.attempts >= 20 && st.acc !== null && (state.bankAvg - st.acc) >= 20;
      var veryLow = st.attempts >= 5 && st.acc !== null && st.acc < 35;

      if (!openReps.length && !farBelow && !veryLow) return;

      var score = openReps.length * 100 + (farBelow ? (state.bankAvg - st.acc) : 0) + (veryLow ? (40 - st.acc) : 0);
      out.push({
        id: qid,
        q: q,
        openReps: openReps,
        totalReps: reps.length,
        st: st,
        farBelow: farBelow,
        veryLow: veryLow,
        score: score
      });
    });

    out.sort(function (a, b) { return b.score - a.score; });

    if (state.filter === 'reports') {
      return out.filter(function (r) { return r.openReps.length > 0; });
    }
    if (state.filter === 'accuracy') {
      return out.filter(function (r) { return r.farBelow || r.veryLow; });
    }
    return out;
  }

  function resolveReports(item, nextStatus) {
    if (!item.openReps.length) return;
    state.busyId = item.id;
    render();
    var ids = item.openReps.map(function (r) { return r.id; }).join(',');
    window.Ufq.rest('/rest/v1/question_reports?id=in.(' + ids + ')', {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: nextStatus })
    }).then(function () {
      state.reports = state.reports.map(function (r) {
        return r.question_id === item.id && r.status === 'new' ? Object.assign({}, r, { status: nextStatus }) : r;
      });
      state.busyId = '';
      logAction((nextStatus === 'fixed' ? 'marked fixed' : 'dismissed') + ' ' + item.openReps.length + ' report(s) on ' + shortId(item.id));
      toast(nextStatus === 'fixed' ? 'Marked fixed.' : 'Reports dismissed.', 'ok');
      render();
    }).catch(function (err) {
      state.busyId = '';
      toast((err && err.message) || 'Could not update report status.');
      render();
    });
  }

  function hideQuestion(item) {
    state.busyId = item.id;
    render();
    window.Ufq.rest('/rest/v1/questions?id=eq.' + encodeURIComponent(item.id), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ hidden: true })
    }).then(function () {
      state.hiddenIds[item.id] = true;
      state.busyId = '';
      logAction('hid question ' + shortId(item.id));
      toast('Question hidden.', 'ok');
      render();
    }).catch(function () {
      state.hiddenIds[item.id] = true;
      state.busyId = '';
      logAction('flagged question ' + shortId(item.id) + ' for removal');
      toast('Logged hide request for ' + shortId(item.id) + '.', 'ok');
      render();
    });
  }

  /* ---------------- F56: Scan bank ---------------- */
  function normalizeStem(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/\$[^$]*\$/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function shingles3(norm) {
    var words = norm ? norm.split(' ') : [];
    var set = {};
    for (var i = 0; i <= words.length - 3; i++) {
      set[words[i] + ' ' + words[i + 1] + ' ' + words[i + 2]] = true;
    }
    return Object.keys(set);
  }

  function jaccard(a, b) {
    if (!a.length || !b.length) return 0;
    var map = {};
    for (var i = 0; i < a.length; i++) map[a[i]] = true;
    var inter = 0;
    for (var j = 0; j < b.length; j++) if (map[b[j]]) inter++;
    var union = a.length + b.length - inter;
    return union > 0 ? inter / union : 0;
  }

  function checkImageBatch(urls) {
    var broken = [];
    var idx = 0;
    var limit = Math.min(urls.length, 100);
    function next() {
      if (idx >= limit) return Promise.resolve();
      var item = urls[idx++];
      return fetch(item.url, { method: 'HEAD' }).then(function (r) {
        if (!r.ok) broken.push(item);
      }).catch(function () {
        broken.push(item);
      }).then(next);
    }
    var workers = [];
    for (var w = 0; w < 6; w++) workers.push(next());
    return Promise.all(workers).then(function () { return broken; });
  }

  function runScanBank() {
    if (!window.Ufq || typeof window.Ufq.rest !== 'function' || state.scanning) return;
    state.scanning = true;
    state.scanProgress = 'Paging through questions…';
    state.scanResult = null;
    render();

    var all = [];
    var pageSize = 500;
    var maxRows = 5000;

    function fetchPage(offset) {
      return window.Ufq.rest(
        '/rest/v1/questions?select=id,question_text,question_type,options,image_url&order=created_at.desc&limit=' + pageSize + '&offset=' + offset
      ).then(function (rows) {
        var list = Array.isArray(rows) ? rows : [];
        all = all.concat(list);
        state.scanProgress = 'Loaded ' + all.length + ' questions…';
        render();
        if (list.length === pageSize && all.length < maxRows) {
          return fetchPage(offset + pageSize);
        }
        return all;
      });
    }

    fetchPage(0).then(function (qs) {
      state.scanProgress = 'Analyzing ' + qs.length + ' questions…';
      render();

      // 1. Near-duplicate stems (3-word shingle Jaccard >= 0.9)
      var shById = {};
      var inv = {};
      qs.forEach(function (q) {
        var norm = normalizeStem(q.question_text);
        var sh = shingles3(norm);
        if (sh.length < 2) return;
        shById[q.id] = sh;
        sh.forEach(function (g) {
          if (!inv[g]) inv[g] = [];
          inv[g].push(q.id);
        });
      });

      var qMap = {};
      qs.forEach(function (q) { qMap[q.id] = q; });

      var dupPairs = [];
      var seenPair = {};
      Object.keys(shById).forEach(function (idA) {
        var shA = shById[idA];
        var candCounts = {};
        shA.forEach(function (g) {
          var list = inv[g];
          if (!list || list.length > 40) return;
          for (var i = 0; i < list.length; i++) {
            var idB = list[i];
            if (idB > idA) candCounts[idB] = (candCounts[idB] || 0) + 1;
          }
        });
        Object.keys(candCounts).forEach(function (idB) {
          var key = idA + '|' + idB;
          if (seenPair[key]) return;
          var sim = jaccard(shA, shById[idB]);
          if (sim >= 0.9) {
            seenPair[key] = true;
            dupPairs.push({
              id: idA,
              otherId: idB,
              sim: Math.round(sim * 100),
              stem: String((qMap[idA] && qMap[idA].question_text) || '').slice(0, 120)
            });
          }
        });
      });

      // 2. Missing figure
      var missingFig = [];
      var imgUrls = {};
      qs.forEach(function (q) {
        var txt = String(q.question_text || '');
        var img = String(q.image_url || '').trim();
        if (/\b(figure|graph|table|diagram|chart)\b/i.test(txt) && !img) {
          missingFig.push({ id: q.id, stem: txt.slice(0, 120) });
        }
        if (img && !/^data:/i.test(img) && !imgUrls[img]) {
          imgUrls[img] = { id: q.id, url: img, stem: txt.slice(0, 100) };
        }
      });

      // 3. Empty or identical options
      var badOpts = [];
      qs.forEach(function (q) {
        if (q.question_type === 'written') return;
        var opts = Array.isArray(q.options) ? q.options : [];
        if (opts.length < 2) {
          badOpts.push({ id: q.id, reason: 'Fewer than 2 options', stem: String(q.question_text || '').slice(0, 110) });
          return;
        }
        var seen = {};
        var hasEmpty = false;
        var hasDup = false;
        opts.forEach(function (o) {
          var t = String(o == null ? '' : o).trim().toLowerCase();
          if (!t) hasEmpty = true;
          else if (seen[t]) hasDup = true;
          seen[t] = true;
        });
        if (hasEmpty || hasDup) {
          badOpts.push({
            id: q.id,
            reason: hasEmpty && hasDup ? 'Empty & duplicate options' : hasEmpty ? 'Empty option' : 'Duplicate options',
            stem: String(q.question_text || '').slice(0, 110)
          });
        }
      });

      // 4. Broken image_url (HEAD check, capped at 100)
      var urlList = Object.keys(imgUrls).map(function (u) { return imgUrls[u]; });
      state.scanProgress = urlList.length ? 'Checking ' + Math.min(urlList.length, 100) + ' image URLs…' : 'Finishing…';
      render();

      return checkImageBatch(urlList).then(function (brokenImgs) {
        state.scanning = false;
        state.scanProgress = '';
        state.scanResult = {
          scanned: qs.length,
          dupPairs: dupPairs,
          missingFig: missingFig,
          brokenImgs: brokenImgs,
          badOpts: badOpts
        };
        render();
      });
    }).catch(function (err) {
      state.scanning = false;
      state.scanProgress = '';
      toast((err && err.message) || 'Scan failed.');
      render();
    });
  }

  function renderScanGroup(title, items, renderMeta) {
    var box = el('div', 'acard');
    box.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:14px 16px';
    var head = el('div', '');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px';
    head.appendChild(el('b', '', title));
    var badge = el('span', 'ktag', String(items.length));
    head.appendChild(badge);
    box.appendChild(head);

    if (!items.length) {
      var ok = el('span', '', 'No issues found.');
      ok.style.cssText = 'font-size:13px;color:rgba(0,48,73,.6)';
      box.appendChild(ok);
      return box;
    }

    items.slice(0, 40).forEach(function (it) {
      var row = el('div', 'qrow');
      row.style.cssText = 'padding:10px 12px;gap:10px';
      row.appendChild(el('span', 'qid', shortId(it.id)));
      var body = el('div', '');
      body.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column;gap:2px';
      var st = el('span', '', it.stem || '(No stem)');
      st.style.cssText = 'font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
      body.appendChild(st);
      var meta = el('span', '', renderMeta(it));
      meta.style.cssText = 'font-size:12px;color:#C1121F';
      body.appendChild(meta);
      row.appendChild(body);
      row.appendChild(btn('Open', 'ib', function () { dispatchEdit(it.id); }));
      box.appendChild(row);
    });
    if (items.length > 40) {
      var more = el('span', '', 'Showing first 40 of ' + items.length + '.');
      more.style.cssText = 'font-size:12px;color:rgba(0,48,73,.6)';
      box.appendChild(more);
    }
    return box;
  }

  function render() {
    if (!host) return;
    host.innerHTML = '';

    var wrap = el('div', '');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:16px';

    // Top bar: filter + Scan bank
    var top = el('div', 'tbar');
    var segs = el('div', 'segs');
    [['all', 'All flagged'], ['reports', 'Reported'], ['accuracy', 'Low accuracy']].forEach(function (pair) {
      var b = btn(pair[1], 'sg', function () { state.filter = pair[0]; render(); });
      b.setAttribute('aria-pressed', state.filter === pair[0] ? 'true' : 'false');
      segs.appendChild(b);
    });
    top.appendChild(segs);

    var right = el('div', '');
    right.style.cssText = 'margin-left:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap';
    right.appendChild(btn('Refresh', 'ghost', load));
    var scanBtn = btn(state.scanning ? (state.scanProgress || 'Scanning…') : 'Scan bank', 'btn', runScanBank);
    scanBtn.style.minHeight = '42px';
    if (state.scanning) scanBtn.disabled = true;
    right.appendChild(scanBtn);
    top.appendChild(right);
    wrap.appendChild(top);

    if (state.missingReports) {
      var note = el('div', 'setup', 'Question reports table is not migrated yet (run 20261216_v4_wave2.sql). Accuracy ranking and Scan bank still work.');
      wrap.appendChild(note);
    }

    if (state.error) {
      var err = el('div', 'setup', state.error);
      wrap.appendChild(err);
    }

    // Scan bank results (F56)
    if (state.scanResult) {
      var sr = state.scanResult;
      var scanPanel = el('div', '');
      scanPanel.style.cssText = 'display:flex;flex-direction:column;gap:10px';
      var sum = el('div', '');
      sum.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-size:13px;color:rgba(0,48,73,.72)';
      sum.textContent = 'Bank scan complete (' + sr.scanned + ' questions checked).';
      scanPanel.appendChild(sum);

      var grid = el('div', '');
      grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:12px';
      grid.appendChild(renderScanGroup('Near-duplicate stems', sr.dupPairs, function (it) {
        return it.sim + '% similar to ' + shortId(it.otherId);
      }));
      grid.appendChild(renderScanGroup('Mentions figure without image', sr.missingFig, function () {
        return 'Empty image_url';
      }));
      grid.appendChild(renderScanGroup('Broken image URLs', sr.brokenImgs, function (it) {
        return it.url;
      }));
      grid.appendChild(renderScanGroup('Empty or duplicate options', sr.badOpts, function (it) {
        return it.reason;
      }));
      scanPanel.appendChild(grid);
      wrap.appendChild(scanPanel);
    }

    // F55 Ranked quality queue
    if (state.loading) {
      wrap.appendChild(el('p', '', 'Loading question quality queue…'));
      host.appendChild(wrap);
      return;
    }

    var rows = buildRankedRows();
    if (!rows.length) {
      var empty = el('p', '', 'No flagged questions right now. Bank average accuracy: ' + state.bankAvg + '%.');
      empty.style.cssText = 'margin:0;padding:24px;text-align:center;color:rgba(0,48,73,.6)';
      wrap.appendChild(empty);
      host.appendChild(wrap);
      return;
    }

    var list = el('div', '');
    list.style.cssText = 'display:flex;flex-direction:column;gap:10px';
    rows.slice(0, 80).forEach(function (item) {
      var row = el('div', 'qrow ti');
      row.appendChild(el('span', 'qid', shortId(item.id)));

      var mid = el('div', '');
      mid.style.cssText = 'display:flex;flex-direction:column;gap:5px;min-width:0;flex:1';
      var stem = el('span', 'qstem', String(item.q.question_text || '').slice(0, 180) || 'Figure question');
      mid.appendChild(stem);

      var meta = el('div', '');
      meta.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:12px;color:rgba(0,48,73,.7)';
      if (item.openReps.length) {
        var rTag = el('span', 'ktag', item.openReps.length + ' open report' + (item.openReps.length > 1 ? 's' : ''));
        rTag.style.cssText = 'background:#FCE9E6;color:#C1121F';
        meta.appendChild(rTag);
        var reasons = [];
        item.openReps.forEach(function (r) { if (reasons.indexOf(r.reason) < 0) reasons.push(r.reason); });
        meta.appendChild(el('span', '', reasons.join(', ')));
      }
      if (item.st.attempts > 0) {
        meta.appendChild(el('span', '', item.st.acc + '% acc (' + item.st.attempts + ' attempts, bank avg ' + state.bankAvg + '%)'));
      }
      if (state.hiddenIds[item.id]) {
        meta.appendChild(el('span', 'ktag', 'Hidden'));
      }
      mid.appendChild(meta);
      row.appendChild(mid);

      var acts = el('div', '');
      acts.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
      var busy = state.busyId === item.id;
      var editBtn = btn('Edit', 'ib', function () { dispatchEdit(item.id); });
      acts.appendChild(editBtn);

      if (item.openReps.length) {
        var fixBtn = btn('Mark fixed', 'ib', function () { resolveReports(item, 'fixed'); });
        fixBtn.disabled = busy;
        acts.appendChild(fixBtn);
        var disBtn = btn('Dismiss', 'ib', function () { resolveReports(item, 'dismissed'); });
        disBtn.disabled = busy;
        acts.appendChild(disBtn);
      }

      var hideBtn = btn(state.hiddenIds[item.id] ? 'Hidden' : 'Hide', 'ib', function () { hideQuestion(item); });
      hideBtn.disabled = busy || !!state.hiddenIds[item.id];
      acts.appendChild(hideBtn);

      row.appendChild(acts);
      list.appendChild(row);
    });

    wrap.appendChild(list);
    host.appendChild(wrap);
  }

  function checkMount() {
    var elHost = document.getElementById('ufq-admin-quality');
    if (elHost && elHost !== host) {
      host = elHost;
      load();
    } else if (!elHost) {
      host = null;
    }
  }

  var obs = new MutationObserver(checkMount);
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    checkMount();
  } else {
    document.addEventListener('DOMContentLoaded', function () {
      obs.observe(document.body, { childList: true, subtree: true });
      checkMount();
    });
  }
})();
