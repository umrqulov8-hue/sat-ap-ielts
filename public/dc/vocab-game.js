/* Vocabulary tests: the setup screen, Meaning Match (pick the meaning) and the Match game (pair words
   with meanings). Words come from UfqVocab; every answer moves the word in Review today. */
(function () {
  'use strict';

  var COUNTS = [20, 25, 30, 35, 40, 45, 50];
  var PAIRS = 6, MISSES = 2;
  var KEY = 'ufq_test_setup';
  var NAMES = { meaning: 'Meaning Match', pairs: 'Match game' };

  function V() { return window.UfqVocab; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function btn(cls, label, fn) { var b = el('button', cls, label); b.type = 'button'; if (fn) b.onclick = fn; return b; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function clock(ms) { var s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function calm() {
    var sv = null; try { sv = JSON.parse(localStorage.getItem('ufq_settings') || 'null'); } catch (e) { /* ignore */ }
    return !!(sv && sv.motion) || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function move(node, frames, opts) { if (!calm() && node.animate) node.animate(frames, opts); }

  function readSetup() {
    var s = null; try { s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { /* ignore */ }
    return Object.assign({ mode: 'meaning', source: 'units', units: [1], count: 20 }, s);
  }
  function writeSetup(s) { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }

  /* ---------------- words ---------------- */
  function fromList(x) { return { word: x[0], meaning: V().meaning(x), example: x[2], near: [x[0]].concat(String(x[3] || '').split('; ')) }; }
  /* two words that mean nearly the same must never be offered against each other */
  function says(text, w) { return (' ' + String(text).toLowerCase().replace(/[^a-z]+/g, ' ') + ' ').indexOf(' ' + String(w).toLowerCase() + ' ') > -1; }
  function related(a, b) {
    if (a.meaning === b.meaning) return true;
    return a.near.some(function (w) { return w && (b.near.indexOf(w) > -1 || says(b.meaning, w)); }) ||
      b.near.some(function (w) { return w && says(a.meaning, w); });
  }
  function fetchEdits() {
    if (!window.Ufq || typeof window.Ufq.rest !== 'function') return Promise.resolve([]);
    return window.Ufq.rest('/rest/v1/vocab_edits?select=*', { keepCache: true }).then(function (r) { return r || []; }, function () { return []; });
  }
  function mergeEdits(all, units, edits) {
    if (!edits || !edits.length) return { all: all, units: units };
    var by = {}, seen = {};
    edits.forEach(function (ed) {
      var k = String((ed && ed.word) || '').trim().toLowerCase();
      if (k) by[k] = ed;
    });
    function apply(x) {
      var k = String((x && x[0]) || '').trim().toLowerCase();
      seen[k] = true;
      var ed = by[k];
      if (!ed) return x;
      if (ed.hidden === true) return null;
      return [
        x[0],
        ed.definition != null ? ed.definition : x[1],
        ed.example != null ? ed.example : x[2],
        Array.isArray(ed.synonyms) ? ed.synonyms.join('; ') : x[3]
      ];
    }
    var mergedAll = all.map(apply).filter(Boolean);
    var mergedUnits = units.map(function (u) { return { n: u.n, words: u.words.map(apply).filter(Boolean) }; });
    var custom = [];
    edits.forEach(function (ed) {
      var k = String((ed && ed.word) || '').trim().toLowerCase();
      if (!k || seen[k] || ed.hidden === true) return;
      seen[k] = true;
      var row = [ed.word, ed.definition || '', ed.example || '', Array.isArray(ed.synonyms) ? ed.synonyms.join('; ') : ''];
      mergedAll.push(row);
      custom.push(row);
    });
    if (custom.length) mergedUnits.push({ n: mergedUnits.length + 1, words: custom });
    return { all: mergedAll, units: mergedUnits };
  }
  function load() {
    return Promise.all([V().words(), V().units(), V().mine(), fetchEdits()]).then(function (r) {
      var m = mergeEdits(r[0], r[1], r[3]);
      return { all: m.all, units: m.units, mine: r[2] };
    });
  }
  function pool(data, setup) {
    var by = {}; data.all.forEach(function (x) { by[x[0]] = x; });
    var own = function (r) { return by[r.word] ? fromList(by[r.word]) : r.definition ? { word: r.word, meaning: r.definition, example: r.example, near: [r.word] } : null; };
    var rows = Object.keys(data.mine).map(function (k) { return data.mine[k]; });
    if (setup.source === 'learned') return rows.filter(function (r) { return r.box > 0; }).map(own).filter(Boolean);
    if (setup.source === 'my') return rows.filter(function (r) { return r.saved; }).map(own).filter(Boolean);
    if (setup.source === 'all') return data.all.map(fromList);
    var out = [];
    setup.units.forEach(function (n) { var u = data.units[n - 1]; if (u) out = out.concat(u.words.map(fromList)); });
    return out;
  }
  function sourceName(setup) {
    if (setup.source === 'learned') return 'Words you have learned';
    if (setup.source === 'my') return 'My words';
    if (setup.source === 'all') return 'All words';
    return setup.units.length === 1 ? 'Unit ' + setup.units[0] : setup.units.length + ' units';
  }

  /* ---------------- setup screen ---------------- */
  function setupView(box, preset, start) {
    var setup = readSetup();
    if (preset) { setup.source = 'units'; setup.units = [preset]; }
    box.appendChild(el('p', 'lh-quiet', 'Loading words…'));
    return load().then(function (data) {
      box.textContent = '';
      var modes = el('div', 'vt-modes');
      var sources = el('div', 'vt-chips'), units = el('div', 'vt-units'), counts = el('div', 'vt-chips');
      var note = el('p', 'vt-note'), go = btn('btn vt-start', 'Start →', function () { writeSetup(setup); start(); });
      go.setAttribute('data-go', 'vocab/play');
      var tools = el('div', 'vt-chips');
      add(tools, btn('vt-link', 'Select all units', function () { setup.units = data.units.map(function (u) { return u.n; }); draw(); }),
        btn('vt-link', 'Clear', function () { setup.units = []; draw(); }));

      function chip(host, label, on, fn) { var b = btn('vt-chip', label, function () { fn(); draw(); }); b.setAttribute('aria-pressed', on ? 'true' : 'false'); host.appendChild(b); }
      function draw() {
        modes.textContent = '';
        [['meaning', 'Meaning Match', 'See a word, pick its meaning. Two misses allowed, with 50/50.'], ['pairs', 'Match game', 'Pair six words with six meanings against the clock.']].forEach(function (m) {
          var b = btn('vt-mode', null, function () { setup.mode = m[0]; draw(); });
          b.setAttribute('aria-pressed', setup.mode === m[0] ? 'true' : 'false');
          add(b, el('b', 'srf', m[1]), el('span', '', m[2])); modes.appendChild(b);
        });
        sources.textContent = '';
        [['units', 'Choose units'], ['learned', 'Learned words'], ['my', 'My words'], ['all', 'All words']].forEach(function (s) {
          chip(sources, s[1], setup.source === s[0], function () { setup.source = s[0]; });
        });
        var scroll = units.scrollTop;
        units.textContent = '';
        units.hidden = tools.hidden = setup.source !== 'units';
        if (setup.source === 'units') data.units.forEach(function (u) {
          chip(units, String(u.n), setup.units.indexOf(u.n) > -1, function () {
            var i = setup.units.indexOf(u.n);
            if (i > -1) setup.units.splice(i, 1); else setup.units.push(u.n);
          });
        });
        units.scrollTop = scroll;
        counts.textContent = '';
        COUNTS.forEach(function (n) { chip(counts, String(n), setup.count === n, function () { setup.count = n; }); });
        var have = pool(data, setup).length;
        var what = setup.mode === 'pairs' ? 'pairs' : 'questions';
        go.disabled = have < 4;
        note.textContent = have < 4
          ? (setup.source === 'units' ? 'Choose at least one unit.' : setup.source === 'my' ? 'Save at least 4 words first: select a word in a passage or an article.' : 'Learn at least 4 words first: open a unit and mark the ones you know.')
          : Math.min(have, setup.count) + ' ' + what + ' from ' + have + ' words · ' + sourceName(setup);
      }
      add(box, el('span', 'cap vt-cap', '1 · Game'), modes, el('span', 'cap vt-cap', '2 · Words'), sources, tools, units, el('span', 'cap vt-cap', '3 · How many'), counts, note, go);
      draw();
    }).catch(function (e) { box.textContent = ''; box.appendChild(el('p', 'lh-quiet', (e && e.message) || 'Could not load the words.')); });
  }

  /* ---------------- playing ---------------- */
  function frame(box, title, sub, back) {
    box.textContent = '';
    var top = el('div', 'vg-top');
    var left = btn('vg-back', '←', back); left.setAttribute('aria-label', 'Back to test setup');
    var names = el('div', 'vg-names'); add(names, el('b', '', title), el('small', '', sub));
    var stats = el('div', 'vg-stats');
    add(top, left, names, stats);
    var bar = el('div', 'vg-bar'), fill = el('i'); bar.appendChild(fill);
    var stage = el('div', 'vg-stage');
    add(box, top, bar, stage);
    var values = {};
    return {
      stage: stage,
      stat: function (name, value) {
        if (!values[name]) { var s = el('span', 'vg-stat'); values[name] = el('b'); add(s, el('small', '', name), values[name]); stats.appendChild(s); }
        if (values[name].textContent !== String(value)) { values[name].textContent = value; move(values[name], [{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' }); }
      },
      progress: function (p) { fill.style.width = Math.round(p * 100) + '%'; }
    };
  }
  function grade(item, knew) { V().grade(item.word, knew, { definition: item.meaning, example: item.example }); }

  function results(box, info, again, setupAgain) {
    box.textContent = '';
    var end = el('div', 'vg-card vg-end');
    var pct = Math.round(info.score / info.total * 100);
    add(end, el('span', 'vg-badge', NAMES[info.mode]), el('div', 'vg-word', info.score + ' / ' + info.total),
      el('p', 'vg-ask', pct >= 90 ? 'Excellent work.' : pct >= 70 ? 'Good. A little more review and they are yours.' : 'Keep going: the missed words are waiting in Review today.'));
    var row = el('div', 'vg-stats');
    [['Accuracy', pct + '%'], ['Best streak', info.best], ['Time', clock(info.time)]].forEach(function (s) { var c = el('span', 'vg-stat'); add(c, el('small', '', s[0]), el('b', '', s[1])); row.appendChild(c); });
    end.appendChild(row);
    var acts = el('div', 'vg-acts');
    add(acts, btn('vg-primary', 'Play again', again), btn('vg-ghost', 'New test', setupAgain));
    end.appendChild(acts);
    if (info.missed.length) {
      var list = el('div', 'vg-missed');
      list.appendChild(el('span', 'cap', 'Review these · ' + info.missed.length));
      info.missed.forEach(function (m) { var r = el('div'); add(r, el('b', '', m.word), el('span', '', m.meaning)); list.appendChild(r); });
      end.appendChild(list);
    }
    box.appendChild(end);
    move(end, [{ opacity: 0, transform: 'translateY(30px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' });
  }

  function meaningMatch(box, data, items, setup, again, back) {
    var ui = frame(box, NAMES.meaning, sourceName(setup), back);
    var all = data.all.map(fromList);
    var i = 0, score = 0, streak = 0, best = 0, missed = [], started = Date.now();

    function options(item) {
      var out = [item], guard = 0;
      while (out.length < 4 && guard++ < 500) {
        var c = all[Math.floor(Math.random() * all.length)];
        if (c.word !== item.word && !out.some(function (o) { return o.word === c.word || related(o, c); })) out.push(c);
      }
      return shuffle(out);
    }
    function question() {
      if (i >= items.length) return results(box, { mode: 'meaning', score: score, total: items.length, best: best, time: Date.now() - started, missed: missed }, again, back);
      var item = items[i], misses = 0, done = false, touched = false;
      ui.stat('Score', score); ui.stat('Streak', streak); ui.stat('Question', (i + 1) + ' / ' + items.length);
      ui.progress(i / items.length);
      ui.stage.textContent = '';
      var card = el('div', 'vg-card');
      var head = el('div', 'vg-head');
      var left = el('span', 'vg-pill', 'Up to ' + MISSES + ' misses');
      add(head, el('span', 'vg-badge', NAMES.meaning), left);
      var grid = el('div', 'vg-options');
      var half = btn('vg-half', '◐ 50 / 50');
      var say = el('p', 'vg-say', 'Two mistakes are allowed. Or use 50/50 before your first choice.');
      say.setAttribute('aria-live', 'polite');
      var next = btn('vg-primary', i + 1 < items.length ? 'Next word →' : 'See results →', function () { i++; question(); });
      next.hidden = true;

      function finish(knew) {
        done = true; half.disabled = true;
        buttons.forEach(function (b) { b.node.disabled = true; if (b.item === item) b.node.classList.add('right'); });
        grade(item, knew && misses === 0);
        if (!knew || misses) missed.push(item);
      }
      var buttons = options(item).map(function (o) {
        var node = btn('vg-opt', null);
        add(node, el('span', '', o.meaning), el('i', '', '↗'));
        var entry = { node: node, item: o };
        node.onclick = function () {
          if (done || node.disabled) return;
          touched = true; half.disabled = true;
          if (o === item) {
            score++;
            streak = misses ? 0 : streak + 1; best = Math.max(best, streak);
            finish(true);
            ui.stat('Score', score); ui.stat('Streak', streak);
            say.textContent = misses ? 'Right, on the second try.' : 'Correct.';
            move(node, [{ transform: 'scale(.96)' }, { transform: 'scale(1.03)' }, { transform: 'none' }], { duration: 420 });
            var mine = i;
            setTimeout(function () { if (card.isConnected && i === mine) { i++; question(); } }, 1000);
          } else {
            misses++; streak = 0; ui.stat('Streak', streak);
            node.disabled = true; node.classList.add('wrong');
            move(node, [{ transform: 'translateX(0)' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(9px)' }, { transform: 'translateX(0)' }], { duration: 300 });
            if (misses >= MISSES) { finish(false); say.textContent = 'The correct meaning is marked in green.'; next.hidden = false; left.textContent = 'No tries left'; }
            else { say.textContent = 'Not that one. One more try.'; left.textContent = 'Last try'; }
          }
        };
        grid.appendChild(node);
        return entry;
      });
      half.onclick = function () {
        if (touched || done) return;
        touched = true; half.disabled = true;
        shuffle(buttons.filter(function (b) { return b.item !== item; })).slice(0, 2).forEach(function (b) { b.node.disabled = true; b.node.classList.add('gone'); });
        say.textContent = 'Two wrong meanings removed.';
      };
      var foot = el('div', 'vg-foot'); add(foot, half, next);
      add(card, head, el('div', 'vg-word', item.word), el('p', 'vg-ask', 'Choose the definition that matches this word.'), grid, say, foot);
      ui.stage.appendChild(card);
      move(card, [{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)' });
      Array.prototype.forEach.call(grid.children, function (n, k) { move(n, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 90 + k * 55, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }); });
    }
    question();
  }

  /* rounds of up to six pairs, never two near-synonyms on the same board */
  function rounds(items) {
    var left = items.slice(), out = [];
    while (left.length) {
      var size = left.length > PAIRS && left.length < PAIRS + 3 ? left.length - 3 : PAIRS;
      var round = [];
      for (var i = 0; i < left.length && round.length < size; i++) {
        if (!round.some(function (r) { return related(r, left[i]); })) { round.push(left[i]); left.splice(i--, 1); }
      }
      out.push(round);
    }
    return out;
  }
  function matchGame(box, data, items, setup, again, back) {
    var ui = frame(box, NAMES.pairs, sourceName(setup), back);
    var boards = rounds(items), r = 0, matched = 0, score = 0, streak = 0, best = 0, missedWords = {}, started = Date.now();
    var timer = setInterval(function () { if (!box.isConnected || !ui.stage.isConnected) return clearInterval(timer); ui.stat('Time', clock(Date.now() - started)); }, 500);

    function stats() { ui.stat('Score', score); ui.stat('Streak', streak); ui.stat('Pairs', matched + ' / ' + items.length); ui.progress(matched / items.length); }
    function board() {
      if (r >= boards.length) {
        clearInterval(timer);
        return results(box, { mode: 'pairs', score: score, total: items.length, best: best, time: Date.now() - started, missed: items.filter(function (x) { return missedWords[x.word]; }) }, again, back);
      }
      var round = boards[r], remaining = round.length, pick = null;
      ui.stage.textContent = '';
      var card = el('div', 'vg-card');
      var head = el('div', 'vg-head');
      add(head, el('span', 'vg-badge', NAMES.pairs), el('span', 'vg-pill', 'Round ' + (r + 1) + ' of ' + boards.length));
      var cols = el('div', 'vg-cols'), words = el('div'), means = el('div');
      var say = el('p', 'vg-say', 'Tap a word, then its meaning.');
      say.setAttribute('aria-live', 'polite');

      function tile(item, side) {
        var node = btn('vg-tile ' + side, side === 'w' ? item.word : item.meaning);
        node.setAttribute('aria-pressed', 'false');
        node.onclick = function () {
          if (node.disabled) return;
          if (!pick || pick.side === side) {
            if (pick) pick.node.setAttribute('aria-pressed', 'false');
            pick = pick && pick.node === node ? null : { node: node, item: item, side: side };
            if (pick) node.setAttribute('aria-pressed', 'true');
            return;
          }
          var other = pick; pick = null; other.node.setAttribute('aria-pressed', 'false');
          if (other.item === item) {
            var first = !missedWords[item.word];
            if (first) score++;
            streak = first ? streak + 1 : 0; best = Math.max(best, streak);
            grade(item, first);
            matched++; remaining--;
            [node, other.node].forEach(function (n) { n.disabled = true; n.classList.add('done'); move(n, [{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }, { transform: 'scale(.97)' }], { duration: 380 }); });
            say.textContent = 'Matched.';
            stats();
            if (!remaining) setTimeout(function () { if (card.isConnected) { r++; board(); } }, 650);
          } else {
            streak = 0;
            /* the word that was tried is the one still to be learned */
            missedWords[side === 'w' ? item.word : other.item.word] = true;
            [node, other.node].forEach(function (n) {
              n.classList.add('wrong');
              move(n, [{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 300 });
              setTimeout(function () { n.classList.remove('wrong'); }, 500);
            });
            say.textContent = 'Not a pair.';
            stats();
          }
        };
        return node;
      }
      shuffle(round).forEach(function (x) { words.appendChild(tile(x, 'w')); });
      shuffle(round).forEach(function (x) { means.appendChild(tile(x, 'm')); });
      add(cols, words, means);
      add(card, head, cols, say);
      ui.stage.appendChild(card);
      Array.prototype.forEach.call(card.querySelectorAll('.vg-tile'), function (n, k) { move(n, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: (k % round.length) * 60, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }); });
      stats();
    }
    board();
  }

  /* back() returns to the setup screen */
  function playView(box, back) {
    box.textContent = '';
    box.appendChild(el('p', 'lh-quiet', 'Preparing your test…'));
    var setup = readSetup();
    return load().then(function (data) {
      if (!box.isConnected) return;
      var again = function () {
        var items = shuffle(pool(data, setup)).slice(0, setup.count);
        if (items.length < 4) return back();
        (setup.mode === 'pairs' ? matchGame : meaningMatch)(box, data, items, setup, again, back);
      };
      again();
    }).catch(function (e) { box.textContent = ''; box.appendChild(el('p', 'lh-quiet', (e && e.message) || 'Could not start the test.')); });
  }

  window.UfqGame = { setup: setupView, play: playView };
})();
