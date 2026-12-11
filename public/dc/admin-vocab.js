/* Admin -> Vocabulary: search, edit, hide, or add custom vocabulary words via vocab_edits.
   Mounted into #ufq-admin-vocab whenever that tab is open. */
(function () {
  'use strict';
  var PAGE = 50;
  var U = null, host = null;
  var baseWords = null, edits = {}, editsAvailable = true, loadError = null;
  var query = '', filter = 'all', limit = PAGE, editing = null;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function btn(cls, label, fn) {
    var b = el('button', cls, label);
    b.type = 'button';
    if (fn) b.onclick = fn;
    return b;
  }
  function field(label, node) {
    var l = el('label', 'flab', label);
    l.appendChild(node);
    return l;
  }
  function norm(w) { return String(w || '').trim().toLowerCase(); }
  function parseSynonyms(str) {
    return String(str || '').split(/[;,]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function formatSynonyms(arr) {
    if (Array.isArray(arr)) return arr.join('; ');
    return String(arr || '');
  }
  function logAction(msg) {
    if (U && typeof U.adminLog === 'function') U.adminLog(msg, 'Content');
  }

  function load() {
    loadError = null;
    var pWords = fetch('/dc/vocab.json').then(function (r) {
      if (!r.ok) throw new Error('Could not load /dc/vocab.json.');
      return r.json();
    });
    var pEdits = U.rest('/rest/v1/vocab_edits?select=*', { keepCache: true }).then(
      function (rows) { editsAvailable = true; return rows || []; },
      function () { editsAvailable = false; return []; }
    );
    Promise.all([pWords, pEdits]).then(function (res) {
      baseWords = Array.isArray(res[0]) ? res[0] : [];
      edits = {};
      (res[1] || []).forEach(function (r) {
        if (r && r.word) edits[norm(r.word)] = r;
      });
      draw();
    }, function (e) {
      loadError = (e && e.message) || 'Could not load vocabulary.';
      baseWords = [];
      draw();
    });
  }

  function mergedItems() {
    var out = [], seen = {};
    (baseWords || []).forEach(function (x) {
      var w = String(x[0] || '');
      var k = norm(w);
      seen[k] = true;
      var ed = edits[k];
      out.push({
        word: ed ? ed.word : w,
        definition: ed && ed.definition != null ? ed.definition : (x[1] || ''),
        example: ed && ed.example != null ? ed.example : (x[2] || ''),
        synonyms: ed && Array.isArray(ed.synonyms) ? ed.synonyms.join('; ') : (x[3] || ''),
        hidden: !!(ed && ed.hidden),
        hasEdit: !!ed,
        isCustom: false,
        orig: { word: w, definition: x[1] || '', example: x[2] || '', synonyms: x[3] || '' }
      });
    });
    Object.keys(edits).forEach(function (k) {
      if (seen[k]) return;
      var ed = edits[k];
      out.push({
        word: ed.word,
        definition: ed.definition || '',
        example: ed.example || '',
        synonyms: formatSynonyms(ed.synonyms),
        hidden: !!ed.hidden,
        hasEdit: true,
        isCustom: true,
        orig: null
      });
    });
    return out;
  }

  function editorCard(item) {
    var isNew = !!item._new;
    var box = el('div', 'acard');
    box.style.cssText = 'display:flex;flex-direction:column;gap:12px';
    box.appendChild(el('span', 'cap', isNew ? 'Add custom word' : ('Edit word: ' + item.word)));

    var wInp = el('input', 'ainp');
    wInp.type = 'text';
    wInp.value = item.word || '';
    wInp.placeholder = 'e.g. ephemeral';
    if (!isNew) wInp.disabled = true;

    var defInp = el('textarea', 'ainp ta');
    defInp.value = item.definition || '';
    defInp.rows = 2;
    defInp.placeholder = 'Clear, concise definition';

    var exInp = el('textarea', 'ainp ta');
    exInp.value = item.example || '';
    exInp.rows = 2;
    exInp.placeholder = 'Example sentence using the word';

    var synInp = el('input', 'ainp');
    synInp.type = 'text';
    synInp.value = item.synonyms || '';
    synInp.placeholder = 'e.g. fleeting; temporary; brief';

    var hidChk = el('input');
    hidChk.type = 'checkbox';
    hidChk.checked = !!item.hidden;
    var hidLab = el('label');
    hidLab.style.cssText = 'display:flex;gap:8px;align-items:center;font-weight:600;font-size:13px;color:#003049';
    hidLab.appendChild(hidChk);
    hidLab.appendChild(document.createTextNode('Hidden from students'));

    var acts = el('div');
    acts.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;align-items:center';

    var saveBtn = btn('btn', isNew ? 'Add word' : 'Save changes', function () {
      if (!editsAvailable) return U.toast('Run the vocab_edits migration first.');
      var w = isNew ? norm(wInp.value) : item.word;
      if (!w) return U.toast('Enter a word.');
      var me = (U.user && U.user()) || {};
      var payload = {
        word: w,
        definition: defInp.value.trim(),
        example: exInp.value.trim(),
        synonyms: parseSynonyms(synInp.value),
        hidden: !!hidChk.checked,
        updated_by: me.id || null,
        updated_at: new Date().toISOString()
      };
      saveBtn.disabled = true;
      U.rest('/rest/v1/vocab_edits?on_conflict=word', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(payload)
      }).then(function () {
        var verb = isNew ? 'added' : (!item.hidden && payload.hidden ? 'hid' : (item.hidden && !payload.hidden ? 'unhid' : 'edited'));
        logAction(verb + ' vocab word "' + w + '"' + (isNew && payload.hidden ? ' (hidden)' : ''));
        editing = null;
        U.toast('Saved.');
        load();
      }, function (e) {
        saveBtn.disabled = false;
        U.toast((e && e.message) || 'Could not save.');
      });
    });
    saveBtn.style.minHeight = '44px';
    if (!editsAvailable) saveBtn.disabled = true;
    acts.appendChild(saveBtn);

    if (!isNew && item.hasEdit) {
      var resetBtn = btn('sg', item.isCustom ? 'Delete custom word' : 'Reset to default', function () {
        if (!editsAvailable) return;
        var msg = item.isCustom ? ('Delete custom word "' + item.word + '"?') : ('Reset "' + item.word + '" to its default definition?');
        if (!window.confirm(msg)) return;
        resetBtn.disabled = true;
        U.rest('/rest/v1/vocab_edits?word=eq.' + encodeURIComponent(item.word), {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' }
        }).then(function () {
          logAction((item.isCustom ? 'deleted vocab word "' : 'reset vocab word "') + item.word + '"');
          editing = null;
          U.toast(item.isCustom ? 'Deleted.' : 'Reset to default.');
          load();
        }, function (e) {
          resetBtn.disabled = false;
          U.toast((e && e.message) || 'Could not reset.');
        });
      });
      acts.appendChild(resetBtn);
    }

    acts.appendChild(btn('sg', 'Cancel', function () { editing = null; draw(); }));

    [field('Word', wInp), field('Definition', defInp), field('Example', exInp), field('Synonyms (semicolon or comma separated)', synInp), hidLab, acts]
      .forEach(function (n) { box.appendChild(n); });
    return box;
  }

  function draw() {
    if (!host || !host.isConnected) return;
    host.textContent = '';
    host.style.cssText = 'display:flex;flex-direction:column;gap:16px';

    if (baseWords === null) {
      host.appendChild(el('p', '', 'Loading vocabulary…'));
      return;
    }
    if (loadError) {
      host.appendChild(el('p', '', loadError));
      return;
    }

    if (!editsAvailable) {
      var warn = el('div', 'acard');
      warn.style.cssText = 'background:#F6DDB0;box-shadow:none;color:#780000;font-size:14px;font-weight:500';
      warn.textContent = 'The vocab_edits table is not available yet. Run supabase/migrations/20261212_admin_v2.sql in the Supabase SQL Editor, then reload. Showing read-only defaults.';
      host.appendChild(warn);
    }

    var top = el('div', 'acard');
    top.style.cssText = 'display:flex;flex-direction:column;gap:12px';

    var bar = el('div');
    bar.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;align-items:center';
    var srch = el('input', 'ainp');
    srch.type = 'search';
    srch.value = query;
    srch.placeholder = 'Search word, definition, or synonym…';
    srch.style.cssText = 'flex:1;min-width:220px';
    srch.oninput = function () {
      query = srch.value;
      limit = PAGE;
      renderList();
    };
    bar.appendChild(srch);

    var addBtn = btn('btn', '+ Add custom word', function () {
      editing = { _new: true, word: '', definition: '', example: '', synonyms: '', hidden: false };
      draw();
    });
    addBtn.style.minHeight = '46px';
    if (!editsAvailable) addBtn.disabled = true;
    bar.appendChild(addBtn);
    top.appendChild(bar);

    var filters = el('div');
    filters.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;align-items:center';
    [['all', 'All'], ['edited', 'Edited'], ['hidden', 'Hidden'], ['custom', 'Custom']].forEach(function (f) {
      var b = btn('sg', f[1], function () {
        filter = f[0];
        limit = PAGE;
        draw();
      });
      b.setAttribute('aria-pressed', filter === f[0] ? 'true' : 'false');
      filters.appendChild(b);
    });
    top.appendChild(filters);
    host.appendChild(top);

    if (editing) host.appendChild(editorCard(editing));

    var listBox = el('div');
    listBox.style.cssText = 'display:flex;flex-direction:column;gap:10px';
    host.appendChild(listBox);

    function renderList() {
      listBox.textContent = '';
      var q = norm(query);
      var all = mergedItems().filter(function (it) {
        if (filter === 'edited' && !it.hasEdit) return false;
        if (filter === 'hidden' && !it.hidden) return false;
        if (filter === 'custom' && !it.isCustom) return false;
        if (!q) return true;
        return it.word.toLowerCase().indexOf(q) > -1 ||
          it.definition.toLowerCase().indexOf(q) > -1 ||
          it.synonyms.toLowerCase().indexOf(q) > -1;
      });

      var shown = all.slice(0, limit);
      var meta = el('small', '', 'Showing ' + shown.length + ' of ' + all.length + ' words');
      meta.style.color = 'rgba(0,48,73,.6)';
      listBox.appendChild(meta);

      shown.forEach(function (it) {
        var row = el('div', 'qrow');
        var info = el('div');
        info.style.cssText = 'display:flex;flex-direction:column;gap:4px;min-width:0;flex:1';

        var head = el('div');
        head.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap';
        head.appendChild(el('b', '', it.word));
        if (it.isCustom) head.appendChild(el('span', 'ktag inm', 'Custom'));
        else if (it.hasEdit) head.appendChild(el('span', 'ktag fig', 'Edited'));
        if (it.hidden) head.appendChild(el('span', 'ktag', 'Hidden'));
        info.appendChild(head);

        info.appendChild(el('span', '', it.definition || '(no definition)'));
        if (it.synonyms) {
          var synEl = el('small', '', 'Synonyms: ' + it.synonyms);
          synEl.style.color = 'rgba(0,48,73,.6)';
          info.appendChild(synEl);
        }
        row.appendChild(info);

        var editBtn = btn('ib', 'Edit', function () {
          editing = it;
          draw();
          window.scrollTo(0, 0);
        });
        row.appendChild(editBtn);

        if (it.hasEdit && editsAvailable) {
          row.appendChild(btn('sg', it.isCustom ? 'Delete' : 'Reset', function () {
            var msg = it.isCustom ? ('Delete custom word "' + it.word + '"?') : ('Reset "' + it.word + '" to default?');
            if (!window.confirm(msg)) return;
            U.rest('/rest/v1/vocab_edits?word=eq.' + encodeURIComponent(it.word), {
              method: 'DELETE',
              headers: { Prefer: 'return=minimal' }
            }).then(function () {
              logAction((it.isCustom ? 'deleted vocab word "' : 'reset vocab word "') + it.word + '"');
              U.toast(it.isCustom ? 'Deleted.' : 'Reset.');
              load();
            }, function (e) { U.toast((e && e.message) || 'Could not reset.'); });
          }));
        }
        listBox.appendChild(row);
      });

      if (!shown.length) listBox.appendChild(el('p', '', 'No matching words.'));

      if (all.length > shown.length) {
        var more = btn('sg', 'Show more (' + (all.length - shown.length) + ' remaining)', function () {
          limit += PAGE;
          renderList();
        });
        more.style.alignSelf = 'flex-start';
        listBox.appendChild(more);
      }
    }

    renderList();
  }

  function watch() {
    var now = document.getElementById('ufq-admin-vocab');
    if (now && now !== host && window.Ufq) {
      host = now;
      U = window.Ufq;
      editing = null;
      query = '';
      filter = 'all';
      limit = PAGE;
      draw();
      load();
    } else if (!now) {
      host = null;
    }
  }

  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
