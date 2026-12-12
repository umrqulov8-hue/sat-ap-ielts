/* UFQ vocabulary: the unit word lists, each student's own words and review boxes, and "Add to vocabulary".
   Used by the Learning Hub and by Practice. Words are kept in this browser first and mirrored to the
   vocab_words table, so everything still works before that table exists. */
(function () {
  'use strict';
  if (window.UfqVocab) return;

  var SIZE = 20;
  var GAPS = [0, 1, 3, 7, 14, 30]; /* days until a word comes back, by box */
  var listP = null, mineP = null, remote = true;

  function U() { return window.Ufq; }
  function uid() { return ((U().user && U().user()) || {}).id || ''; }
  function key() { return 'ufq_vocab_' + uid(); }
  function readLocal() { try { return JSON.parse(localStorage.getItem(key()) || '{}') || {}; } catch (e) { return {}; } }
  function writeLocal(map) { try { localStorage.setItem(key(), JSON.stringify(map)); } catch (e) { /* storage full or blocked */ } }
  function norm(w) { return String(w || '').toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '').replace(/\s+/g, ' '); }

  /* [word, definition, example, synonyms] */
  function slots() {
    if (!listP) {
      var baseP = fetch('/dc/vocab.json').then(function (r) { if (!r.ok) throw new Error('Could not load the word list.'); return r.json(); });
      var editsP = (U() && typeof U().rest === 'function')
        ? U().rest('/rest/v1/vocab_edits?select=*', { keepCache: true }).then(function (r) { return Array.isArray(r) ? r : []; }, function () { return []; })
        : Promise.resolve([]);
      listP = Promise.all([baseP, editsP]).then(function (res) {
        var base = Array.isArray(res[0]) ? res[0] : [];
        var edits = Array.isArray(res[1]) ? res[1] : [];
        if (!edits.length) return base;
        var by = {}, seen = {}, out = [];
        edits.forEach(function (ed) {
          var k = String((ed && ed.word) || '').trim().toLowerCase();
          if (k) by[k] = ed;
        });
        base.forEach(function (x) {
          var k = String((x && x[0]) || '').trim().toLowerCase();
          if (k) seen[k] = true;
          var ed = by[k];
          if (!ed) { out.push(x); return; }
          /* keep the slot so the words after it stay in the same unit */
          if (ed.hidden === true) { out.push(null); return; }
          out.push([
            x[0],
            ed.definition != null ? ed.definition : (x[1] || ''),
            ed.example != null ? ed.example : (x[2] || ''),
            Array.isArray(ed.synonyms) ? ed.synonyms.join('; ') : (ed.synonyms != null ? ed.synonyms : (x[3] || ''))
          ]);
        });
        edits.forEach(function (ed) {
          var k = String((ed && ed.word) || '').trim().toLowerCase();
          if (!k || seen[k] || ed.hidden === true) return;
          seen[k] = true;
          out.push([
            ed.word,
            ed.definition || '',
            ed.example || '',
            Array.isArray(ed.synonyms) ? ed.synonyms.join('; ') : (ed.synonyms || '')
          ]);
        });
        return out;
      });
      listP.catch(function () { listP = null; });
    }
    return listP;
  }
  /* listP keeps a null where an admin hid a word, so units keep their words; callers never see the nulls */
  function words() { return slots().then(function (all) { return all.filter(Boolean); }); }
  function units() {
    return slots().then(function (all) {
      var out = [];
      for (var i = 0; i < all.length; i += SIZE) out.push({ n: out.length + 1, words: all.slice(i, i + SIZE).filter(Boolean) });
      return out;
    });
  }
  /* the one to three meanings shown for a word: "definition; synonym; synonym" */
  function meaning(x) { return x ? x[1] + (x[3] ? '; ' + x[3] : '') : ''; }
  /* a word from the lists, also when it is met in another form (abates, abated, abating) */
  function find(word) {
    var w = norm(word);
    var forms = [w, w.replace(/ies$/, 'y'), w.replace(/ied$/, 'y'), w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/ed$/, ''), w.replace(/d$/, ''), w.replace(/ing$/, ''), w.replace(/ing$/, 'e'), w.replace(/ly$/, '')];
    return words().then(function (all) {
      var by = {};
      all.forEach(function (x) { by[x[0]] = x; });
      for (var i = 0; i < forms.length; i++) if (by[forms[i]]) return by[forms[i]];
      return null;
    }).catch(function () { return null; });
  }

  /* ---------------- the student's own rows ---------------- */
  function mine() {
    if (!mineP) {
      var local = readLocal();
      mineP = U().rest('/rest/v1/vocab_words?select=word,definition,example,source,saved,box,due_at,updated_at&limit=5000', { keepCache: true }).then(function (rows) {
        remote = true;
        var map = readLocal(), seen = {};
        (rows || []).forEach(function (r) {
          seen[r.word] = true;
          if (!map[r.word] || String(map[r.word].updated_at || '') < String(r.updated_at || '')) map[r.word] = r;
        });
        writeLocal(map);
        Object.keys(map).forEach(function (w) { if (!seen[w]) push(map[w]); }); /* saved while the table was away */
        return map;
      }, function () { remote = false; return local; });
    }
    return mineP;
  }
  function push(row) {
    var body = { user_id: uid(), word: row.word, definition: row.definition || '', example: row.example || '', source: row.source || '', saved: !!row.saved, box: row.box || 0, due_at: row.due_at || null, updated_at: row.updated_at };
    return U().rest('/rest/v1/vocab_words?on_conflict=user_id,word', { method: 'POST', keepCache: true, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(body) })
      .then(function () { remote = true; }, function () { remote = false; });
  }
  function put(word, patch) {
    return mine().then(function (map) {
      var row = Object.assign({ word: word, definition: '', example: '', source: '', saved: false, box: 0, due_at: null }, map[word], patch, { updated_at: new Date().toISOString() });
      map[word] = row;
      writeLocal(map);
      push(row);
      return row;
    });
  }
  function drop(word) {
    return mine().then(function (map) {
      delete map[word];
      writeLocal(map);
      return U().rest('/rest/v1/vocab_words?word=eq.' + encodeURIComponent(word) + '&user_id=eq.' + uid(), { method: 'DELETE', keepCache: true, headers: { Prefer: 'return=minimal' } }).catch(function () { /* offline or no table */ });
    });
  }
  function boxGrade(map, keyName, knew, extra) {
    var box = knew ? Math.min(((map[keyName] && map[keyName].box) || 0) + 1, GAPS.length - 1) : 0;
    var dueAt = new Date(Date.now() + (knew ? GAPS[box] * 86400000 : 0));
    return Object.assign({}, map[keyName], extra, { box: box, due_at: dueAt.toISOString(), updated_at: new Date().toISOString() });
  }
  function boxDue(map) {
    var now = new Date().toISOString();
    return Object.keys(map || {}).map(function (k) { return map[k]; }).filter(function (r) { return r && r.due_at && r.due_at <= now; });
  }
  function grade(word, knew, extra) {
    return mine().then(function (map) {
      var next = boxGrade(map, word, knew, extra);
      return put(word, next);
    });
  }
  function due() {
    return mine().then(boxDue);
  }

  /* ---------------- Add to vocabulary ---------------- */
  function explain(word, sentence) {
    return U().ai(
      'You explain one English word to an SAT student, in English only. Reply with JSON only: {"meaning": "..."}. "meaning" is the meaning of the word as it is used in the sentence: a short plain definition, then one or two close synonyms, separated by semicolons.',
      'Word: ' + word + '\nSentence: ' + (sentence || '(none)'), 200
    ).then(function (text) {
      var m = /\{[\s\S]*\}/.exec(text || '');
      var j = m ? JSON.parse(m[0]) : {};
      return String(j.meaning || '').slice(0, 300);
    });
  }
  /* returns { row, explained } */
  function add(word, sentence, source) {
    var w = norm(word);
    if (!w || w.length < 2 || w.split(' ').length > 4) return Promise.reject(new Error('Select one word or a short phrase.'));
    var context = String(sentence || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    return find(w).then(function (hit) {
      var got = hit ? Promise.resolve(meaning(hit)) : explain(w, context).catch(function () { return ''; });
      return got.then(function (text) {
        return mine().then(function (map) {
          var old = map[w] || {};
          return put(w, { definition: text || old.definition || '', example: context || (hit ? hit[2] : ''), source: source || '', saved: true, box: old.box || 0, due_at: old.due_at || new Date().toISOString() })
            .then(function (row) { return { row: row, explained: !!row.definition }; });
        });
      });
    });
  }

  /* the card that confirms an added word and lets the meaning be corrected */
  var card = null;
  var ENT = /&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]{1,9});/i, entBox = null;
  function plain(t) { if (typeof t !== 'string' || t.indexOf('&') < 0 || !ENT.test(t)) return t; entBox = entBox || document.createElement('textarea'); entBox.innerHTML = t.replace(/</g, '&lt;'); return entBox.value; }
  function el(tag, text, css) { var e = document.createElement(tag); if (text) e.textContent = plain(text); if (css) e.style.cssText = css; return e; }
  function showCard(word, sentence, source) {
    if (card) card.remove();
    var box = card = el('div', '', 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:9600;width:min(360px,calc(100vw - 24px));background:#003049;color:#fff;border-radius:18px;padding:16px;box-shadow:0 24px 60px -20px rgba(0,0,0,.55);font:14px/1.45 "Inter Tight",system-ui,sans-serif');
    box.setAttribute('role', 'status');
    var head = el('div', '', 'display:flex;justify-content:space-between;gap:12px;align-items:center');
    var left = el('div', '', 'display:flex;align-items:center;gap:8px;min-width:0');
    var name = el('b', norm(word) || word, 'font:500 24px/1.1 Newsreader,Georgia,serif');
    var spk = el('button', '🔊', 'border:0;background:rgba(255,255,255,.14);color:#fff;width:30px;height:30px;border-radius:999px;font-size:14px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:none');
    spk.type = 'button'; spk.setAttribute('aria-label', 'Pronounce word');
    spk.onclick = function (e) { e.stopPropagation(); speak(name.textContent || word); };
    left.appendChild(name); left.appendChild(spk);
    var x = el('button', '×', 'border:0;background:none;color:inherit;font-size:22px;line-height:1;cursor:pointer;padding:0 4px');
    x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = function () { box.remove(); };
    head.appendChild(left); head.appendChild(x); box.appendChild(head);
    var note = el('div', 'Adding to your vocabulary…', 'margin-top:6px;opacity:.8'); box.appendChild(note);
    document.body.appendChild(box);
    var timer = 0;
    add(word, sentence, source).then(function (res) {
      if (card !== box) return;
      name.textContent = res.row.word;
      note.textContent = res.explained ? 'Added to My words. You can edit the meaning:' : 'Added to My words. No meaning found, type one here:';
      var row = el('form', '', 'display:flex;gap:8px;margin-top:8px');
      var input = el('input', '', 'flex:1;min-width:0;border:0;border-radius:10px;padding:9px 11px;font:inherit;color:#003049;background:#fff');
      input.value = res.row.definition; input.setAttribute('aria-label', 'Meaning'); input.placeholder = 'Meaning in English';
      var save = el('button', 'Save', 'border:0;border-radius:10px;padding:0 14px;font:600 13px "Inter Tight",system-ui,sans-serif;background:#F6DDB0;color:#003049;cursor:pointer');
      save.type = 'submit';
      row.appendChild(input); row.appendChild(save);
      row.onsubmit = function (e) { e.preventDefault(); put(res.row.word, { definition: input.value.trim() }).then(function () { clearTimeout(timer); box.remove(); U().toast('Meaning saved.'); }); };
      box.appendChild(row);
      var calm = function () { clearTimeout(timer); };
      input.addEventListener('focus', calm); input.addEventListener('input', calm);
      if (res.explained) timer = setTimeout(function () { if (card === box && document.activeElement !== input) box.remove(); }, 9000);
    }).catch(function (e) { note.textContent = (e && e.message) || 'Could not add this word.'; setTimeout(function () { box.remove(); }, 4000); });
  }
  /* the sentence around a selection, for the meaning */
  function sentenceAround(range) {
    var node = range && range.commonAncestorContainer;
    var block = node && (node.nodeType === 1 ? node : node.parentElement);
    var para = block && block.closest('p,li'); /* a paragraph is the whole context: never join two */
    if (para) block = para;
    else while (block && block.parentElement && (block.textContent || '').length < 60) block = block.parentElement;
    var text = (block && block.textContent) || '', sel = String(range || '').trim();
    var parts = text.split(/(?<=[.!?])\s+/);
    for (var i = 0; i < parts.length; i++) if (parts[i].indexOf(sel) > -1) return parts[i];
    return text.slice(0, 300);
  }

  /* ---------------- Pronunciation (F41 & F38) ---------------- */
  var pronCache = {}, activeAudio = null;
  function speakFallback(w) {
    if (typeof speechSynthesis === 'undefined') return;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(w);
      u.lang = 'en-US';
      speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }
  function speak(word) {
    var w = norm(word);
    if (!w) return Promise.resolve();
    var single = w.split(' ')[0];
    if (!pronCache[single]) {
      pronCache[single] = fetch('/api/books?op=pron&word=' + encodeURIComponent(single))
        .then(function (r) { return r.ok ? r.json() : { audio: '' }; })
        .then(function (j) { return (j && j.audio) || ''; })
        .catch(function () { return ''; });
    }
    return pronCache[single].then(function (url) {
      if (url && w.indexOf(' ') === -1) {
        try {
          if (activeAudio) { activeAudio.pause(); activeAudio = null; }
          var a = new Audio(url);
          activeAudio = a;
          var p = a.play();
          if (p && typeof p.catch === 'function') p.catch(function () { speakFallback(w); });
          return;
        } catch (e) { /* fall through */ }
      }
      speakFallback(w);
    });
  }

  window.UfqVocab = {
    SIZE: SIZE, GAPS: GAPS, words: words, units: units, find: find, meaning: meaning, mine: mine, put: put, drop: drop, grade: grade, due: due,
    boxGrade: boxGrade, boxDue: boxDue,
    add: add, showCard: showCard, sentenceAround: sentenceAround, speak: speak,
    synced: function () { return remote; }
  };
})();
