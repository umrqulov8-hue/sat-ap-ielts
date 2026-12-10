/* Learning Hub: English, Math, Vocabulary and Article, drawn into #lh. The address after # says where
   you are, so the browser's Back button works. Text from people is only ever set as text. */
(function () {
  'use strict';

  var U, V, root, stage = null, current = null, yt = null, first = true;
  var data = { videos: null, subs: {} };
  var EASE = 'cubic-bezier(.16,1,.3,1)';

  var SECTIONS = {
    english: { name: 'English', glyph: 'Aa', kicker: 'SAT Reading & Writing', line: 'Video lessons for all four domains', tail: 'lessons.' },
    math: { name: 'Math', glyph: 'x²', kicker: 'SAT Math', line: 'Four domains, Desmos and Prediction', tail: 'lessons.' },
    vocab: { name: 'Vocabulary', glyph: '“”', kicker: 'Words that score', line: 'Units, review and your own words', tail: 'units.' },
    articles: { name: 'Article', glyph: '¶', kicker: 'Read like the test', line: 'Read, mark a word, keep it', tail: 'reading.' }
  };
  var ORDER = ['english', 'math', 'vocab', 'articles'];
  var MATH = [
    { slug: 'algebra', name: 'Algebra', desc: 'Linear equations, inequalities, systems, and linear functions.' },
    { slug: 'advanced-math', name: 'Advanced Math', desc: 'Quadratics, polynomials, exponentials, radicals, and nonlinear functions.' },
    { slug: 'problem-solving', name: 'Problem-Solving & Data', desc: 'Ratios, percentages, probability, statistics, and data interpretation.' },
    { slug: 'geometry', name: 'Geometry & Trig', desc: 'Lines, triangles, circles, volume, and right-triangle trigonometry.' },
    { slug: 'desmos', name: 'Desmos', desc: 'Graphing tricks, regressions, sliders, and fast Desmos shortcuts.' },
    { slug: 'prediction', name: 'Prediction', desc: 'Most frequently tested SAT patterns and high-yield exam predictions.' }
  ];

  /* ---------------- helpers ---------------- */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function btn(cls, label, fn) { var b = el('button', cls, label); b.type = 'button'; if (fn) b.onclick = fn; return b; }
  function link(cls, label, href) { var a = el('a', cls, label); a.href = href; return a; }
  function go(hash) { if (location.hash === '#' + hash) render(); else location.hash = hash; }
  function calm() {
    var sv = null; try { sv = JSON.parse(localStorage.getItem('ufq_settings') || 'null'); } catch (e) { /* ignore */ }
    return !!(sv && sv.motion) || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function slugOf(name) { return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function domains() { return U.CATALOG.english.domains; }
  function domainBySlug(slug) { return domains().filter(function (d) { return d.slugs[0] === slug; })[0]; }
  function trackOf(v) {
    var raw = v.track || data.subs[v.subject_id] || 'algebra';
    if (raw === 'data-analysis') return 'problem-solving';
    if (raw === 'desmos-guide') return 'desmos';
    return raw;
  }
  function sameSkill(v, skill) {
    var a = slugOf(v.topic_tag || ''), b = slugOf(skill);
    return !!a && (a.indexOf(b) === 0 || b.indexOf(a) === 0);
  }
  function videosFor(track, skill) {
    return (data.videos || []).filter(function (v) { return trackOf(v) === track && (!skill || sameSkill(v, skill)); });
  }
  function count(n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); }

  /* ---------------- progress: what has been watched and read, and where you were ---------------- */
  var done = {}, doneLoaded = null;
  function pkey() { return 'ufq_learn_' + ((U.user() || {}).id || ''); }
  function readState() { try { return JSON.parse(localStorage.getItem(pkey()) || '{}') || {}; } catch (e) { return {}; } }
  function writeState(patch) { var s = Object.assign(readState(), patch); try { localStorage.setItem(pkey(), JSON.stringify(s)); } catch (e) { /* ignore */ } }
  function loadDone() {
    if (!doneLoaded) {
      (readState().done || []).forEach(function (k) { done[k] = true; });
      doneLoaded = U.rest('/rest/v1/learning_progress?select=kind,ref&limit=5000', { keepCache: true }).then(function (rows) {
        (rows || []).forEach(function (r) { done[r.kind + ':' + r.ref] = true; });
        writeState({ done: Object.keys(done) });
      }).catch(function () { /* the table is not there yet: this browser still remembers */ });
    }
    return doneLoaded;
  }
  function markDone(kind, ref) {
    if (done[kind + ':' + ref]) return;
    done[kind + ':' + ref] = true;
    writeState({ done: Object.keys(done) });
    U.rest('/rest/v1/learning_progress?on_conflict=user_id,kind,ref', { method: 'POST', keepCache: true, headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ user_id: (U.user() || {}).id, kind: kind, ref: String(ref) }) }).catch(function () { /* kept in this browser */ });
  }

  /* ---------------- frame ---------------- */
  /* a button that opens another view: the view grows out of it, and shrinks back into it */
  function nav(cls, label, hash) {
    var b = btn(cls, label, function () { go(hash); });
    b.setAttribute('data-go', hash);
    return b;
  }
  function head(eyebrow, title, em) {
    var box = el('header', 'lh-head fly');
    var h = el('h1', 'srf', title + ' '); add(h, el('em', '', em));
    add(box, el('span', 'cap lh-eye', eyebrow), h);
    return box;
  }
  /* every view below the hub is a panel in its section's colour, in the same place on the page */
  function panel(sec, o) {
    var p = el('section', 'lh-panel lh-' + sec);
    var bar = el('div', 'lh-bar');
    add(bar, o.onBack ? btn('lh-pill', o.backLabel, o.onBack) : nav('lh-pill', o.backLabel, o.back), el('span', 'lh-sp'));
    (o.links || []).forEach(function (k) { add(bar, nav('lh-pill', SECTIONS[k].name + ' →', k)); });
    var title = el('div', 'sr');
    var h2 = el('h2', 'srf', o.title + ' '); add(h2, el('em', '', o.em || ''));
    add(title, el('span', 'cap', o.kicker), h2);
    add(p, el('span', 'lh-glyph srf', SECTIONS[sec].glyph), bar, title);
    return p;
  }

  /* ---------------- hub ---------------- */
  function hub() {
    var wrap = el('div', 'lh-wrap');
    add(wrap, head('Learning Hub · 4 sections', 'Learning', 'Hub.'));
    var notes = el('div', 'lh-notes'); add(wrap, notes);
    var grid = el('div', 'lh-cards');
    ORDER.forEach(function (k, i) {
      var s = SECTIONS[k];
      var c = nav('lh-card fly lh-' + k + (first ? ' ti' : ''), null, k);
      c.style.animationDelay = (i * 0.06) + 's';
      var t = el('span', 'lh-t srf', s.name + ' '); add(t, el('em', '', s.tail));
      add(c, el('span', 'lh-glyph srf', s.glyph), el('span', 'cap', s.kicker), t, el('small', '', s.line));
      add(grid, c);
    });
    add(wrap, grid);

    /* where you stopped */
    var last = readState().last;
    if (last && last.hash) {
      var back = nav('lh-note fly', null, last.hash);
      add(back, el('span', 'cap', 'Continue where you left off'), el('b', 'srf', last.label));
      add(notes, back);
    }
    /* the weakest scored domain */
    Promise.all([U.subjects(), U.rest('/rest/v1/user_scores?select=subject_id,score')]).then(function (res) {
      if (current !== '' || !notes.isConnected) return;
      var slug = {}; res[0].forEach(function (x) { slug[x.id] = x.slug; });
      var rows = (res[1] || []).filter(function (r) { return slug[r.subject_id] && r.score !== null; }).sort(function (a, b) { return a.score - b.score; });
      if (!rows.length) return;
      var weak = slug[rows[0].subject_id] === 'data-analysis' ? 'problem-solving' : slug[rows[0].subject_id];
      var d = domainBySlug(weak), m = MATH.filter(function (x) { return x.slug === weak; })[0];
      if (!d && !m) return;
      var rec = nav('lh-note warm fly', null, d ? 'english/' + weak : 'math/' + weak);
      add(rec, el('span', 'cap', 'Recommended · your weakest domain'), el('b', 'srf', (d || m).name + ': open the lesson →'));
      add(notes, rec);
    }).catch(function () { /* no scores yet */ });
    V.due().then(function (list) {
      if (current !== '' || !notes.isConnected || !list.length) return;
      var r = nav('lh-note fly', null, 'vocab/review');
      add(r, el('span', 'cap', 'Review today'), el('b', 'srf', count(list.length, 'word') + ' waiting →'));
      add(notes, r);
    }).catch(function () { /* nothing saved yet */ });
    return wrap;
  }

  /* ---------------- English and Math ---------------- */
  function watchedLine(list) {
    if (!data.videos) return 'Loading…';
    if (!list.length) return 'Videos coming soon';
    var seen = list.filter(function (v) { return done['video:' + v.id]; }).length;
    return count(list.length, 'video') + (seen ? ' · ' + seen + ' watched' : '');
  }
  function english(p) {
    var grid = el('div', 'lh-grid');
    domains().forEach(function (d) {
      var slug = d.slugs[0];
      var box = el('div', 'lh-box sr fly');
      add(box, nav('lh-boxh srf', d.name, 'english/' + slug));
      d.skills.forEach(function (skill) {
        var row = nav('lh-row', null, 'english/' + slug + '/' + slugOf(skill));
        add(row, el('span', '', skill), el('small', '', watchedLine(videosFor(slug, skill))));
        add(box, row);
      });
      add(grid, box);
    });
    add(p, grid);
  }
  function math(p) {
    var grid = el('div', 'lh-grid');
    MATH.forEach(function (t) {
      var b = nav('lh-box lh-tap sr fly', null, 'math/' + t.slug);
      add(b, el('span', 'lh-name srf', t.name), el('span', 'lh-desc', t.desc), el('small', 'lh-meta', watchedLine(videosFor(t.slug))));
      add(grid, b);
    });
    add(p, grid);
  }

  function practiceUrl(sec, slug, skill, tag, n) {
    var url = '/practice/session?d=' + encodeURIComponent(slug) + '&n=' + n;
    if (sec === 'english' && skill) url += '&sk=' + encodeURIComponent(skill);
    else if (tag) url += '&q=' + encodeURIComponent(tag);
    return url;
  }
  function lessonInfo(sec, slug, skillSlug) {
    if (sec === 'math') {
      var m = MATH.filter(function (x) { return x.slug === slug; })[0];
      return m && { name: m.name, skill: '' };
    }
    var d = domainBySlug(slug);
    if (!d) return null;
    var skill = d.skills.filter(function (s) { return slugOf(s) === skillSlug; })[0] || '';
    return { name: skill || d.name, skill: skill };
  }
  /* the videos of one topic */
  function topic(sec, slug, skillSlug) {
    var info = lessonInfo(sec, slug, skillSlug);
    if (!info) return null;
    writeState({ last: { hash: current, label: SECTIONS[sec].name + ' · ' + info.name } });
    var wrap = panel(sec, { back: sec, backLabel: '← ' + SECTIONS[sec].name, kicker: 'Learning Hub · ' + SECTIONS[sec].name, title: info.name, em: 'lessons.' });
    var list = videosFor(slug, info.skill);
    if (!data.videos) add(wrap, el('p', 'lh-quiet', 'Loading videos…'));
    else if (!list.length) {
      var empty = el('div', 'lh-empty sr fly');
      add(empty, el('h2', 'srf', 'Videos coming soon.'), el('p', '', 'No video lessons have been uploaded for ' + info.name + ' yet. You can practice it right now.'),
        link('btn', 'Practice ' + info.name + ' →', practiceUrl(sec, slug, info.skill, '', 10)));
      add(wrap, empty);
    } else {
      var groups = [], byTag = {};
      list.forEach(function (v) {
        var key = v.topic_tag || info.name;
        if (!byTag[key]) { byTag[key] = { name: key, items: [] }; groups.push(byTag[key]); }
        byTag[key].items.push(v);
      });
      var grid = el('div', 'lh-course');
      groups.forEach(function (g, gi) {
        var part = el('section', 'lh-unit');
        if (groups.length > 1) {
          var head = el('div', 'lh-unith');
          add(head, el('i', 'srf', String(gi + 1)), el('h2', 'srf', g.name), el('small', '', count(g.items.length, 'video') + ' · watch in order'));
          add(part, head);
        }
        var row = el('div', 'lh-vids');
        g.items.forEach(function (v, vi) {
          var card = nav('vcard sr fly', null, 'video/' + v.id);
          var shot = el('div', 'lh-shot');
          var thumb = v.thumbnail_url || U.ytThumb(v.video_url) || '';
          if (thumb) { var img = el('img'); img.src = thumb; img.alt = ''; img.loading = 'lazy'; add(shot, img); } else add(shot, el('span', 'srf', 'Ufq.'));
          add(shot, el('i', '', done['video:' + v.id] ? '✓' : '▶'), el('span', 'lh-partno', 'Part ' + (vi + 1)));
          var body = el('div', 'lh-vbody');
          add(body, el('span', 'cap', 'Part ' + (vi + 1) + ' of ' + g.items.length), el('span', 'srf lh-vtitle', v.title), v.description ? el('span', 'lh-desc', v.description) : null);
          add(card, shot, body); add(row, card);
        });
        add(part, row); add(grid, part);
      });
      add(wrap, grid, link('lh-pill lh-self', 'Practice ' + info.name + ' →', practiceUrl(sec, slug, info.skill, '', 10)));
    }
    return wrap;
  }

  function loadYT(cb) {
    if (window.YT && window.YT.Player) return cb();
    var prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () { if (prev) prev(); cb(); };
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
    }
  }
  function player(id) {
    var v = (data.videos || []).filter(function (x) { return String(x.id) === id; })[0];
    if (!v) { var p = panel('math', { back: '', backLabel: '← All sections', kicker: 'Video lesson', title: data.videos ? 'Not found.' : 'Loading…' }); add(p, el('p', 'lh-quiet', data.videos ? 'This video is no longer here.' : 'Loading video…')); return p; }
    var track = trackOf(v), sec = domainBySlug(track) ? 'english' : 'math';
    var wrap = panel(sec, { onBack: function () { history.back(); }, backLabel: '← Back', kicker: 'Video lesson', title: v.title });
    var frame = el('div', 'lh-frame'), slot = el('div');
    add(frame, slot); add(wrap, frame);
    var after = el('div', 'pbox lh-after'); after.hidden = true;
    var name = v.topic_tag || (lessonInfo(sec, track, '') || {}).name || SECTIONS[sec].name;
    var h3 = el('h3', 'srf', 'Practice ' + name + ' now.');
    var skill = sec === 'english' ? v.topic_tag || '' : '';
    var tag = sec === 'math' ? v.topic_tag || '' : '';
    var acts = el('div', 'lh-acts');
    add(acts, link('btn', 'Practice 10 questions →', practiceUrl(sec, track, skill, tag, 10)), link('ghost lh-light', 'Practice 20 questions', practiceUrl(sec, track, skill, tag, 20)));
    add(after, el('span', 'cap', 'Lesson complete · Next step'), h3, acts);
    var finish = btn('lh-pill lh-self', 'Finish lesson & practice →', ended);
    function ended() { markDone('video', v.id); finish.hidden = true; after.hidden = false; after.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    if (v.description) add(wrap, el('p', 'lh-quiet', v.description));
    add(wrap, finish, after);
    var ytid = U.ytId(v.video_url);
    if (ytid) {
      loadYT(function () {
        if (!slot.isConnected) return;
        yt = new window.YT.Player(slot, { width: '100%', height: '100%', videoId: ytid, playerVars: { rel: 0, modestbranding: 1, playsinline: 1, origin: location.origin }, events: { onStateChange: function (ev) { if (ev && ev.data === 0) ended(); } } });
      });
    } else if (/^https:/.test(v.video_url)) {
      var video = el('video'); video.src = v.video_url; video.controls = true; video.playsInline = true; video.onended = ended;
      frame.replaceChild(video, slot);
    }
    return wrap;
  }

  /* ---------------- Vocabulary ---------------- */
  /* "definition; synonym; synonym" as numbered meanings */
  function senses(text) {
    var list = el('span', 'lh-senses');
    String(text || '').split(';').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 3).forEach(function (x, i) {
      var item = el('span'); add(item, el('i', '', String(i + 1)), el('span', '', x)); add(list, item);
    });
    if (!list.children.length) add(list, el('span', 'none', 'No meaning yet'));
    return list;
  }
  function ring(p) { var r = el('span', 'lh-ring'); r.style.setProperty('--p', Math.round(p * 100)); add(r, el('b', '', Math.round(p * 100) + '%')); return r; }
  function vocab(p) {
    var hero = el('div', 'vh-hero sr fly');
    var total = el('b', 'srf', '…'), caption = el('span', '', 'words learned'), meter = ring(0);
    var words = el('div'); add(words, el('span', 'cap', 'Your progress'), total, caption);
    add(hero, words, meter);
    var tools = el('div', 'vh-actions');
    function action(hash, name, line, icon) {
      var b = nav('vh-action sr fly', null, hash);
      var small = el('small', '', line);
      add(b, el('i', 'srf', icon), el('b', 'srf', name), small);
      add(tools, b);
      return small;
    }
    var reviewN = action('vocab/review', 'Review today', 'Words you are about to forget', '↻');
    var myN = action('vocab/my', 'My words', 'Saved from passages and articles', '✎');
    action('vocab/test', 'Tests', 'Meaning Match and Match game, 20 to 50 words', '✓');
    var units = el('div', 'lh-units');
    add(p, hero, tools, el('span', 'cap sr', 'Units · 20 words each'), units);
    add(units, el('p', 'lh-quiet', 'Loading words…'));
    p.ready = Promise.all([V.units(), V.mine(), V.due()]).then(function (res) {
      var map = res[1];
      var saved = Object.keys(map).filter(function (w) { return map[w].saved; }).length;
      if (saved) myN.textContent = count(saved, 'word');
      if (res[2].length) reviewN.textContent = count(res[2].length, 'word') + ' waiting';
      var all = 0, learned = 0;
      units.textContent = '';
      res[0].forEach(function (u) {
        var known = u.words.filter(function (w) { return map[w[0]] && map[w[0]].box > 0; }).length;
        all += u.words.length; learned += known;
        var b = nav('lh-unit sr fly' + (known === u.words.length ? ' full' : ''), null, 'vocab/' + u.n);
        var bar = el('span', 'lh-meter'), fill = el('i'); fill.style.width = Math.round(known / u.words.length * 100) + '%'; add(bar, fill);
        add(b, el('b', 'srf', String(u.n)), el('small', '', known ? known + ' of ' + u.words.length + ' learned' : u.words.slice(0, 2).map(function (w) { return w[0]; }).join(', ') + '…'), bar);
        add(units, b);
      });
      total.textContent = String(learned);
      caption.textContent = 'of ' + all + ' words learned';
      meter.style.setProperty('--p', Math.round(learned / all * 100));
      meter.firstChild.textContent = Math.round(learned / all * 100) + '%';
      reveal(units);
    }).catch(function (e) { units.textContent = ''; add(units, el('p', 'lh-quiet', (e && e.message) || 'Could not load the words.')); });
  }
  function flipCard(w) {
    var b = btn('lh-flip', null);
    var inner = el('span', 'lh-inner'), front = el('span', 'lh-face'), back = el('span', 'lh-face back');
    add(front, el('span', 'srf lh-word', w.word), el('small', '', 'Say the meaning to yourself, then tap'));
    add(back, el('span', 'srf lh-word small', w.word), senses(w.meaning), w.example ? el('small', '', '“' + w.example + '”') : null);
    add(inner, front, back); add(b, inner);
    b.setAttribute('aria-pressed', 'false');
    b.onclick = function () { b.setAttribute('aria-pressed', b.classList.toggle('f') ? 'true' : 'false'); };
    return b;
  }
  /* one card at a time with "Know it / Again"; the card leaves to the side you answered */
  function study(box, list, finish) {
    var i = 0, queue = list.slice(), knownCount = 0;
    function show() {
      box.textContent = '';
      if (i >= queue.length) {
        var end = el('div', 'lh-empty');
        add(end, el('h2', 'srf', 'Done for now.'), el('p', '', count(list.length, 'word') + ' studied, ' + knownCount + ' marked as known.'), btn('btn navy', 'Back to the list', finish));
        add(box, end); return;
      }
      var w = queue[i], busy = false;
      var top = el('div', 'lh-deckbar'), bar = el('span', 'lh-meter'), fill = el('i');
      fill.style.width = Math.round(i / queue.length * 100) + '%'; add(bar, fill);
      add(top, el('span', 'cap', (i + 1) + ' of ' + queue.length), bar, btn('lh-mini', 'Close', finish));
      var deck = el('div', 'lh-deck'), card = flipCard(w); add(deck, card);
      var acts = el('div', 'lh-acts');
      var answer = function (knew) {
        if (busy) return; busy = true;
        V.grade(w.word, knew, { definition: w.meaning, example: w.example });
        if (knew) knownCount++;
        if (!knew && !w.again) queue.push(Object.assign({}, w, { again: true }));
        var next = function () { i++; show(); };
        if (calm() || !card.animate) return next();
        card.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(' + (knew ? 60 : -60) + '%) rotate(' + (knew ? 8 : -8) + 'deg)', opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
        setTimeout(next, 300);
      };
      add(acts, btn('lh-answer again', '↺ Again', function () { answer(false); }), btn('lh-answer know', '✓ Know it', function () { answer(true); }));
      add(box, top, deck, acts);
      if (!calm() && deck.animate) deck.animate([{ opacity: 0, transform: 'translateY(26px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
      card.focus({ preventScroll: true });
    }
    show();
  }
  function wordList(box, list, onRemove) {
    var grid = el('div', 'lh-words');
    list.forEach(function (w) {
      var item = el('div', 'lh-wordrow sr fly');
      add(item, el('b', 'srf', w.word), senses(w.meaning), w.example ? el('small', '', '“' + w.example + '”') : null);
      if (onRemove) {
        var tools = el('div', 'lh-acts');
        add(tools, btn('lh-mini', 'Edit meaning', function () {
          var t = window.prompt('Meaning of “' + w.word + '” (in English)', w.meaning || '');
          if (t !== null) V.put(w.word, { definition: t.trim() }).then(function () { render(); });
        }), btn('lh-mini', 'Remove', function () { if (window.confirm('Remove “' + w.word + '” from My words?')) V.drop(w.word).then(function () { render(); }); }));
        add(item, tools);
      }
      add(grid, item);
    });
    add(box, grid);
  }
  function vocabPage(which, preset) {
    var isUnit = /^\d+$/.test(which);
    if (which === 'play') {
      var game = el('section', 'lh-panel lh-vocab vg');
      var inner = el('div', 'vg-root'); add(game, inner);
      game.ready = window.UfqGame.play(inner, function () { go('vocab/test'); });
      return game;
    }
    if (which === 'test') {
      var t = panel('vocab', { back: 'vocab', backLabel: '← Vocabulary', kicker: 'Built automatically from your words', title: 'Test', em: 'yourself.' });
      var form = el('div', 'vt'); add(t, form);
      t.ready = window.UfqGame.setup(form, Number(preset) || 0, function () { go('vocab/play'); });
      return t;
    }
    var title = isUnit ? 'Unit ' + which : which === 'my' ? 'My' : 'Review';
    var wrap = panel('vocab', { back: 'vocab', backLabel: '← All units', kicker: 'Learning Hub · Vocabulary', title: title, em: which === 'review' ? 'today.' : 'words.' });
    var body = el('div', 'lh-study'); add(wrap, body);
    add(body, el('p', 'lh-quiet', 'Loading words…'));
    wrap.ready = Promise.all([V.words(), V.units(), V.mine(), V.due()]).then(function (res) {
      var by = {}; res[0].forEach(function (x) { by[x[0]] = x; });
      var map = res[2], list = [];
      var item = function (word, row) {
        var x = by[word];
        return { word: word, meaning: x ? V.meaning(x) : (row && row.definition) || '', example: (row && row.saved && row.example) || (x ? x[2] : (row && row.example) || '') };
      };
      if (isUnit) {
        var u = res[1][Number(which) - 1];
        list = u ? u.words.map(function (x) { return item(x[0], map[x[0]]); }) : [];
        writeState({ last: { hash: 'vocab/' + which, label: 'Vocabulary · Unit ' + which } });
      } else if (which === 'my') {
        list = Object.keys(map).map(function (k) { return map[k]; }).filter(function (r) { return r.saved; })
          .sort(function (a, b) { return String(b.updated_at).localeCompare(String(a.updated_at)); })
          .map(function (r) { var it = item(r.word, r); it.meaning = r.definition || it.meaning; return it; });
      } else list = res[3].map(function (r) { return item(r.word, r); });
      body.textContent = '';
      if (!list.length) {
        var empty = el('div', 'lh-empty');
        add(empty, el('h2', 'srf', which === 'my' ? 'No saved words yet.' : 'Nothing to review.'),
          el('p', '', which === 'my' ? 'Select a word in a Practice passage or an article and press “Add to vocabulary”.' : 'Open a unit or take a test. Words come back here when it is time.'));
        add(body, empty); return;
      }
      var cards = el('div', 'lh-study'), listBox = el('div'), row = el('div', 'lh-acts');
      var start = btn('btn navy', 'Study ' + count(list.length, 'card') + ' →', function () {
        row.hidden = true; listBox.hidden = true; study(cards, list, function () { render(); });
      });
      add(row, start);
      if (isUnit) add(row, nav('btn', 'Test this unit →', 'vocab/test/' + which));
      add(body, row, cards, listBox);
      wordList(listBox, list, which === 'my');
      reveal(body);
    }).catch(function (e) { body.textContent = ''; add(body, el('p', 'lh-quiet', (e && e.message) || 'Could not load the words.')); });
    return wrap;
  }

  /* ---------------- Articles ---------------- */
  /* Article text is plain text with a little markup, drawn as elements (never as HTML):
       ## Heading     ### Smaller heading     - bullet     1. numbered     > highlighted note
       ![caption](/learn/picture.svg)     **bold**
     A picture must come from /learn/ on this site or from an https address. */
  function plain(body) {
    return String(body || '').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/^(#{2,3}\s+|>\s+|[-*]\s+|\d+\.\s+)/gm, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  }
  function teaser(body) {
    var lines = String(body || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(function (x) { return x && !/^(!\[|#|>|[-*]\s)/.test(x); });
    var t = plain(lines[0] || body); return t.length > 150 ? t.slice(0, 147).replace(/\s+\S*$/, '') + '…' : t;
  }
  function minutes(text) { return Math.max(1, Math.round(plain(text).split(/\s+/).length / 200)) + ' min read'; }
  function coverOf(body) {
    var m = /!\[[^\]]*\]\(((?:\/learn\/[\w\-.\/]+|https:\/\/[^\s)]+))\)/.exec(String(body || ''));
    return m ? m[1] : '';
  }
  function inline(parent, text) {
    String(text).split(/(\*\*[^*]+\*\*)/).forEach(function (part) {
      if (!part) return;
      if (part.slice(0, 2) === '**' && part.slice(-2) === '**') add(parent, el('strong', '', part.slice(2, -2)));
      else parent.appendChild(document.createTextNode(part));
    });
    return parent;
  }
  function richText(host, body) {
    var list = null, kind = '';
    function close() { list = null; kind = ''; }
    String(body || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim(), m;
      if (!line) { close(); return; }
      if ((m = /^(#{2,3})\s+(.+)$/.exec(line))) { close(); add(host, inline(el(m[1].length === 2 ? 'h2' : 'h3', 'sr srf lh-h'), m[2])); return; }
      if ((m = /^!\[([^\]]*)\]\(((?:\/learn\/[\w\-.\/]+|https:\/\/[^\s)]+))\)$/.exec(line))) {
        close();
        var fig = el('figure', 'sr lh-figure'), img = el('img');
        img.src = m[2]; img.alt = m[1]; img.loading = 'lazy'; img.decoding = 'async';
        add(fig, img, m[1] ? el('figcaption', '', m[1]) : null); add(host, fig); return;
      }
      if ((m = /^>\s+(.+)$/.exec(line))) { close(); add(host, inline(el('p', 'sr lh-call'), m[1])); return; }
      if ((m = /^(?:([-*])|(\d+)\.)\s+(.+)$/.exec(line))) {
        var want = m[1] ? 'ul' : 'ol';
        if (!list || kind !== want) { list = el(want, 'sr lh-list'); kind = want; add(host, list); }
        add(list, inline(el('li'), m[3])); return;
      }
      close(); add(host, inline(el('p', 'sr'), line));
    });
  }
  function articles(p) {
    var box = el('div', 'lh-grid'); add(p, box);
    add(box, el('p', 'lh-quiet', 'Loading articles…'));
    p.ready = U.rest('/rest/v1/articles?select=id,title,source_name,source_url,body,created_at&published=eq.true&order=created_at.desc&limit=200').then(function (rows) {
      box.textContent = '';
      if (!rows.length) { add(box, el('p', 'lh-quiet', 'No articles yet. New reading will appear here.')); return; }
      rows.forEach(function (a) {
        var b = nav('lh-box lh-tap lh-acard sr fly', null, 'articles/' + a.id);
        var cov = coverOf(a.body), shot = null;
        if (cov) { shot = el('span', 'lh-cover'); var im = el('img'); im.src = cov; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; add(shot, im); }
        add(b, shot, el('span', 'cap', (done['article:' + a.id] ? '✓ Read · ' : '') + (a.source_url ? 'Article · ' + (a.source_name || 'web') : minutes(a.body))), el('span', 'lh-name srf', a.title), el('span', 'lh-desc', teaser(a.body)), a.source_name ? el('small', 'lh-meta', a.source_name) : null);
        add(box, b);
      });
      reveal(box);
    }).catch(function () { box.textContent = ''; add(box, el('p', 'lh-quiet', 'Articles are not switched on yet.')); });
  }
  function article(id) {
    var wrap = el('section', 'lh-panel lh-articles lh-reading');
    var bar = el('div', 'lh-bar'); add(bar, nav('lh-pill', '← All articles', 'articles'));
    var body = el('article', 'lh-article lh-sheet'); add(wrap, bar, body);
    add(body, el('p', 'lh-quiet', 'Loading…'));
    wrap.ready = U.rest('/rest/v1/articles?select=id,title,body,source_name,source_url&id=eq.' + encodeURIComponent(id)).then(function (rows) {
      body.textContent = '';
      var a = rows && rows[0];
      if (!a) { add(body, el('p', 'lh-quiet', 'This article is no longer here.')); return; }
      writeState({ last: { hash: 'articles/' + a.id, label: 'Article · ' + a.title } });
      add(body, el('span', 'cap lh-eye', (a.source_url ? 'Article from ' + (a.source_name || 'the web') : minutes(a.body) + ' · select a word to add it to your vocabulary')), el('h1', 'srf', a.title));
      var text = el('div', 'lh-text');
      richText(text, a.body);
      add(body, text);
      if (/^https:\/\//.test(a.source_url || '')) {
        var full = link('btn lh-self', 'Read the full article on ' + (a.source_name || 'the original site') + ' →', a.source_url);
        full.target = '_blank'; full.rel = 'noopener noreferrer';
        var src = el('p', 'lh-quiet', 'Preview of an article by ' + (a.source_name || 'the original site') + '. The full text, examples and practice sets stay on their site.');
        add(body, full, src);
      } else if (a.source_name) add(body, el('p', 'lh-quiet', 'Source: ' + a.source_name));
      add(body, btn('btn navy lh-back', done['article:' + a.id] ? 'Read ✓' : 'Mark as read', function (e) { markDone('article', a.id); e.target.textContent = 'Read ✓'; }));
      selectable(text, a.title);
      reveal(text);
    }).catch(function () { body.textContent = ''; add(body, el('p', 'lh-quiet', 'Could not open this article.')); });
    return wrap;
  }
  /* select a word in the text: a button appears next to it */
  var pop = null, popRange = null;
  function hidePop() { if (pop) pop.style.display = 'none'; }
  function selectable(box, source) {
    if (!pop) {
      pop = btn('lh-addpop', '+ Add to vocabulary');
      pop.addEventListener('pointerdown', function (e) { e.preventDefault(); });
      pop.onclick = function () {
        if (!popRange) return;
        V.showCard(String(popRange).trim(), V.sentenceAround(popRange), pop.getAttribute('data-source'));
        hidePop(); window.getSelection().removeAllRanges();
      };
      document.body.appendChild(pop);
      document.addEventListener('selectionchange', function () { var s = window.getSelection(); if (!s || s.isCollapsed) hidePop(); });
      window.addEventListener('scroll', hidePop, { passive: true });
    }
    var check = function () {
      setTimeout(function () {
        var sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return;
        var r = sel.getRangeAt(0), word = String(r).trim();
        if (!box.contains(r.commonAncestorContainer) || !/[a-z]/i.test(word) || word.split(/\s+/).length > 4) return hidePop();
        popRange = r.cloneRange();
        var rect = r.getBoundingClientRect();
        pop.setAttribute('data-source', source);
        pop.style.display = 'block';
        /* below the words: phones put their own menu above */
        pop.style.top = Math.min(window.innerHeight - 52, rect.bottom + 10) + 'px';
        pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, rect.left + rect.width / 2 - pop.offsetWidth / 2)) + 'px';
      }, 10);
    };
    box.addEventListener('pointerup', check);
    box.addEventListener('touchend', check);
    document.addEventListener('selectionchange', function () { clearTimeout(box._t); box._t = setTimeout(function () { if (box.isConnected) check(); }, 400); });
  }

  /* ---------------- moving between views ---------------- */
  var FILL = { english: english, math: math, vocab: vocab, articles: articles };
  function section(key) {
    var s = SECTIONS[key];
    var p = panel(key, { back: '', backLabel: '← All sections', links: ORDER.filter(function (k) { return k !== key; }), kicker: s.kicker, title: s.name, em: s.tail });
    FILL[key](p);
    return p;
  }
  function view(hash) {
    var parts = hash.split('/'), node = null;
    if (!hash) node = hub();
    else if (SECTIONS[parts[0]] && parts.length === 1) node = section(parts[0]);
    else if (parts[0] === 'english' || parts[0] === 'math') node = topic(parts[0], parts[1], parts[2]);
    else if (parts[0] === 'vocab') node = vocabPage(parts[1], parts[2]);
    else if (parts[0] === 'articles') node = article(parts[1]);
    else if (parts[0] === 'video') node = player(parts[1]);
    return node || hub();
  }
  function depth(hash) {
    if (!hash) return 0;
    if (/^video\/|^vocab\/play$/.test(hash)) return 4;
    return Math.min(hash.split('/').length, 3);
  }
  function stopPlayer() { if (yt && yt.destroy) { try { yt.destroy(); } catch (e) { /* gone */ } } yt = null; }

  /* list items rise as they scroll into sight */
  var seer = null, landing = true;
  function reveal(box) {
    if (calm() || !window.IntersectionObserver || !box.querySelectorAll) return;
    if (!seer) seer = new IntersectionObserver(function (entries) {
      var n = 0;
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var e = en.target;
        seer.unobserve(e);
        e.style.opacity = '';
        if (e.animate) e.animate([{ opacity: 0, transform: 'translateY(28px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: Math.min(n++, 12) * 45, easing: EASE, fill: 'backwards' });
      });
    }, { rootMargin: '0px 0px -4% 0px' });
    Array.prototype.forEach.call(box.querySelectorAll('.sr'), function (e) {
      if (e.getAttribute('data-seen')) return;
      e.setAttribute('data-seen', '1');
      if (!landing && e.getBoundingClientRect().top < window.innerHeight) return;
      e.style.opacity = '0'; seer.observe(e);
    });
  }

  function find(box, hash) {
    var all = box.querySelectorAll('[data-go]');
    for (var i = 0; i < all.length; i++) if (all[i].getAttribute('data-go') === hash) return all[i];
    return null;
  }
  /* everything else leaves upwards or downwards, away from the pressed card */
  function scatter(box, origin, y, out) {
    Array.prototype.forEach.call(box.querySelectorAll('.fly'), function (e) {
      if (e === origin || (origin && (e.contains(origin) || origin.contains(e))) || !e.animate) return;
      var r = e.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      var away = { opacity: 0, transform: 'translateY(' + (r.top + r.height / 2 < y ? -70 : 70) + 'px)' }, here = { opacity: 1, transform: 'none' };
      e.animate(out ? [here, away] : [away, here], { duration: out ? 300 : 520, easing: EASE, fill: out ? 'forwards' : 'backwards' });
    });
  }
  var turn = 0, spots = {}, lifted = [], MOVE = 580, lastMove = 0;
  /* the part of a page that is on screen, held in a window of its own: window > scaler > page */
  function lift(node, source) {
    var r = (source || node).getBoundingClientRect();
    var top = Math.max(0, r.top), height = Math.max(1, Math.min(window.innerHeight, r.bottom) - top);
    var box = el('div', 'lh-lift'), inner = el('div');
    box.setAttribute('aria-hidden', 'true');
    box.style.background = getComputedStyle(source || node).backgroundColor;
    node.classList.remove('ti');
    Array.prototype.forEach.call(node.querySelectorAll('.ti'), function (e) { e.classList.remove('ti'); });
    Object.assign(node.style, { position: 'relative', top: (r.top - top) + 'px', width: r.width + 'px', visibility: '' });
    add(inner, node); add(box, inner);
    return { box: box, inner: inner, left: r.left, top: top, width: r.width, height: height };
  }
  function place(r) {
    var o = root.getBoundingClientRect();
    return { left: (r.left - o.left) + 'px', top: (r.top - o.top) + 'px', width: r.width + 'px', height: r.height + 'px' };
  }
  /* puts it on the same spot of the screen, over or under the other page */
  function pin(win, z) {
    Object.assign(win.box.style, place(win), { zIndex: z });
    add(root, win.box);
    if (lifted.indexOf(win.box) < 0) lifted.push(win.box);
  }
  /* the window travels between full size and the card, and the page inside scales evenly with its width.
     Both are set in the same frame: separate CSS animations drift apart and trim the page's edge. */
  function ease(t) { return t < .5 ? 8 * t * t * t * t : 1 - Math.pow(2 - 2 * t, 4) / 2; }
  function morph(win, card, opening) {
    var o = root.getBoundingClientRect(), start = null;
    function draw(t) {
      var p = opening ? ease(t) : 1 - ease(t);            /* 0 = the card, 1 = the whole page */
      var mix = function (small, full) { return small + (full - small) * p; };
      var width = mix(card.width, win.width);
      Object.assign(win.box.style, {
        left: (mix(card.left, win.left) - o.left) + 'px', top: (mix(card.top, win.top) - o.top) + 'px',
        width: width + 'px', height: mix(card.height, win.height) + 'px', borderRadius: mix(20, 28) + 'px',
        opacity: Math.min(1, (opening ? t : 1 - t) * MOVE / 150)
      });
      win.inner.style.transform = 'scale(' + (width / win.width) + ')';
    }
    function tick(now) {
      if (lifted.indexOf(win.box) < 0) return;
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / MOVE);
      draw(t);
      if (t < 1) requestAnimationFrame(tick);
      else if (!opening) settle();                        /* the page has reached its card: nothing may stay on top */
    }
    draw(0);
    requestAnimationFrame(tick);
  }
  function middle(w) { return { left: w.left + w.width * .3, top: w.top + w.height * .3, width: w.width * .4, height: w.height * .3 }; }
  function settle() {
    lifted.forEach(function (e) { e.remove(); });
    lifted = [];
    if (stage) stage.style.visibility = '';
  }
  function tidy(mine) {
    setTimeout(function () { if (turn === mine) settle(); }, MOVE + 30);
    setTimeout(function () { if (turn === mine) settle(); }, 1500);   /* a throttled tab can miss frames */
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) settle(); });
  window.addEventListener('pageshow', settle);
  window.addEventListener('pointerdown', function () { if (lifted.length && Date.now() - lastMove > 1500) settle(); }, true);

  function render(animate) {
    var hash = decodeURIComponent(location.hash.slice(1));
    settle();
    var from = stage, fromHash = current, mine = ++turn;
    if (fromHash !== null && fromHash !== hash) { spots[fromHash] = window.scrollY; landing = false; }
    stopPlayer(); hidePop();
    current = hash;
    var moving = animate && from && fromHash !== hash;
    var backwards = moving && depth(hash) < depth(fromHash);
    var smooth = moving && !calm() && !!root.animate;
    var origin = smooth && !backwards ? find(from, hash) : null;
    var card = origin ? origin.getBoundingClientRect() : null;
    var old = smooth ? lift(from) : null;

    var next = view(hash);
    root.textContent = '';
    add(root, next);
    stage = next;
    first = false;
    var scroll = !moving ? window.scrollY : backwards ? spots[hash] || 0 : 0;
    window.scrollTo({ top: scroll, behavior: 'instant' });
    if (!smooth) { reveal(next); return; }

    next.style.visibility = 'hidden';
    pin(old, backwards ? 3 : 1);
    var soon = new Promise(function (ok) { setTimeout(ok, 400); });
    Promise.race([next.ready || Promise.resolve(), soon]).then(function () {
      if (turn !== mine) return;
      window.scrollTo({ top: scroll, behavior: 'instant' });
      pin(old, backwards ? 3 : 1);
      reveal(next);
      if (backwards) close(next, old, fromHash); else open(next, old, origin, card);
      lastMove = Date.now();
      tidy(mine);
    });
  }

  /* going in: a copy of the next page grows out of the pressed card, then the real one takes its place */
  function open(next, old, origin, card) {
    var copy = next.cloneNode(true);
    Array.prototype.forEach.call(copy.querySelectorAll('iframe'), function (f) { f.remove(); });
    var win = lift(copy, next);
    pin(win, 2);
    var from = card || middle(win);
    scatter(old.box, origin, from.top + from.height / 2, true);
    morph(win, from, true);
  }
  /* going back: the page you are leaving shrinks, with everything on it, into the card it came from */
  function close(next, old, fromHash) {
    next.style.visibility = '';
    var target = find(next, fromHash);
    if (target) {
      var t = target.getBoundingClientRect();
      if (t.top < 0 || t.bottom > window.innerHeight) { target.scrollIntoView({ block: 'center', behavior: 'instant' }); pin(old, 3); }
      target.style.opacity = '';
    }
    var end = target ? target.getBoundingClientRect() : middle(old);
    scatter(next, target, end.top + end.height / 2, false);
    morph(old, end, false);
  }

  function boot() {
    root = document.getElementById('lh');
    /* inside <x-dc> the page is still a template: wait for the runtime to draw it */
    if (!root || root.closest('x-dc') || !window.Ufq || !window.UfqVocab || !window.UfqGame) return setTimeout(boot, 30);
    U = window.Ufq; V = window.UfqVocab;
    /* links from other pages still use ?track=algebra */
    var old = new URLSearchParams(location.search).get('track');
    if (old && !location.hash) history.replaceState(null, '', location.pathname + '#' + (domainBySlug(old) ? 'english/' : 'math/') + old);
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.addEventListener('hashchange', function () { render(true); });
    render(false);
    Promise.all([U.videos(), U.subjects(), loadDone()]).then(function (res) {
      data.videos = res[0] || [];
      (res[1] || []).forEach(function (s) { data.subs[s.id] = s.slug; });
    }).catch(function (e) { data.videos = []; U.toast((e && e.message) || 'Could not load videos.'); }).then(function () {
      /* only the views that list videos need drawing again */
      if (/^(english|math|video)(\/|$)/.test(current)) render(false);
    });
  }
  boot();
})();
