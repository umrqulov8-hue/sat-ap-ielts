/* Learning Hub: English, Math, Vocabulary and Article, drawn into #lh. The address after # says where
   you are, so the browser's Back button works. Text from people is only ever set as text. */
(function () {
  'use strict';

  var U, V, root, stage = null, current = null, yt = null;
  var data = { videos: null, subs: {} };
  var EASE = 'cubic-bezier(.16,1,.3,1)';
  var FULL = 'inset(0px 0px 0px 0px round 28px)';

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
  function head(eyebrow, title, em) {
    var box = el('header', 'lh-head');
    var h = el('h1', 'srf'), mask = el('span', 'mask ld'), inner = el('span', '', title + ' ');
    add(inner, el('em', '', em)); add(mask, inner); add(h, mask);
    add(box, el('span', 'cap fu lh-eye', eyebrow), h);
    return box;
  }
  function panelFor(key) {
    var s = SECTIONS[key];
    var p = el('section', 'lh-panel lh-' + key);
    var bar = el('div', 'lh-bar rise');
    add(bar, btn('lh-pill', '← All sections', function () { go(''); }), el('span', 'lh-sp'));
    ORDER.forEach(function (k) { if (k !== key) add(bar, btn('lh-pill', SECTIONS[k].name + ' →', function () { go(k); })); });
    var title = el('div', 'rise');
    var h2 = el('h2', 'srf', s.name + ' '); add(h2, el('em', '', s.tail));
    add(title, el('span', 'cap', s.kicker), h2);
    add(p, el('span', 'lh-glyph srf', s.glyph), bar, title);
    return p;
  }
  function rise(box, delay) {
    if (calm()) return;
    Array.prototype.forEach.call(box.querySelectorAll('.rise'), function (e, i) {
      if (e.animate) e.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: delay + Math.min(i, 14) * 55, easing: EASE, fill: 'backwards' });
    });
  }

  /* ---------------- hub ---------------- */
  function hub() {
    var wrap = el('div', 'lh-wrap');
    add(wrap, head('Learning Hub · 4 sections', 'Learning', 'Hub.'));
    var notes = el('div', 'lh-notes'); add(wrap, notes);
    var grid = el('div', 'lh-cards');
    ORDER.forEach(function (k, i) {
      var s = SECTIONS[k];
      var c = btn('lh-card ti lh-' + k, null, function () { go(k); });
      c.setAttribute('data-sec', k);
      c.style.animationDelay = (i * 0.06) + 's';
      var t = el('span', 'lh-t srf', s.name + ' '); add(t, el('em', '', s.tail));
      add(c, el('span', 'lh-glyph srf', s.glyph), el('span', 'cap', s.kicker), t, el('small', '', s.line));
      add(grid, c);
    });
    add(wrap, grid);

    /* where you stopped */
    var last = readState().last;
    if (last && last.hash) {
      var back = btn('lh-note', null, function () { go(last.hash); });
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
      var rec = btn('lh-note warm', null, function () { go(d ? 'english/' + weak : 'math/' + weak); });
      add(rec, el('span', 'cap', 'Recommended · your weakest domain'), el('b', 'srf', (d || m).name + ': open the lesson →'));
      add(notes, rec);
    }).catch(function () { /* no scores yet */ });
    V.due().then(function (list) {
      if (current !== '' || !notes.isConnected || !list.length) return;
      var r = btn('lh-note', null, function () { go('vocab/review'); });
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
      var box = el('div', 'lh-box rise');
      add(box, btn('lh-boxh srf', d.name, function () { go('english/' + slug); }));
      d.skills.forEach(function (skill) {
        var row = btn('lh-row', null, function () { go('english/' + slug + '/' + slugOf(skill)); });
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
      var b = btn('lh-box lh-tap rise', null, function () { go('math/' + t.slug); });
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
    var wrap = el('div', 'lh-wrap');
    add(wrap, head('Learning Hub · ' + SECTIONS[sec].name, info.name, 'lessons.'));
    add(wrap, btn('ghost lh-back', '← ' + SECTIONS[sec].name, function () { go(sec); }));
    var list = videosFor(slug, info.skill);
    if (!data.videos) add(wrap, el('p', 'lh-quiet', 'Loading videos…'));
    else if (!list.length) {
      var empty = el('div', 'lh-empty rise');
      add(empty, el('h2', 'srf', 'Videos coming soon.'), el('p', '', 'No video lessons have been uploaded for ' + info.name + ' yet. You can practice it right now.'),
        link('btn', 'Practice ' + info.name + ' →', practiceUrl(sec, slug, info.skill, '', 10)));
      add(wrap, empty);
    } else {
      var grid = el('div', 'lh-vids');
      list.forEach(function (v) {
        var card = btn('vcard rise', null, function () { go('video/' + v.id); });
        var shot = el('div', 'lh-shot');
        var thumb = v.thumbnail_url || U.ytThumb(v.video_url) || '';
        if (thumb) { var img = el('img'); img.src = thumb; img.alt = ''; img.loading = 'lazy'; add(shot, img); } else add(shot, el('span', 'srf', 'Ufq.'));
        add(shot, el('i', '', done['video:' + v.id] ? '✓' : '▶'));
        var body = el('div', 'lh-vbody');
        add(body, el('span', 'cap', v.topic_tag || info.name), el('span', 'srf lh-vtitle', v.title), v.description ? el('span', 'lh-desc', v.description) : null);
        add(card, shot, body); add(grid, card);
      });
      add(wrap, grid, link('ghost lh-back', 'Practice ' + info.name + ' →', practiceUrl(sec, slug, info.skill, '', 10)));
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
    if (!v) { var p = el('div', 'lh-wrap'); add(p, el('p', 'lh-quiet', data.videos ? 'This video is no longer here.' : 'Loading video…'), btn('ghost lh-back', '← All sections', function () { go(''); })); return p; }
    var track = trackOf(v), sec = domainBySlug(track) ? 'english' : 'math';
    var wrap = el('div', 'lh-wrap');
    add(wrap, head('Learning Hub · Video lesson', v.title, ''));
    add(wrap, btn('ghost lh-back', '← Back', function () { history.back(); }));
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
    var finish = btn('ghost lh-back', 'Finish lesson & practice →', ended);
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
  function vocab(p) {
    var tools = el('div', 'lh-tools');
    var review = btn('lh-box lh-tap rise', null, function () { go('vocab/review'); });
    var reviewN = el('small', 'lh-meta', 'Words you are about to forget');
    add(review, el('span', 'lh-name srf', 'Review today'), reviewN);
    var my = btn('lh-box lh-tap rise', null, function () { go('vocab/my'); });
    var myN = el('small', 'lh-meta', 'Saved from passages and articles');
    add(my, el('span', 'lh-name srf', 'My words'), myN);
    add(tools, review, my);
    var units = el('div', 'lh-units');
    add(p, tools, el('span', 'cap rise', 'Units'), units);
    add(units, el('p', 'lh-quiet', 'Loading words…'));
    Promise.all([V.units(), V.mine(), V.due()]).then(function (res) {
      var map = res[1];
      var saved = Object.keys(map).filter(function (w) { return map[w].saved; }).length;
      if (saved) myN.textContent = count(saved, 'word');
      if (res[2].length) reviewN.textContent = count(res[2].length, 'word') + ' waiting';
      units.textContent = '';
      res[0].forEach(function (u) {
        var known = u.words.filter(function (w) { return map[w[0]] && map[w[0]].box > 0; }).length;
        var b = btn('lh-unit' + (known === u.words.length ? ' full' : ''), null, function () { go('vocab/' + u.n); });
        var bar = el('span', 'lh-meter'), fill = el('i'); fill.style.width = Math.round(known / u.words.length * 100) + '%'; add(bar, fill);
        add(b, el('b', 'srf', 'Unit ' + u.n), el('small', '', known + ' of ' + u.words.length + ' learned'), bar);
        add(units, b);
      });
    }).catch(function (e) { units.textContent = ''; add(units, el('p', 'lh-quiet', (e && e.message) || 'Could not load the words.')); });
  }
  function flipCard(w) {
    var b = btn('lh-flip', null);
    var inner = el('span', 'lh-inner'), front = el('span', 'lh-face'), back = el('span', 'lh-face back');
    add(front, el('span', 'srf lh-word', w.word), el('small', '', 'tap to see the meaning'));
    add(back, el('b', 'lh-uz', w.translation || '—'), w.definition ? el('span', '', w.definition) : null, w.example ? el('small', '', '“' + w.example + '”') : null);
    add(inner, front, back); add(b, inner);
    b.setAttribute('aria-pressed', 'false');
    b.onclick = function () { b.setAttribute('aria-pressed', b.classList.toggle('f') ? 'true' : 'false'); };
    return b;
  }
  function fromList(x, row) {
    return { word: x[0], definition: x[1], example: x[2], translation: (row && row.translation) || x[3], box: (row && row.box) || 0 };
  }
  /* one card at a time with "Know it / Again" */
  function study(box, list, finish) {
    var i = 0, queue = list.slice();
    function show() {
      box.textContent = '';
      if (i >= queue.length) {
        var end = el('div', 'lh-empty');
        add(end, el('h2', 'srf', 'Done for now.'), el('p', '', count(list.length, 'word') + ' reviewed.'), btn('btn', 'Back', finish));
        add(box, end); return;
      }
      var w = queue[i];
      add(box, el('span', 'cap lh-eye', (i + 1) + ' of ' + queue.length), flipCard(w));
      var acts = el('div', 'lh-acts');
      var answer = function (knew) {
        V.grade(w.word, knew, { translation: w.translation, definition: w.definition, example: w.example });
        if (!knew && !w.again) queue.push(Object.assign({}, w, { again: true }));
        i++; show();
      };
      add(acts, btn('ghost', 'Again', function () { answer(false); }), btn('btn navy', 'Know it', function () { answer(true); }));
      add(box, acts);
    }
    show();
  }
  function wordList(box, list, onRemove) {
    var grid = el('div', 'lh-words');
    list.forEach(function (w) {
      var item = el('div', 'lh-wordrow rise');
      var top = el('div', 'lh-wtop');
      add(top, el('b', 'srf', w.word), el('span', 'lh-uz', w.translation || 'no translation yet'));
      add(item, top, w.definition ? el('span', '', w.definition) : null, w.example ? el('small', '', '“' + w.example + '”') : null);
      if (onRemove) {
        var tools = el('div', 'lh-acts');
        add(tools, btn('lh-mini', 'Edit translation', function () {
          var t = window.prompt('Uzbek translation of “' + w.word + '”', w.translation || '');
          if (t !== null) V.put(w.word, { translation: t.trim() }).then(function () { render(); });
        }), btn('lh-mini', 'Remove', function () { if (window.confirm('Remove “' + w.word + '” from My words?')) V.drop(w.word).then(function () { render(); }); }));
        add(item, tools);
      }
      add(grid, item);
    });
    add(box, grid);
  }
  function vocabPage(which) {
    var wrap = el('div', 'lh-wrap');
    var isUnit = /^\d+$/.test(which);
    var title = isUnit ? 'Unit ' + which : which === 'my' ? 'My' : 'Review';
    add(wrap, head('Learning Hub · Vocabulary', title, isUnit ? 'words.' : which === 'my' ? 'words.' : 'today.'));
    add(wrap, btn('ghost lh-back', '← All units', function () { go('vocab'); }));
    var body = el('div', 'lh-study'); add(wrap, body);
    add(body, el('p', 'lh-quiet', 'Loading words…'));
    Promise.all([V.units(), V.mine(), V.due()]).then(function (res) {
      var map = res[1], list = [];
      if (isUnit) {
        var u = res[0][Number(which) - 1];
        list = u ? u.words.map(function (x) { return fromList(x, map[x[0]]); }) : [];
        writeState({ last: { hash: 'vocab/' + which, label: 'Vocabulary · Unit ' + which } });
      } else if (which === 'my') {
        list = Object.keys(map).map(function (k) { return map[k]; }).filter(function (r) { return r.saved; }).sort(function (a, b) { return String(b.updated_at).localeCompare(String(a.updated_at)); });
      } else list = res[2];
      body.textContent = '';
      if (!list.length) {
        var empty = el('div', 'lh-empty');
        add(empty, el('h2', 'srf', which === 'my' ? 'No saved words yet.' : 'Nothing to review.'),
          el('p', '', which === 'my' ? 'Select a word in a Practice passage or an article and press “Add to vocabulary”.' : 'Open a unit and mark the words you know. They come back here when it is time.'));
        add(body, empty); return;
      }
      var cards = el('div', 'lh-study');
      var start = btn('btn', 'Study these ' + count(list.length, 'word') + ' →', function () { start.hidden = true; listBox.hidden = true; study(cards, list, function () { render(); }); });
      var listBox = el('div');
      add(body, start, cards, listBox);
      wordList(listBox, list, which === 'my');
      rise(body, 0);
    }).catch(function (e) { body.textContent = ''; add(body, el('p', 'lh-quiet', (e && e.message) || 'Could not load the words.')); });
    return wrap;
  }

  /* ---------------- Articles ---------------- */
  function minutes(text) { return Math.max(1, Math.round(String(text || '').split(/\s+/).length / 200)) + ' min read'; }
  function articles(p) {
    var box = el('div', 'lh-grid'); add(p, box);
    add(box, el('p', 'lh-quiet', 'Loading articles…'));
    U.rest('/rest/v1/articles?select=id,title,source_name,body,created_at&published=eq.true&order=created_at.desc&limit=200').then(function (rows) {
      box.textContent = '';
      if (!rows.length) { add(box, el('p', 'lh-quiet', 'No articles yet. New reading will appear here.')); return; }
      rows.forEach(function (a) {
        var b = btn('lh-box lh-tap rise', null, function () { go('articles/' + a.id); });
        add(b, el('span', 'cap', (done['article:' + a.id] ? '✓ Read · ' : '') + minutes(a.body)), el('span', 'lh-name srf', a.title), el('span', 'lh-desc', String(a.body || '').slice(0, 140) + '…'), a.source_name ? el('small', 'lh-meta', a.source_name) : null);
        add(box, b);
      });
      rise(box, 0);
    }).catch(function () { box.textContent = ''; add(box, el('p', 'lh-quiet', 'Articles are not switched on yet.')); });
  }
  function article(id) {
    var wrap = el('div', 'lh-wrap lh-reading');
    add(wrap, btn('ghost lh-back', '← All articles', function () { go('articles'); }));
    var body = el('article', 'lh-article'); add(wrap, body);
    add(body, el('p', 'lh-quiet', 'Loading…'));
    U.rest('/rest/v1/articles?select=id,title,body,source_name,source_url&id=eq.' + encodeURIComponent(id)).then(function (rows) {
      body.textContent = '';
      var a = rows && rows[0];
      if (!a) { add(body, el('p', 'lh-quiet', 'This article is no longer here.')); return; }
      writeState({ last: { hash: 'articles/' + a.id, label: 'Article · ' + a.title } });
      add(body, el('span', 'cap lh-eye', minutes(a.body) + ' · select a word to add it to your vocabulary'), el('h1', 'srf', a.title));
      var text = el('div', 'lh-text');
      String(a.body || '').split(/\n\s*\n/).forEach(function (par) { if (par.trim()) add(text, el('p', '', par.trim())); });
      add(body, text);
      if (a.source_name || a.source_url) {
        var src = el('p', 'lh-quiet', 'Source: ');
        if (/^https?:\/\//.test(a.source_url || '')) { var s = link('', a.source_name || a.source_url, a.source_url); s.target = '_blank'; s.rel = 'noopener noreferrer'; add(src, s); }
        else add(src, document.createTextNode(a.source_name || ''));
        add(body, src);
      }
      add(body, btn('btn navy lh-back', done['article:' + a.id] ? 'Read ✓' : 'Mark as read', function (e) { markDone('article', a.id); e.target.textContent = 'Read ✓'; }));
      selectable(text, a.title);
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
  function view(hash) {
    var parts = hash.split('/');
    if (!hash) return { kind: 'hub', node: hub() };
    if (SECTIONS[parts[0]] && parts.length === 1) { var p = panelFor(parts[0]); FILL[parts[0]](p); return { kind: 'section', node: p, sec: parts[0] }; }
    var node = null;
    if (parts[0] === 'english' || parts[0] === 'math') node = topic(parts[0], parts[1], parts[2]);
    else if (parts[0] === 'vocab') node = vocabPage(parts[1]);
    else if (parts[0] === 'articles') node = article(parts[1]);
    else if (parts[0] === 'video') node = player(parts[1]);
    return node ? { kind: 'page', node: node } : { kind: 'hub', node: hub() };
  }
  function stopPlayer() { if (yt && yt.destroy) { try { yt.destroy(); } catch (e) { /* gone */ } } yt = null; }
  function render(animate) {
    var hash = decodeURIComponent(location.hash.slice(1));
    var from = stage, fromHash = current;
    stopPlayer(); hidePop();
    current = hash;
    /* the card that was pressed, measured before it leaves */
    var rect = null;
    if (animate && fromHash === '' && SECTIONS[hash] && from) {
      var c = from.node.querySelector('[data-sec="' + hash + '"]');
      if (c) rect = c.getBoundingClientRect();
    }
    var next = view(hash);
    var place = function () {
      root.textContent = '';
      if (next.kind === 'section') { var w = el('div', 'lh-wrap'); add(w, head('Learning Hub', 'Learning', 'Hub.'), next.node); add(root, w); }
      else add(root, next.node);
      stage = next;
    };
    if (animate && !calm() && next.kind === 'section' && from && from.kind === 'section' && from.sec !== next.sec) return curtain(next, place);
    place();
    if (!animate) return;
    window.scrollTo(0, 0);
    if (calm()) return;
    if (rect && next.kind === 'section') {
      var p = next.node.getBoundingClientRect();
      var clip = 'inset(' + Math.max(0, rect.top - p.top) + 'px ' + Math.max(0, p.right - rect.right) + 'px ' + Math.max(0, p.bottom - rect.bottom) + 'px ' + Math.max(0, rect.left - p.left) + 'px round 24px)';
      next.node.animate([{ clipPath: clip }, { clipPath: FULL }], { duration: 620, easing: EASE });
      rise(next.node, 200);
    } else rise(next.node, 40);
  }
  /* switching sections: a card in the new colour sweeps up, names the section, then lifts away */
  var busy = null;
  function curtain(next, place) {
    if (busy) busy.remove();
    var s = SECTIONS[next.sec];
    var c = busy = el('div', 'lh-curtain lh-' + next.sec);
    var kick = el('span', 'cap', s.kicker), big = el('span', 'srf lh-big', s.name + ' ');
    add(big, el('em', '', 'section.'));
    add(c, kick, big);
    document.body.appendChild(c);
    var main = root.closest('main') || root, m = main.getBoundingClientRect();
    c.style.left = m.left + 'px'; c.style.width = m.width + 'px';
    c.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 430, easing: EASE, fill: 'forwards' });
    [kick, big].forEach(function (e, i) { e.animate([{ opacity: 0, transform: 'translateY(30px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 200 + i * 80, easing: EASE, fill: 'backwards' }); });
    setTimeout(function () {
      if (busy !== c) return;
      place(); window.scrollTo(0, 0);
    }, 440);
    setTimeout(function () {
      if (busy !== c) return;
      rise(next.node, 150);
      c.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 460, easing: EASE, fill: 'forwards' }).onfinish = function () { c.remove(); if (busy === c) busy = null; };
    }, 1100);
  }

  function boot() {
    root = document.getElementById('lh');
    /* inside <x-dc> the page is still a template: wait for the runtime to draw it */
    if (!root || root.closest('x-dc') || !window.Ufq || !window.UfqVocab) return setTimeout(boot, 30);
    U = window.Ufq; V = window.UfqVocab;
    /* links from other pages still use ?track=algebra */
    var old = new URLSearchParams(location.search).get('track');
    if (old && !location.hash) history.replaceState(null, '', location.pathname + '#' + (domainBySlug(old) ? 'english/' : 'math/') + old);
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
