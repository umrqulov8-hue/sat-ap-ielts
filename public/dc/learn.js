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
    books: { name: 'Book Box', glyph: 'Bb', kicker: 'Goodindex · free books & articles', line: 'Search a book or an article, read it here or keep it as a PDF', tail: 'library.' },
    cheatsheets: { name: 'Cheat sheets', glyph: '§', kicker: 'Quick reference · Print or PDF', line: 'R&W Grammar rules & Math formulas (on vs. off the reference sheet)', tail: 'reference.' },
    formulas: { name: 'Formula flashcards', glyph: '∑', kicker: 'SAT Math · 60 cards', line: 'Spaced-repetition deck for every formula you must memorize', tail: 'deck.' }
  };
  var ORDER = ['english', 'math', 'vocab', 'books'];
  var MATH = [
    { slug: 'algebra', name: 'Algebra', desc: 'Linear equations, inequalities, systems, and linear functions.' },
    { slug: 'advanced-math', name: 'Advanced Math', desc: 'Quadratics, polynomials, exponentials, radicals, and nonlinear functions.' },
    { slug: 'problem-solving', name: 'Problem-Solving & Data', desc: 'Ratios, percentages, probability, statistics, and data interpretation.' },
    { slug: 'geometry', name: 'Geometry & Trig', desc: 'Lines, triangles, circles, volume, and right-triangle trigonometry.' },
    { slug: 'desmos', name: 'Desmos', desc: 'Graphing tricks, regressions, sliders, and fast Desmos shortcuts.' },
    { slug: 'prediction', name: 'Prediction', desc: 'Most frequently tested SAT patterns and high-yield exam predictions.' }
  ];

  /* ---------------- helpers ---------------- */
  var ENT = /&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]{1,9});/i, entBox = null;
  function plain(t) { if (typeof t !== 'string' || t.indexOf('&') < 0 || !ENT.test(t)) return t; entBox = entBox || document.createElement('textarea'); entBox.innerHTML = t.replace(/</g, '&lt;'); return entBox.value; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = plain(text); return e; }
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

    var tools = el('div', 'lh-tools');
    var csCard = nav('lh-toolcard fly', null, 'cheatsheets');
    var csText = el('div');
    add(csText, el('span', 'cap', 'Quick reference · Print & PDF'), el('b', 'srf', 'Cheat sheets'), el('small', '', 'R&W Grammar rules & SAT Math formulas'));
    add(csCard, csText, el('span', 'srf', '→'));
    var fmCard = nav('lh-toolcard fly', null, 'formulas');
    var fmText = el('div');
    var fmSub = el('small', '', '60 Math formulas · spaced repetition');
    add(fmText, el('span', 'cap', 'Math memory deck'), el('b', 'srf', 'Formula flashcards'), fmSub);
    add(fmCard, fmText, el('span', 'srf', '→'));
    add(tools, csCard, fmCard);
    add(wrap, tools);

    var fDue = formulaDueCount();
    if (fDue > 0) fmSub.textContent = count(fDue, 'formula') + ' due for review · 60 total';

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
    var topActs = el('div', 'lh-acts');
    add(topActs, nav('lh-pill', 'R&W Grammar cheat sheet →', 'cheatsheets/grammar'));
    add(p, topActs);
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
    var topActs = el('div', 'lh-acts');
    add(topActs, nav('lh-pill', 'Math Formulas cheat sheet →', 'cheatsheets/math'), nav('lh-pill', 'Formula flashcards (60) →', 'formulas'));
    add(p, topActs);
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
          if (thumb) { var img = el('img'); img.src = thumb; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; add(shot, img); } else add(shot, el('span', 'srf', 'Ufq.'));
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
    var htmlVideo = null;
    if (ytid) {
      loadYT(function () {
        if (!slot.isConnected) return;
        yt = new window.YT.Player(slot, { width: '100%', height: '100%', videoId: ytid, playerVars: { rel: 0, modestbranding: 1, playsinline: 1, origin: location.origin }, events: { onStateChange: function (ev) { if (ev && ev.data === 0) ended(); } } });
      });
    } else if (/^https:/.test(v.video_url)) {
      htmlVideo = el('video'); htmlVideo.src = v.video_url; htmlVideo.controls = true; htmlVideo.playsInline = true; htmlVideo.onended = ended;
      frame.replaceChild(htmlVideo, slot);
    }

    /* F43: Timed video checkpoints */
    if (U && U.rest) {
      U.rest('/rest/v1/video_checkpoints?video_id=eq.' + encodeURIComponent(v.id) + '&order=at_seconds.asc&select=*').then(function (cps) {
        if (!Array.isArray(cps) || !cps.length || !wrap.isConnected) return;
        var qIds = cps.map(function (c) { return c.question_id; }).filter(Boolean);
        var qP = qIds.length
          ? U.rest('/rest/v1/questions?id=in.(' + qIds.map(encodeURIComponent).join(',') + ')&select=id,prompt,choices,answer,explanation').catch(function () { return []; })
          : Promise.resolve([]);
        qP.then(function (qRows) {
          if (!wrap.isConnected) return;
          var qMap = {};
          (qRows || []).forEach(function (q) { qMap[q.id] = q; });
          var resolved = {}, modalOpen = false;
          function getTime() {
            if (htmlVideo) return htmlVideo.currentTime || 0;
            if (yt && typeof yt.getCurrentTime === 'function') return yt.getCurrentTime() || 0;
            return 0;
          }
          function pauseVid() {
            if (htmlVideo) htmlVideo.pause();
            else if (yt && typeof yt.pauseVideo === 'function') yt.pauseVideo();
          }
          function playVid() {
            if (htmlVideo) { var p = htmlVideo.play(); if (p && p.catch) p.catch(function () {}); }
            else if (yt && typeof yt.playVideo === 'function') yt.playVideo();
          }
          function seekVid(sec) {
            if (htmlVideo) htmlVideo.currentTime = sec;
            else if (yt && typeof yt.seekTo === 'function') yt.seekTo(sec, true);
          }
          function showCheckpoint(cp) {
            modalOpen = true;
            pauseVid();
            var q = cp.custom_q || qMap[cp.question_id] || {};
            var promptText = q.prompt || q.question || 'Checkpoint question';
            var rawChoices = Array.isArray(q.choices) ? q.choices : (Array.isArray(q.options) ? q.options : []);
            var correctIdx = typeof q.answer === 'number' ? q.answer : (typeof q.correct === 'number' ? q.correct : -1);
            var correctStr = typeof q.answer === 'string' ? q.answer : '';
            var ov = el('div', 'lh-cpmodal');
            var card = el('div', 'lh-cpcard');
            add(card, el('span', 'cap', 'Video checkpoint · ' + Math.floor(cp.at_seconds / 60) + ':' + ('0' + (cp.at_seconds % 60)).slice(-2)));
            add(card, el('h3', 'srf', promptText));
            var opts = el('div', 'lh-acts'); opts.style.flexDirection = 'column'; opts.style.alignItems = 'stretch';
            var feedback = el('p', 'lh-quiet'); feedback.hidden = true;
            var contBtn = btn('btn navy', 'Continue video →', function () {
              resolved[cp.id] = true;
              modalOpen = false;
              ov.remove();
              playVid();
            });
            contBtn.hidden = true;
            var skipBtn = btn('lh-pill', 'Skip', function () {
              resolved[cp.id] = true;
              modalOpen = false;
              ov.remove();
              playVid();
            });
            rawChoices.forEach(function (ch, idx) {
              var label = typeof ch === 'string' ? ch : (ch && (ch.text || ch.label)) || String(ch);
              var ob = btn('lh-cpopt', String.fromCharCode(65 + idx) + '. ' + label, function () {
                var isRight = (correctIdx >= 0 && idx === correctIdx) || (correctStr && (label === correctStr || String.fromCharCode(65 + idx) === correctStr));
                Array.prototype.forEach.call(opts.children, function (c) { c.disabled = true; });
                ob.classList.add(isRight ? 'ok' : 'bad');
                feedback.hidden = false;
                feedback.textContent = (isRight ? 'Correct! ' : 'Not quite. ') + (q.explanation || '');
                contBtn.hidden = false;
                skipBtn.hidden = true;
              });
              add(opts, ob);
            });
            if (!rawChoices.length) contBtn.hidden = false;
            var barActs = el('div', 'lh-acts'); add(barActs, contBtn, skipBtn);
            add(card, opts, feedback, barActs);
            add(ov, card);
            document.body.appendChild(ov);
          }
          var cpTimer = setInterval(function () {
            if (!wrap.isConnected) { clearInterval(cpTimer); return; }
            if (modalOpen) return;
            var cur = getTime();
            for (var i = 0; i < cps.length; i++) {
              var cp = cps[i];
              if (!resolved[cp.id] && cur >= cp.at_seconds) {
                if (cur > cp.at_seconds + 2) seekVid(cp.at_seconds);
                showCheckpoint(cp);
                break;
              }
            }
          }, 500);
        });
      }).catch(function () { /* no checkpoints table or offline */ });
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
    var myN = action('vocab/my', 'My words', 'Saved from passages and books', '✎');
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
  function speakSpan(word) {
    var s = el('span', 'lh-spk', '🔊');
    s.setAttribute('role', 'button');
    s.setAttribute('tabindex', '0');
    s.setAttribute('aria-label', 'Pronounce ' + word);
    var goSpeak = function (e) { e.stopPropagation(); e.preventDefault(); if (V && V.speak) V.speak(word); };
    s.onclick = goSpeak;
    s.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') goSpeak(e); };
    return s;
  }
  function flipCard(w) {
    var b = btn('lh-flip', null);
    var inner = el('span', 'lh-inner'), front = el('span', 'lh-face'), back = el('span', 'lh-face back');
    var fw = el('span', 'srf lh-word', w.word); fw.appendChild(speakSpan(w.word));
    var bw = el('span', 'srf lh-word small', w.word); bw.appendChild(speakSpan(w.word));
    add(front, fw, el('small', '', 'Say the meaning to yourself, then tap'));
    add(back, bw, senses(w.meaning), w.example ? el('small', '', '“' + w.example + '”') : null);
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
      var wb = el('b', 'srf', w.word);
      var spk = btn('lh-spk', '🔊', function () { if (V && V.speak) V.speak(w.word); });
      spk.setAttribute('aria-label', 'Pronounce ' + w.word);
      var wRow = el('div', ''); wRow.style.display = 'flex'; wRow.style.alignItems = 'center';
      add(wRow, wb, spk);
      add(item, wRow, senses(w.meaning), w.example ? el('small', '', '“' + w.example + '”') : null);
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
          el('p', '', which === 'my' ? 'Select a word in a Practice passage or a book and press “Add to vocabulary”.' : 'Open a unit or take a test. Words come back here when it is time.'));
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

  /* ---------------- Book Box (Goodindex) ---------------- */
  /* Free books only: Project Gutenberg and openly readable Internet Archive scans, asked through /api/books.
     A book is named "pg-1342" (Gutenberg) or "ia-<id>" (Internet Archive) in the address. Everything from
     outside is set as text, never as HTML. */
  var shelf = { q: '', lang: 'all', kind: 'books', results: null, popular: {}, token: 0, overrides: null, featuredCache: {} };
  function kindForSrc(src) {
    if (src === 'wp' || src === 'nr') return 'articles';
    if (src === 'pc') return 'comics';
    if (src === 'md' || src === 'wc' || src === 'ck' || src === 'mk') return 'manga';
    if (src === 'lv') return 'audio';
    return 'books';
  }
  function loadBookOverrides() {
    if (shelf.overrides) return Promise.resolve(shelf.overrides);
    if (!window.Ufq || !window.Ufq.rest) return Promise.resolve({});
    function store(rows) {
      var map = {};
      (rows || []).forEach(function (r) { map[r.src + '-' + r.book_id] = r; });
      shelf.overrides = map;
      return map;
    }
    return window.Ufq.rest('/rest/v1/book_overrides?select=src,book_id,hidden,featured,featured_rank,kind', { keepCache: true })
      .then(store)
      .catch(function (err) {
        var msg = String((err && (err.message || err.code || err.status)) || '');
        if ((err && (err.status === 400 || err.code === '42703')) || msg.indexOf('42703') !== -1 || msg.indexOf('kind') !== -1 || msg.indexOf('400') !== -1) {
          return window.Ufq.rest('/rest/v1/book_overrides?select=src,book_id,hidden,featured,featured_rank', { keepCache: true })
            .then(store)
            .catch(function () { shelf.overrides = {}; return {}; });
        }
        shelf.overrides = {};
        return {};
      });
  }
  function applyBookOverrides(list, ovMap) {
    if (!ovMap) return list || [];
    var indexed = (list || []).map(function (b, idx) {
      var ov = ovMap[bookKey(b)];
      return { b: b, idx: idx, ov: ov };
    }).filter(function (item) { return !(item.ov && item.ov.hidden); });
    indexed.sort(function (a, b) {
      var af = a.ov && (a.ov.featured || Number(a.ov.featured_rank) > 0) ? 1 : 0;
      var bf = b.ov && (b.ov.featured || Number(b.ov.featured_rank) > 0) ? 1 : 0;
      if (af !== bf) return bf - af;
      if (af && bf) {
        var ar = Number(a.ov.featured_rank) || 999999;
        var br = Number(b.ov.featured_rank) || 999999;
        if (ar !== br) return ar - br;
      }
      return a.idx - b.idx;
    });
    return indexed.map(function (item) { return item.b; });
  }
  var TINTS = ['#780000', '#003049', '#0B4A6B', '#7A4B00', '#2F4F3A', '#5A2A4A'];
  var BOOKS_NOTE = 'Book Box lists free books only: public-domain titles from Project Gutenberg, Uzbek Wikisource and openly readable texts from the Internet Archive. Books still under copyright are not offered.';
  var UZ_NOTE = 'Uzbek shelf: Uzbek Wikisource holds classics, poems and articles (a few full novels), and the Internet Archive adds Uzbek texts uploaded by libraries and readers, so quality varies. A book you cannot find here may still be under copyright.';
  var ARTICLES_NOTE = 'Articles come from Wikipedia, in English and in Uzbek. They are free to read and share under the CC BY-SA licence, so the full text opens here and every PDF names its source.';
  var COMICS_NOTE = 'Read full English comic series (Marvel, DC, Spider-Man, Batman, Avengers, and free CC comics) with all issues and AI page translation.';
  var ANIME_NOTE = 'Manga pages come from MangaDex. They show the story and genres in English, then send you to MangaDex or the official publisher to read the chapters.';
  var AUDIO_NOTE = 'Audiobooks come from LibriVox: public-domain recordings read by volunteers worldwide.';

  /* F36: Reading progress synced to reading_progress table + localStorage fallback */
  var rpCache = null;
  function loadReadingProgress() {
    var local = readState().books || {};
    var u = U && U.user && U.user();
    if (!u || !u.id || !U.rest) return Promise.resolve(local);
    if (rpCache) return Promise.resolve(rpCache);
    return U.rest('/rest/v1/reading_progress?select=book_key,pos,updated_at&order=updated_at.desc&limit=24', { keepCache: true })
      .then(function (rows) {
        var merged = Object.assign({}, local);
        (rows || []).forEach(function (r) {
          if (!r || !r.book_key || !r.pos) return;
          var rt = Date.parse(r.updated_at || '') || r.pos.t || 0;
          if (!merged[r.book_key] || (merged[r.book_key].t || 0) < rt) {
            merged[r.book_key] = Object.assign({}, r.pos, { t: rt });
          }
        });
        rpCache = merged;
        writeState({ books: merged });
        return merged;
      }).catch(function () { return local; });
  }
  function saveReadingProgress(b, pos) {
    var key = bookKey(b);
    var full = Object.assign({}, pos, { title: b.title || '', author: b.author || '', src: b.src, id: b.id, cover: b.cover || '', t: Date.now() });
    var all = readState().books || {};
    all[key] = full;
    if (rpCache) rpCache[key] = full;
    writeState({ books: all, last: { hash: 'books/' + key + '/read', label: 'Reading · ' + (b.title || '') + (full.p ? ' · ' + Math.round(full.p * 100) + '%' : '') } });
    var u = U && U.user && U.user();
    if (u && u.id && U.rest) {
      U.rest('/rest/v1/reading_progress?on_conflict=user_id,book_key', {
        method: 'POST', keepCache: true,
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: u.id, book_key: key, pos: full, updated_at: new Date().toISOString() })
      }).catch(function () { /* offline fallback kept in localStorage */ });
    }
  }

  /* F40: Reading stats (minutes_read, books_finished, words_looked_up) + XP */
  var rStatsCache = null;
  function rStatsKey() { return 'ufq_rstats_' + ((U.user && U.user() || {}).id || ''); }
  function readLocalStats() { try { return JSON.parse(localStorage.getItem(rStatsKey()) || '{}') || {}; } catch (e) { return {}; } }
  function writeLocalStats(s) { try { localStorage.setItem(rStatsKey(), JSON.stringify(s)); } catch (e) {} }
  function bumpReadingStat(deltas, awardRef) {
    var u = U && U.user && U.user();
    if (awardRef && window.UfqMotivate && typeof window.UfqMotivate.award === 'function') {
      window.UfqMotivate.award('reading', awardRef);
    }
    var cur = rStatsCache || readLocalStats();
    var next = {
      minutes_read: (cur.minutes_read || 0) + (deltas.minutes_read || 0),
      books_finished: (cur.books_finished || 0) + (deltas.books_finished || 0),
      words_looked_up: (cur.words_looked_up || 0) + (deltas.words_looked_up || 0)
    };
    rStatsCache = next;
    writeLocalStats(next);
    if (!u || !u.id || !U.rest) return;
    U.rest('/rest/v1/reading_stats?user_id=eq.' + encodeURIComponent(u.id) + '&select=minutes_read,books_finished,words_looked_up', { keepCache: true })
      .then(function (rows) {
        var row = Array.isArray(rows) && rows[0] ? rows[0] : {};
        var merged = {
          user_id: u.id,
          minutes_read: Math.max(next.minutes_read, (row.minutes_read || 0) + (deltas.minutes_read || 0)),
          books_finished: Math.max(next.books_finished, (row.books_finished || 0) + (deltas.books_finished || 0)),
          words_looked_up: Math.max(next.words_looked_up, (row.words_looked_up || 0) + (deltas.words_looked_up || 0)),
          updated_at: new Date().toISOString()
        };
        rStatsCache = merged;
        writeLocalStats(merged);
        return U.rest('/rest/v1/reading_stats?on_conflict=user_id', {
          method: 'POST', keepCache: true,
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(merged)
        });
      }).catch(function () { /* kept locally */ });
  }

  /* F37: Book highlights & notes */
  var HL_COLORS = [
    { hex: '#F6DDB0', name: 'Sand' },
    { hex: '#E7F0F6', name: 'Sky' },
    { hex: '#FBE3E5', name: 'Rose' },
    { hex: '#EEF2F5', name: 'Mist' }
  ];
  function hlLocalKey(bKey) { return 'ufq_hl_' + ((U.user && U.user() || {}).id || '') + '_' + bKey; }
  function readLocalHl(bKey) { try { var a = JSON.parse(localStorage.getItem(hlLocalKey(bKey)) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function writeLocalHl(bKey, arr) { try { localStorage.setItem(hlLocalKey(bKey), JSON.stringify(arr)); } catch (e) {} }
  function loadHighlights(bKey) {
    var local = readLocalHl(bKey);
    var u = U && U.user && U.user();
    if (!u || !u.id || !U.rest) return Promise.resolve(local);
    return U.rest('/rest/v1/book_highlights?book_key=eq.' + encodeURIComponent(bKey) + '&order=chunk_off.asc,start_off.asc&select=id,book_key,chunk_off,start_off,end_off,quote,note,color,created_at', { keepCache: true })
      .then(function (rows) {
        if (Array.isArray(rows)) { writeLocalHl(bKey, rows); return rows; }
        return local;
      }).catch(function () { return local; });
  }
  function saveHighlight(bKey, hl) {
    var u = U && U.user && U.user();
    var local = readLocalHl(bKey);
    var temp = Object.assign({ id: 'loc_' + Date.now(), created_at: new Date().toISOString() }, hl);
    local.push(temp);
    writeLocalHl(bKey, local);
    if (!u || !u.id || !U.rest) return Promise.resolve(temp);
    return U.rest('/rest/v1/book_highlights', {
      method: 'POST', keepCache: true,
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        user_id: u.id, book_key: bKey, chunk_off: hl.chunk_off || 0,
        start_off: hl.start_off || 0, end_off: hl.end_off || 0,
        quote: hl.quote, note: hl.note || '', color: hl.color || '#F6DDB0'
      })
    }).then(function (rows) {
      var saved = (Array.isArray(rows) && rows[0]) || temp;
      var updated = readLocalHl(bKey).map(function (x) { return x.id === temp.id ? saved : x; });
      writeLocalHl(bKey, updated);
      return saved;
    }).catch(function () { return temp; });
  }
  function updateHighlightNote(bKey, id, note) {
    var local = readLocalHl(bKey).map(function (x) { return String(x.id) === String(id) ? Object.assign({}, x, { note: note }) : x; });
    writeLocalHl(bKey, local);
    var u = U && U.user && U.user();
    if (!u || !u.id || !U.rest || String(id).indexOf('loc_') === 0) return Promise.resolve();
    return U.rest('/rest/v1/book_highlights?id=eq.' + encodeURIComponent(id), {
      method: 'PATCH', keepCache: true, headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ note: note })
    }).catch(function () {});
  }
  function deleteHighlight(bKey, id) {
    var local = readLocalHl(bKey).filter(function (x) { return String(x.id) !== String(id); });
    writeLocalHl(bKey, local);
    var u = U && U.user && U.user();
    if (!u || !u.id || !U.rest || String(id).indexOf('loc_') === 0) return Promise.resolve();
    return U.rest('/rest/v1/book_highlights?id=eq.' + encodeURIComponent(id), {
      method: 'DELETE', keepCache: true, headers: { Prefer: 'return=minimal' }
    }).catch(function () {});
  }
  function applyChunkHighlights(sec, list) {
    var off = Number(sec.getAttribute('data-off')) || 0;
    var matching = (list || []).filter(function (h) { return Number(h.chunk_off) === off && h.quote; });
    if (!matching.length) return;
    matching.forEach(function (h) {
      var full = sec.textContent || '';
      var s = Number(h.start_off) || 0, e = Number(h.end_off) || 0;
      if (full.slice(s, e) !== h.quote) {
        var idx = full.indexOf(h.quote);
        if (idx === -1) return;
        s = idx; e = idx + h.quote.length;
      }
      var walker = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT, null);
      var pos = 0, node, nodes = [];
      while ((node = walker.nextNode())) {
        var len = node.nodeValue.length;
        if (pos + len > s && pos < e) nodes.push({ node: node, start: Math.max(0, s - pos), end: Math.min(len, e - pos) });
        pos += len;
        if (pos >= e) break;
      }
      nodes.forEach(function (item) {
        try {
          var range = document.createRange();
          range.setStart(item.node, item.start);
          range.setEnd(item.node, item.end);
          var mark = document.createElement('mark');
          mark.className = 'lh-hl';
          mark.style.background = h.color || '#F6DDB0';
          mark.setAttribute('data-hl-id', String(h.id));
          if (h.note) mark.title = h.note;
          range.surroundContents(mark);
        } catch (err) { /* ignore cross-element partial range */ }
      });
    });
  }
  function openHighlightsDrawer(b, list, onChange) {
    var old = document.querySelector('.lh-hldrawer'); if (old) old.remove();
    var drawer = el('aside', 'lh-hldrawer');
    drawer.setAttribute('aria-label', 'My highlights');
    var top = el('div', 'lh-bar');
    add(top, el('h2', 'srf', 'My highlights'), btn('lh-pill', '✕ Close', function () { drawer.remove(); }));
    var expBar = el('div', 'lh-acts');
    var txtBtn = btn('lh-pill', 'Export TXT', function () {
      var lines = [b.title || '', b.author || '', ''];
      list.forEach(function (h, i) {
        lines.push((i + 1) + '. "' + h.quote + '"');
        if (h.note) lines.push('   Note: ' + h.note);
        lines.push('');
      });
      var blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = String(b.title || 'highlights').replace(/[^\w]+/g, '-').toLowerCase() + '-highlights.txt';
      a.click();
    });
    var pdfBtn = btn('lh-pill', 'Export PDF', function () {
      pdfBtn.disabled = true;
      Promise.all([loadPdfLib(), loadPdfFonts()]).then(function (got) {
        var JS = window.jspdf.jsPDF, doc = new JS({ unit: 'pt', format: 'a4' });
        var fonts = got[1], FONT = 'times', safe = pdfSafe;
        if (fonts) {
          doc.addFileToVFS('PTSerif-Regular.ttf', fonts[0]); doc.addFont('PTSerif-Regular.ttf', 'PTSerif', 'normal');
          doc.addFileToVFS('PTSerif-Bold.ttf', fonts[1]); doc.addFont('PTSerif-Bold.ttf', 'PTSerif', 'bold');
          FONT = 'PTSerif'; safe = uniSafe;
        }
        var M = 48, W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), w = W - M * 2, y = M;
        doc.setFont(FONT, 'bold'); doc.setFontSize(18);
        doc.text(doc.splitTextToSize(safe((b.title || '') + ' — Highlights'), w), M, y); y += 34;
        doc.setFont(FONT, 'normal'); doc.setFontSize(11);
        list.forEach(function (h, idx) {
          if (y > H - M * 2) { doc.addPage(); y = M; }
          doc.setFont(FONT, 'bold');
          var qLines = doc.splitTextToSize(safe((idx + 1) + '. "' + h.quote + '"'), w);
          qLines.forEach(function (ln) { if (y > H - M) { doc.addPage(); y = M; } doc.text(ln, M, y); y += 15; });
          if (h.note) {
            doc.setFont(FONT, 'normal');
            var nLines = doc.splitTextToSize(safe('Note: ' + h.note), w - 12);
            nLines.forEach(function (ln) { if (y > H - M) { doc.addPage(); y = M; } doc.text(ln, M + 12, y); y += 14; });
          }
          y += 10;
        });
        doc.save(String(b.title || 'highlights').replace(/[^\w]+/g, '-').toLowerCase() + '-highlights.pdf');
        pdfBtn.disabled = false;
      }).catch(function () { pdfBtn.disabled = false; });
    });
    add(expBar, txtBtn, pdfBtn);
    var items = el('div', ''); items.style.display = 'flex'; items.style.flexDirection = 'column'; items.style.gap = '10px';
    function paintList() {
      items.textContent = '';
      if (!list.length) { add(items, el('p', 'lh-quiet', 'No highlights yet. Select text in the book and pick a color.')); return; }
      list.forEach(function (h) {
        var box = el('div', 'lh-hlitem'); box.style.borderLeftColor = h.color || '#F6DDB0';
        var bq = el('blockquote', '', '“' + h.quote + '”');
        var noteP = h.note ? el('p', '', h.note) : null;
        var acts = el('div', 'lh-acts');
        add(acts, btn('lh-mini', h.note ? 'Edit note' : '+ Note', function () {
          var next = window.prompt('Note for this highlight:', h.note || '');
          if (next === null) return;
          h.note = next.trim();
          updateHighlightNote(bookKey(b), h.id, h.note);
          paintList();
          if (onChange) onChange();
        }), btn('lh-mini', 'Delete', function () {
          deleteHighlight(bookKey(b), h.id);
          var idx = list.indexOf(h); if (idx >= 0) list.splice(idx, 1);
          paintList();
          if (onChange) onChange();
        }));
        add(box, bq, noteP, acts);
        add(items, box);
      });
    }
    paintList();
    add(drawer, top, expBar, items);
    document.body.appendChild(drawer);
  }
  function booksApi(op, params) {
    var url = '/api/books?op=' + op;
    Object.keys(params || {}).forEach(function (k) { url += '&' + k + '=' + encodeURIComponent(params[k]); });
    return fetch(url).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.error) || 'The library did not answer.'); return j; });
    });
  }
  function bookKey(b) { return b.src + '-' + b.id; }
  function bookCover(b, big) {
    var h = 0, s = String(b.title || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    var box = el('span', 'lh-bcover' + (big ? ' big' : ''));
    box.style.background = TINTS[h % TINTS.length];
    var face = el('span', 'lh-bface'); add(face, el('b', 'srf', s.slice(0, 70)), el('small', '', b.author || ''));
    add(box, face);
    if (b.cover) {
      var img = el('img'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
      img.onload = function () { if (img.naturalWidth < 60) img.remove(); else box.classList.add('has'); };
      img.onerror = function () { img.remove(); };
      img.src = b.cover; add(box, img);
    }
    return box;
  }
  function bookCard(b) {
    var card = nav('lh-bcard sr fly', null, 'books/' + bookKey(b));
    var tags = el('span', 'lh-btags');
    if (b.src === 'md' || b.src === 'wc' || b.src === 'ck' || b.src === 'mk') add(tags, el('i', '', 'Manga'));
    else if (b.src === 'lv') { add(tags, el('i', '', 'Audio')); if (b.totaltime) add(tags, el('i', '', b.totaltime)); }
    else if (b.src === 'pc') add(tags, el('i', '', 'Comic'), el('i', '', 'Read'));
    else add(tags, el('i', '', 'Read'), el('i', '', 'PDF'));
    if (b.src === 'pg') add(tags, el('i', '', 'EPUB'));
    if (b.lang === 'uz') add(tags, el('i', '', 'O‘zbek'));
    add(card, bookCover(b), el('span', 'lh-bt srf', b.title), el('span', 'lh-ba', b.author || b.note || (b.year ? String(b.year) : 'Unknown author')), tags);
    return card;
  }
  function books(p) {
    var form = el('form', 'lh-bsearch'), input = el('input');
    input.type = 'search'; input.name = 'q'; input.placeholder = 'Search a book or an author…'; input.autocomplete = 'off'; input.maxLength = 100;
    input.setAttribute('aria-label', 'Search books'); input.value = shelf.q;
    var go1 = el('button', 'btn', 'Search'); go1.type = 'submit';
    add(form, input, go1);
    var kinds = el('div', 'lh-btabs lh-bkinds'), kindBtns = {};
    [['books', 'Books'], ['articles', 'Articles'], ['audio', 'Audio'], ['comics', 'Comics'], ['manga', 'Manga']].forEach(function (t) {
      var kb = btn('lh-tab', t[1], function () { if (shelf.kind === t[0]) return; shelf.kind = t[0]; shelf.results = null; paint(); run(input.value); });
      kb.type = 'button'; kindBtns[t[0]] = kb; add(kinds, kb);
    });
    var tabs = el('div', 'lh-btabs'), tabBtns = {};
    [['all', 'All'], ['en', 'English'], ['uz', 'O‘zbek']].forEach(function (t) {
      var tb = btn('lh-tab', t[1], function () { if (shelf.lang === t[0]) return; shelf.lang = t[0]; shelf.results = null; paint(); run(input.value); });
      tb.type = 'button'; tabBtns[t[0]] = tb; add(tabs, tb);
    });
    var chips = el('div', 'lh-bchips');
    var ART_NAMES = { en: ['Photosynthesis', 'French Revolution', 'Black hole', 'Climate change', 'Great Depression', 'Mitochondrion', 'Silk Road', 'Shakespeare'],
      uz: ['Amir Temur', 'Fotosintez', 'Toshkent', 'Alisher Navoiy', 'Buxoro', 'Quyosh tizimi', 'Bobur', 'Oʻzbekiston'] };
    var FUN_NAMES = { comics: ['Marvel', 'Batman', 'Spider-Man', 'Avengers', 'Superman', 'Deadpool', 'Justice League', 'Iron Man'],
      manga: ['One Piece', 'Vagabond', 'Slam Dunk', 'Monster', 'Akira', 'Chainsaw Man', 'Blue Lock', 'Haikyu'],
      audio: ['Sherlock Holmes', 'Pride and Prejudice', 'Frankenstein', 'Jane Austen', 'Shakespeare', 'Charles Dickens', 'Mark Twain', 'Aesop'] };
    var NAMES = { en: ['Pride and Prejudice', 'Sherlock Holmes', 'Frankenstein', 'Jane Austen', 'Charles Dickens', 'Great Expectations', 'Shakespeare', 'Mark Twain'],
      uz: ['O\'tkan kunlar', 'Kecha va kunduz', 'Navoiy', 'Cho‘lpon', 'Abdulla Qodiriy', 'Bobur', 'Fitrat', 'Behbudiy'] };
    var note = el('p', 'lh-bnote');
    function paint() {
      Object.keys(kindBtns).forEach(function (k) { kindBtns[k].classList.toggle('on', shelf.kind === k); kindBtns[k].setAttribute('aria-pressed', shelf.kind === k ? 'true' : 'false'); });
      Object.keys(tabBtns).forEach(function (k) { tabBtns[k].classList.toggle('on', shelf.lang === k); tabBtns[k].setAttribute('aria-pressed', shelf.lang === k ? 'true' : 'false'); });
      chips.textContent = '';
      var fun = shelf.kind === 'manga' || shelf.kind === 'comics' || shelf.kind === 'audio';
      tabs.style.display = fun ? 'none' : '';
      var N = shelf.kind === 'articles' ? ART_NAMES : NAMES;
      if (fun) FUN_NAMES[shelf.kind].forEach(function (name) { add(chips, btn('lh-chip', name, function () { input.value = name; run(name); })); });
      else (shelf.lang === 'uz' ? N.uz : shelf.lang === 'en' ? N.en : N.en.slice(0, 4).concat(N.uz.slice(0, 4))).forEach(function (name) {
        add(chips, btn('lh-chip', name, function () { input.value = name; run(name); }));
      });
      note.textContent = shelf.kind === 'audio' ? AUDIO_NOTE : shelf.kind === 'comics' ? COMICS_NOTE : fun ? ANIME_NOTE : shelf.kind === 'articles' ? ARTICLES_NOTE : shelf.lang === 'uz' ? UZ_NOTE : BOOKS_NOTE;
      input.placeholder = shelf.kind === 'audio' ? 'Search an audiobook…' : fun ? (shelf.kind === 'comics' ? 'Search Marvel, DC, Batman, Spider-Man, X-Men…' : 'Search a manga…') : shelf.kind === 'articles' ? (shelf.lang === 'uz' ? 'Maqola mavzusini qidiring…' : 'Search an article topic…') : shelf.lang === 'uz' ? 'Kitob yoki muallifni qidiring…' : 'Search a book or an author…';
    }
    var cont = el('div', 'lh-cont'); cont.hidden = true;
    var out = el('div', 'lh-bout');
    add(p, cont, form, kinds, tabs, chips, out, note);
    paint();

    /* F36: Continue reading cards */
    loadReadingProgress().then(function (progMap) {
      if (!cont.isConnected || !progMap) return;
      var entries = Object.keys(progMap).map(function (k) { return { key: k, pos: progMap[k] }; })
        .filter(function (x) { return x.pos && x.pos.title && (x.pos.p || 0) < 0.99; })
        .sort(function (a, b) { return (b.pos.t || 0) - (a.pos.t || 0); })
        .slice(0, 4);
      if (!entries.length) return;
      cont.hidden = false;
      cont.textContent = '';
      var ch = el('div', 'lh-bhead'); add(ch, el('h3', 'srf', 'Continue reading'), el('small', '', 'Pick up where you left off'));
      var cg = el('div', 'lh-cont-grid');
      entries.forEach(function (item) {
        var pos = item.pos;
        var card = nav('lh-cont-card', null, 'books/' + item.key + '/read');
        if (pos.cover) {
          var img = el('img'); img.src = pos.cover; img.alt = ''; img.referrerPolicy = 'no-referrer';
          add(card, img);
        } else {
          add(card, el('span', 'lh-cont-ph srf', String(pos.title || 'B').charAt(0).toUpperCase()));
        }
        var meta = el('div', 'lh-cont-meta');
        var pct = Math.max(1, Math.min(99, Math.round((pos.p || 0) * 100)));
        var sub = (pos.src === 'lv' && pos.ch != null) ? ('Ch. ' + (pos.ch + 1) + ' · ' + pct + '%') : (pct + '% read');
        var barW = el('div', 'lh-cont-bar'), barF = el('i'); barF.style.width = pct + '%'; add(barW, barF);
        add(meta, el('b', 'srf', pos.title), el('small', '', (pos.author ? pos.author + ' · ' : '') + sub), barW);
        add(card, meta);
        add(cg, card);
      });
      add(cont, ch, cg);
    });

    function shelfOf(title, list, hint) {
      out.textContent = '';
      var filtered = applyBookOverrides(list, shelf.overrides);
      var head = el('div', 'lh-bhead'); add(head, el('h3', 'srf', title), hint ? el('small', '', hint) : null); add(out, head);
      var grid = el('div', 'lh-bgrid'); filtered.forEach(function (b) { add(grid, bookCard(b)); }); add(out, grid);
      reveal(out);
    }
    function kindWord() { return shelf.kind === 'audio' ? 'audiobook' : shelf.kind === 'articles' ? 'article' : shelf.kind === 'manga' || shelf.kind === 'comics' ? 'title' : 'book'; }
    function say(text, link) {
      out.textContent = '';
      var box = el('div', 'lh-bempty'); add(box, el('p', '', text));
      if (link) { var a = el('a', 'lh-pill', link[0]); a.href = link[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; add(box, a); }
      add(out, box);
    }
    function skeleton() {
      out.textContent = '';
      var grid = el('div', 'lh-bgrid');
      for (var i = 0; i < 8; i++) add(grid, el('span', 'lh-bcard lh-skel'));
      add(out, grid);
    }
    function renderPopularShelf(title, baseList, hint, kind, token) {
      var ovs = shelf.overrides || {};
      var present = {};
      (baseList || []).forEach(function (b) { present[bookKey(b)] = true; });
      var missing = Object.keys(ovs).map(function (k) { return ovs[k]; }).filter(function (ov) {
        if (!ov || ov.hidden) return false;
        if (!(ov.featured || Number(ov.featured_rank) > 0)) return false;
        var ovKind = ov.kind || kindForSrc(ov.src);
        if (ovKind !== kind) return false;
        return !present[ov.src + '-' + ov.book_id];
      }).sort(function (a, b) {
        return (Number(a.featured_rank) || 999999) - (Number(b.featured_rank) || 999999);
      }).slice(0, 12);

      if (!missing.length) {
        shelfOf(title, baseList, hint);
        return;
      }

      var allCached = missing.every(function (ov) { return !!shelf.featuredCache[ov.src + '-' + ov.book_id]; });
      if (allCached) {
        var cachedExtra = missing.map(function (ov) { return shelf.featuredCache[ov.src + '-' + ov.book_id]; }).filter(Boolean);
        shelfOf(title, cachedExtra.concat(baseList), hint);
        return;
      }

      Promise.all(missing.map(function (ov) {
        var k = ov.src + '-' + ov.book_id;
        if (shelf.featuredCache[k]) return Promise.resolve(shelf.featuredCache[k]);
        return bookInfo(ov.src, ov.book_id).then(function (b) {
          if (b) {
            if (!b.src) b.src = ov.src;
            if (!b.id) b.id = ov.book_id;
            shelf.featuredCache[k] = b;
          }
          return b;
        }).catch(function () { return null; });
      })).then(function (extra) {
        if (token !== shelf.token || !out.isConnected || input.value.trim()) return;
        shelfOf(title, extra.filter(Boolean).concat(baseList), hint);
      });
    }
    function popular() {
      var fun = shelf.kind === 'manga' || shelf.kind === 'comics' || shelf.kind === 'audio', art = shelf.kind === 'articles', lang = fun ? 'en' : art ? shelf.lang : (shelf.lang === 'uz' ? 'uz' : 'en'), ck = shelf.kind + lang, kind = shelf.kind;
      var title = shelf.kind === 'audio' ? 'Popular audiobooks' : fun ? (shelf.kind === 'comics' ? 'Popular comics' : 'Popular manga') : art ? 'Good places to start' : lang === 'uz' ? 'Uzbek classics' : 'Most read right now', hint = shelf.kind === 'audio' ? 'LibriVox · public domain' : fun ? (shelf.kind === 'comics' ? 'All issues · Full reader' : 'MangaDex') : art ? 'Wikipedia · free to read' : lang === 'uz' ? 'Uzbek Wikisource · public domain' : 'Project Gutenberg · free';
      var t = ++shelf.token;
      if (shelf.popular[ck]) {
        loadBookOverrides().then(function () {
          if (t === shelf.token && out.isConnected && !input.value.trim()) renderPopularShelf(title, shelf.popular[ck], hint, kind, t);
        });
        return;
      }
      skeleton();
      var popP = Promise.all([
        loadBookOverrides(),
        shelf.kind === 'manga'
          ? fetch('/api/manga?op=popular').then(function (r) { return r.json(); })
          : shelf.kind === 'comics'
            ? Promise.all([
                fetch('/api/manga?op=comics_popular').then(function (r) { return r.json(); }).catch(function () { return { results: [] }; }),
                booksApi('popular', { lang: lang, kind: 'comics' }).catch(function () { return { results: [] }; })
              ]).then(function (pair) { return { results: (pair[0].results || []).concat((pair[1].results || []).slice(0, 6)) }; })
            : booksApi('popular', { lang: lang, kind: shelf.kind })
      ]).then(function (res) { return res[1]; });
      popP.then(function (j) { shelf.popular[ck] = j.results || []; if (t === shelf.token && out.isConnected && !input.value.trim()) renderPopularShelf(title, shelf.popular[ck], hint, kind, t); })
        .catch(function () { if (t === shelf.token) say('The library is busy. Try the search above in a moment.'); });
    }
    function run(q) {
      q = String(q || '').replace(/\s+/g, ' ').trim();
      shelf.q = q;
      if (q.length < 2) { shelf.results = null; popular(); return; }
      var t = ++shelf.token;
      skeleton();
      var searchP = Promise.all([
        loadBookOverrides(),
        shelf.kind === 'manga'
          ? fetch('/api/manga/search?q=' + encodeURIComponent(q)).then(function (r) { return r.json(); })
          : shelf.kind === 'comics'
            ? Promise.all([
                fetch('/api/manga?op=comics_search&q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).catch(function () { return { results: [] }; }),
                booksApi('search', { q: q, lang: shelf.lang, kind: 'comics' }).catch(function () { return { results: [] }; })
              ]).then(function (pair) { return { results: (pair[0].results || []).concat(pair[1].results || []) }; })
            : booksApi('search', { q: q, lang: shelf.lang, kind: shelf.kind })
      ]).then(function (res) { return res[1]; });
      searchP.then(function (j) {
        if (t !== shelf.token || !out.isConnected) return;
        shelf.results = j.results || [];
        if (!shelf.results.length) say((shelf.kind === 'manga' || shelf.kind === 'comics') ? 'Nothing found for “' + q + '”. Try another title or series name.' : shelf.kind === 'articles' ? 'No Wikipedia article for “' + q + '” was found. Try a shorter or different word.' : shelf.lang === 'uz' ? 'No free Uzbek copy of “' + q + '” was found. Try the author’s name or another spelling (o‘, g‘ and ’ are matched loosely). Books that are still under copyright cannot be offered here.' : 'No free copy of “' + q + '” was found. Books that are still under copyright cannot be offered here, but you may be able to borrow one.', shelf.lang === 'uz' ? ['Search Uzbek Wikisource →', 'https://wikisource.org/w/index.php?search=' + encodeURIComponent(q)] : ['Look on Open Library →', 'https://openlibrary.org/search?q=' + encodeURIComponent(q)]);
        else shelfOf(count(shelf.results.length, kindWord()) + ' for “' + q + '”', shelf.results, shelf.kind === 'manga' || shelf.kind === 'comics' ? 'All issues & full reader' : 'Free to read and download');
      }).catch(function () {
        if (t === shelf.token && out.isConnected) say('The library did not answer. Please search again.');
      });
    }
    form.onsubmit = function (e) { e.preventDefault(); input.blur(); run(input.value); };
    var timer = 0;
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { if (input.isConnected && input.value.trim().length >= 3) run(input.value); else if (input.isConnected && !input.value.trim()) run(''); }, 550); });
    if (shelf.results && shelf.q) shelfOf(count(shelf.results.length, kindWord()) + ' for “' + shelf.q + '”', shelf.results, 'Free to read and download');
    else popular();
  }

  /* one book: cover, story, and what you can do with it */
  var bookMemo = {};
  function bookInfo(src, id) {
    var key = src + '-' + id;
    if (!bookMemo[key]) {
      var p = (src === 'wc' || src === 'ck' || src === 'mk')
        ? fetch('/api/manga/info?src=' + encodeURIComponent(src) + '&id=' + encodeURIComponent(id)).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.error) || 'Not found.'); return j; }); })
        : booksApi('info', { src: src, id: id });
      bookMemo[key] = p.catch(function (e) { delete bookMemo[key]; throw e; });
    }
    return bookMemo[key];
  }
  function splitBook(ref) { var i = String(ref || '').indexOf('-'); return i < 1 ? null : { src: ref.slice(0, i), id: ref.slice(i + 1) }; }
  function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function extLink(cls, label, href) { var a = link(cls, label, href); a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
  function book(ref, mode) {
    var ids = splitBook(ref);
    var wrap = el('section', 'lh-panel lh-books lh-bookpage');
    var bar = el('div', 'lh-bar'); add(bar, nav('lh-pill', '← Book Box', 'books'));
    var body = el('div', 'lh-bookbody'); add(wrap, bar, body);
    if (!ids || (ids.src !== 'pg' && ids.src !== 'ia' && ids.src !== 'ws' && ids.src !== 'wp' && ids.src !== 'nr' && ids.src !== 'md' && ids.src !== 'wc' && ids.src !== 'ck' && ids.src !== 'mk' && ids.src !== 'pc' && ids.src !== 'lv')) { add(body, el('p', 'lh-quiet', 'This book is not here.')); return wrap; }
    add(body, el('p', 'lh-quiet', 'Opening the book…'));
    wrap.ready = loadBookOverrides().then(function (ovMap) {
      var ov = ovMap && ovMap[ids.src + '-' + ids.id];
      if (ov && ov.hidden) {
        body.textContent = '';
        add(body, el('p', 'lh-quiet', 'This title is not available.'), nav('lh-pill', '← Book Box', 'books'));
        return;
      }
      return bookInfo(ids.src, ids.id).then(function (b) {
      body.textContent = '';
      if (mode === 'read' && b.src === 'lv') { bar.firstChild.replaceWith(nav('lh-pill', '← ' + b.title.slice(0, 30), 'books/' + ref)); return readAudio(wrap, bar, body, b); }
      if (mode === 'read' && b.src === 'pc') { bar.firstChild.replaceWith(nav('lh-pill', '← ' + b.title.slice(0, 30), 'books/' + ref)); return readComic(wrap, body, b); }
      if (mode === 'read' && (b.src === 'md' || b.src === 'wc' || b.src === 'ck' || b.src === 'mk')) { bar.firstChild.replaceWith(nav('lh-pill', '← ' + b.title.slice(0, 30), 'books/' + ref)); return readManga(wrap, body, b); }
      if (mode === 'read') { bar.firstChild.replaceWith(nav('lh-pill', '← ' + b.title.slice(0, 30), 'books/' + ref)); return readBook(wrap, bar, body, b); }
      writeState({ last: { hash: 'books/' + ref, label: 'Book · ' + b.title } });
      var left = el('div', 'lh-bleft'); add(left, bookCover(b, true));
      var right = el('div', 'lh-bright');
      var from = b.src === 'lv' ? 'LibriVox · public-domain audiobook' : b.src === 'pg' ? 'Project Gutenberg · public domain' : b.src === 'ws' ? 'Uzbek Wikisource · public domain' : b.src === 'wp' ? 'Wikipedia · CC BY-SA 4.0' : b.src === 'nr' ? 'Scientific Reports · CC BY 4.0' : (b.src === 'md' || b.src === 'wc' || b.src === 'ck' || b.src === 'mk') ? 'Manga · English' : b.src === 'pc' ? 'Free comic · CC BY 4.0' : 'Internet Archive · open scan';
      add(right, el('span', 'cap', from), el('h1', 'srf', b.title), el('p', 'lh-bauthor', b.src === 'wp' ? 'Encyclopedia article' : (b.author || ((b.src === 'md' || b.src === 'wc' || b.src === 'ck' || b.src === 'mk') ? ' ' : 'Unknown author'))));
      var facts = el('div', 'lh-bfacts');
      if (b.year) add(facts, el('i', '', String(b.year)));
      if (b.language) add(facts, el('i', '', b.language));
      (b.facts || []).forEach(function (f) { add(facts, el('i', '', f)); });
      if (b.chapters) add(facts, el('i', '', (Array.isArray(b.chapters) ? b.chapters.length : b.chapters) + ' chapters'));
      if (b.totaltime) add(facts, el('i', '', b.totaltime));
      if (b.downloads) add(facts, el('i', '', b.downloads.toLocaleString('en-US') + ' downloads'));
      if (facts.children.length) add(right, facts);
      if (b.summary) {
        var sumEl = el('p', 'lh-bsum', b.summary.replace(/\s*\(This is an automatically generated summary\.\)/i, ''));
        add(right, sumEl);
      }
      var acts = el('div', 'lh-bacts');
      var status = el('span', 'lh-bstatus');
      if (b.src === 'lv') {
        add(acts, nav('btn', 'Listen now →', 'books/' + ref + '/read'));
        if (b.source) add(acts, extLink('lh-pill', 'Open on LibriVox', b.source));
      } else if (b.src === 'pc') {
        add(acts, nav('btn', 'Read now →', 'books/' + ref + '/read'));
        add(acts, extLink('lh-pill', b.sourceLabel, b.source));
      } else if (b.src === 'md' || b.src === 'wc' || b.src === 'ck' || b.src === 'mk') {
        add(acts, nav('btn', 'Read now →', 'books/' + ref + '/read'));
      } else if (b.src === 'pg' || b.src === 'ws' || b.src === 'wp' || b.src === 'nr') {
        add(acts, nav('btn', 'Read now →', 'books/' + ref + '/read'));
        var pdfBtn = btn('btn navy', 'Download PDF', function () { makePdf(b, pdfBtn, status); });
        add(acts, pdfBtn);
      } else if (b.pdf) {
        add(acts, nav('btn', 'Read now →', 'books/' + ref + '/read'));
        add(acts, extLink('btn navy', 'Download PDF' + (b.pdfSize ? ' · ' + fmtSize(b.pdfSize) : ''), b.pdf));
      } else { add(acts, nav('btn', 'Read now →', 'books/' + ref + '/read')); add(acts, extLink('btn navy', 'Open on Internet Archive', 'https://archive.org/details/' + encodeURIComponent(b.id))); }
      add(right, acts, status);
      if (b.credit) add(right, el('p', 'lh-bnote', b.credit));
      if ((b.src === 'ws' || b.src === 'wp' || b.src === 'nr') && b.source) { var mw = el('div', 'lh-bmore'); add(mw, el('span', 'cap', 'Source'), extLink('lh-pill', b.src === 'wp' ? 'Open on Wikipedia' : b.src === 'nr' ? 'Open on Nature' : 'Open on Wikisource', b.source)); add(right, mw); }
      if (b.formats) {
        var more = el('div', 'lh-bmore'); add(more, el('span', 'cap', 'Other formats'));
        [['EPUB', b.formats.epub], ['Kindle', b.formats.kindle], ['Plain text', b.formats.txt], ['Web page', b.formats.html]].forEach(function (f) { add(more, extLink('lh-pill', f[0], f[1])); });
        add(right, more);
      }
      if (b.subjects && b.subjects.length) {
        var subs = el('div', 'lh-bchips');
        b.subjects.forEach(function (s) { add(subs, el('span', 'lh-chip quiet', s)); });
        add(right, subs);
      }
      add(body, left, right);
    });
    }).catch(function () { body.textContent = ''; add(body, el('p', 'lh-quiet', 'Could not open this book. Go back and try another.')); });
    return wrap;
  }

  /* the reader: the book as pages of text that load as you go, with your place remembered */
  function paragraphs(host, text) {
    var frag = document.createDocumentFragment();
    String(text).split(/\n{2,}/).forEach(function (raw) {
      var para = raw.replace(/\s+$/g, '').replace(/^\n+/, '');
      if (!para.trim() || /^\s*\[(?:Illustration|Transcriber|Footnote)/i.test(para)) return;
      var lines = para.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      var flat = lines.join(' ');
      if (!flat) return;
      var section = /^§ /.test(flat);
      if (section) { add(frag, el('h2', 'lh-rh srf', flat.slice(2))); return; }
      var heading = flat.length < 60 && (/^(chapter|book|part|volume|act|scene|canto|letter|section|preface|contents|prologue|epilogue|introduction|stave)\b/i.test(flat) || (!/[a-z]/.test(flat) && /[A-Z]{3}/.test(flat) && flat.split(' ').length <= 6));
      if (heading) { add(frag, el('h2', 'lh-rh srf', flat.replace(/_/g, ''))); return; }
      var short = lines.length > 1 && lines.join('').length / lines.length < 46;
      var node = el('p', short ? 'lh-verse' : '');
      String(short ? lines.join('\n') : flat).split(/(_[^_\n]{1,200}_)/).forEach(function (part) {
        if (part.length > 2 && part.charAt(0) === '_' && part.charAt(part.length - 1) === '_') add(node, el('em', '', part.slice(1, -1)));
        else if (part) node.appendChild(document.createTextNode(part));
      });
      add(frag, node);
    });
    host.appendChild(frag);
  }
  /* F39: LibriVox audiobook player */
  function readAudio(wrap, bar, body, b) {
    body.className = 'lh-bookbody lh-rbody';
    var key = bookKey(b);
    var chapters = Array.isArray(b.chapters) ? b.chapters : [];
    var box = el('div', 'lh-audio-box');
    var audio = el('audio'); audio.controls = true; audio.preload = 'metadata';
    var ctrlRow = el('div', 'lh-rtools');
    var chSel = el('select', 'lh-clang'); chSel.setAttribute('aria-label', 'Chapter');
    var prevBtn = btn('lh-pill', '← Prev', function () { if (curIdx > 0) loadCh(curIdx - 1, 0, true); });
    var nextBtn = btn('lh-pill', 'Next →', function () { if (curIdx < chapters.length - 1) loadCh(curIdx + 1, 0, true); });
    var spdSel = el('select', 'lh-clang'); spdSel.setAttribute('aria-label', 'Playback speed');
    [0.75, 1, 1.25, 1.5, 2].forEach(function (r) {
      var o = el('option', '', r + '×'); o.value = String(r); spdSel.appendChild(o);
    });
    spdSel.value = '1';
    spdSel.onchange = function () { audio.playbackRate = Number(spdSel.value) || 1; };
    add(ctrlRow, prevBtn, chSel, nextBtn, spdSel);

    var nowLbl = el('p', 'lh-quiet', '');
    var chList = el('div', 'lh-audio-chs');
    var curIdx = 0, finishedBook = false, lastSave = 0;

    chapters.forEach(function (ch, idx) {
      var o = el('option', '', (idx + 1) + '. ' + ch.title + (ch.playtime ? ' (' + ch.playtime + ')' : ''));
      o.value = String(idx);
      chSel.appendChild(o);
      var row = btn('lh-audio-ch', null, function () { loadCh(idx, 0, true); });
      add(row, el('span', '', (idx + 1) + '. ' + ch.title), el('small', '', ch.playtime || ''));
      add(chList, row);
    });

    function saveAudioPos() {
      var totalCh = Math.max(1, chapters.length);
      var chFrac = audio.duration ? Math.min(1, (audio.currentTime || 0) / audio.duration) : 0;
      var p = Math.min(1, (curIdx + chFrac) / totalCh);
      saveReadingProgress(b, { ch: curIdx, sec: Math.round(audio.currentTime || 0), p: Math.round(p * 1000) / 1000 });
    }
    function loadCh(idx, sec, autoplay) {
      if (!chapters.length) return;
      curIdx = Math.max(0, Math.min(chapters.length - 1, idx));
      var ch = chapters[curIdx];
      chSel.value = String(curIdx);
      prevBtn.disabled = curIdx <= 0;
      nextBtn.disabled = curIdx >= chapters.length - 1;
      Array.prototype.forEach.call(chList.children, function (elRow, i) { elRow.classList.toggle('on', i === curIdx); });
      nowLbl.textContent = 'Chapter ' + (curIdx + 1) + ' of ' + chapters.length + ': ' + ch.title + (ch.readers && ch.readers.length ? ' · Read by ' + ch.readers.join(', ') : '');
      audio.src = ch.url;
      audio.playbackRate = Number(spdSel.value) || 1;
      audio.onloadedmetadata = function () {
        if (sec > 0 && sec < (audio.duration || Infinity)) audio.currentTime = sec;
      };
      if (autoplay) { var pr = audio.play(); if (pr && pr.catch) pr.catch(function () {}); }
      saveAudioPos();
    }

    chSel.onchange = function () { loadCh(Number(chSel.value) || 0, 0, true); };
    audio.ontimeupdate = function () {
      if (Date.now() - lastSave > 4000) { lastSave = Date.now(); saveAudioPos(); }
    };
    audio.onended = function () {
      if (curIdx < chapters.length - 1) { loadCh(curIdx + 1, 0, true); }
      else if (!finishedBook) {
        finishedBook = true;
        saveReadingProgress(b, { ch: curIdx, sec: 0, p: 1 });
        bumpReadingStat({ books_finished: 1 }, 'finish:' + key);
      }
    };

    /* F40: Track active audio listening minutes */
    var minTimer = setInterval(function () {
      if (!box.isConnected) { clearInterval(minTimer); return; }
      if (!audio.paused && document.visibilityState === 'visible') {
        bumpReadingStat({ minutes_read: 1 }, 'min:' + key + ':' + Math.floor(Date.now() / 60000));
      }
    }, 60000);

    add(box, el('h1', 'lh-rtitle srf', b.title), el('p', 'lh-bauthor', b.author || ''), ctrlRow, audio, nowLbl, chList, el('p', 'lh-bnote', b.credit || 'Public-domain recording by LibriVox.'));
    add(body, box);
    if (!chapters.length) { nowLbl.textContent = 'No audio chapters found for this title.'; return; }

    loadReadingProgress().then(function (progMap) {
      var saved = (progMap && progMap[key]) || ((readState().books || {})[key]) || null;
      if (saved && typeof saved.ch === 'number') loadCh(saved.ch, saved.sec || 0, false);
      else loadCh(0, 0, false);
    });
  }

  function readBook(wrap, bar, body, b) {
    body.className = 'lh-bookbody lh-rbody' + (b.src === 'ia' ? ' ia' : '');
    if (b.src === 'ia') {
      writeState({ last: { hash: 'books/ia-' + b.id + '/read', label: 'Reading · ' + b.title } });
      add(body, el('h1', 'lh-rtitle srf', b.title));
      var frame = el('div', 'lh-bframe'), f = el('iframe');
      f.src = 'https://archive.org/embed/' + encodeURIComponent(b.id); f.title = b.title; f.allowFullscreen = true; f.setAttribute('allow', 'fullscreen');
      f.referrerPolicy = 'no-referrer';
      add(frame, f); add(body, frame);
      var line = el('p', 'lh-bnote');
      add(line, document.createTextNode('Scan hosted by the Internet Archive. '));
      add(line, extLink('', 'Open it on archive.org', 'https://archive.org/details/' + encodeURIComponent(b.id)));
      if (b.pdf) { add(line, document.createTextNode(' · ')); add(line, extLink('', 'Download PDF', b.pdf)); }
      add(body, line);
      return;
    }
    var key = bookKey(b), prefs = (readState().reader || {}), saved = ((readState().books || {})[key]) || null;
    var size = prefs.size || 20, theme = prefs.theme || 'paper';
    var tools = el('div', 'lh-rtools');
    var fit = function () { sheet.style.setProperty('--rs', size + 'px'); sheet.className = 'lh-rsheet lh-t-' + theme; };
    var keep = function () { writeState({ reader: { size: size, theme: theme } }); fit(); };
    add(tools, btn('lh-pill', 'A−', function () { size = Math.max(15, size - 2); keep(); }), btn('lh-pill', 'A+', function () { size = Math.min(34, size + 2); keep(); }));
    [['paper', 'Paper'], ['sepia', 'Sepia'], ['night', 'Night']].forEach(function (t) { add(tools, btn('lh-pill lh-theme lh-th-' + t[0], t[1], function () { theme = t[0]; keep(); })); });
    var status = el('span', 'lh-bstatus'), pdfBtn = btn('lh-pill', 'PDF', function () { makePdf(b, pdfBtn, status); });
    var hlList = [];
    var hlBtn = btn('lh-pill', 'Highlights', function () {
      openHighlightsDrawer(b, hlList, function () {
        hlBtn.textContent = hlList.length ? 'Highlights (' + hlList.length + ')' : 'Highlights';
        text.querySelectorAll('mark.lh-hl').forEach(function (m) {
          var p = m.parentNode; if (!p) return;
          while (m.firstChild) p.insertBefore(m.firstChild, m);
          p.removeChild(m);
          p.normalize();
        });
        chunks.forEach(function (sec) { applyChunkHighlights(sec, hlList); });
      });
    });
    var sumBox = el('div');
    var sumBtn = btn('lh-pill', 'Summarize', function () {
      if (!window.UfqAI || typeof window.UfqAI.summarizeText !== 'function') return;
      var raw = (text.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 12000);
      if (!raw) {
        if (window.Ufq && window.Ufq.toast) window.Ufq.toast('Wait for the text to load first.');
        return;
      }
      sumBtn.disabled = true;
      window.UfqAI.renderCard({ title: 'Summary', bodyText: 'Summarizing…', mountEl: sumBox, reportContext: 'Book summary: ' + (b.title || '') });
      window.UfqAI.summarizeText(raw, { title: b.title || '' }).then(function (res) {
        sumBtn.disabled = false;
        window.UfqAI.renderCard({ title: 'Summary', bodyText: res.content || 'No summary returned.', mountEl: sumBox, reportContext: 'Book summary: ' + (b.title || '') });
      }).catch(function (err) {
        sumBtn.disabled = false;
        sumBox.innerHTML = '';
        if (window.Ufq && window.Ufq.toast) window.Ufq.toast((err && err.message) || 'Could not summarize.');
      });
    });
    add(tools, pdfBtn, hlBtn, sumBtn);
    /* F38: Read-aloud controls (speechSynthesis) */
    var ttsBox = el('div', 'lh-tts');
    ttsBox.hidden = true;
    if (typeof speechSynthesis !== 'undefined') {
      var ttsPlay = btn('lh-pill', '▶ Read aloud', null);
      var ttsStop = btn('lh-pill', '■', null); ttsStop.hidden = true; ttsStop.setAttribute('aria-label', 'Stop reading aloud');
      var ttsSpd = el('select', ''); ttsSpd.setAttribute('aria-label', 'Read aloud speed');
      [0.8, 1, 1.25, 1.5].forEach(function (r) { var o = el('option', '', r + '×'); o.value = String(r); ttsSpd.appendChild(o); });
      ttsSpd.value = '1';
      var ttsVoice = el('select', ''); ttsVoice.setAttribute('aria-label', 'Read aloud voice');
      add(ttsBox, ttsPlay, ttsStop, ttsSpd, ttsVoice);
      add(tools, ttsBox);

      var voices = [], speaking = false, paused = false, sentQueue = [], sentIdx = 0, activeSpan = null;
      function fillVoices() {
        voices = speechSynthesis.getVoices() || [];
        ttsBox.hidden = !voices.length;
        if (!voices.length) return;
        var prev = ttsVoice.value;
        ttsVoice.textContent = '';
        var en = voices.filter(function (v) { return /^en/i.test(v.lang); });
        var list = en.length ? en : voices;
        list.slice(0, 30).forEach(function (v) {
          var o = el('option', '', v.name.slice(0, 28) + ' (' + v.lang + ')');
          o.value = v.name;
          ttsVoice.appendChild(o);
        });
        if (prev) ttsVoice.value = prev;
      }
      fillVoices();
      if (speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', fillVoices);

      function clearSpeakingHighlight() {
        if (activeSpan && activeSpan.parentNode) {
          var p = activeSpan.parentNode;
          while (activeSpan.firstChild) p.insertBefore(activeSpan.firstChild, activeSpan);
          p.removeChild(activeSpan);
          p.normalize();
        }
        activeSpan = null;
      }
      function stopTts() {
        speaking = false; paused = false; sentQueue = []; sentIdx = 0;
        clearSpeakingHighlight();
        try { speechSynthesis.cancel(); } catch (e) {}
        ttsPlay.textContent = '▶ Read aloud';
        ttsStop.hidden = true;
      }
      function buildSentences() {
        var out = [];
        text.querySelectorAll('p, h2').forEach(function (elNode) {
          var raw = (elNode.textContent || '').trim();
          if (!raw) return;
          var parts = raw.split(/(?<=[.!?])\s+/);
          parts.forEach(function (s) { if (s.trim()) out.push({ el: elNode, text: s.trim() }); });
        });
        return out;
      }
      function highlightSentence(item) {
        clearSpeakingHighlight();
        if (calm() || !item || !item.el || !item.el.isConnected) return;
        var walker = document.createTreeWalker(item.el, NodeFilter.SHOW_TEXT, null);
        var full = item.el.textContent || '', idx = full.indexOf(item.text);
        if (idx < 0) return;
        var end = idx + item.text.length, pos = 0, n;
        while ((n = walker.nextNode())) {
          var len = n.nodeValue.length;
          if (pos <= idx && pos + len >= end) {
            try {
              var r = document.createRange();
              r.setStart(n, idx - pos); r.setEnd(n, end - pos);
              var sp = document.createElement('span'); sp.className = 'lh-speaking';
              r.surroundContents(sp);
              activeSpan = sp;
              sp.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } catch (e) {}
            break;
          }
          pos += len;
        }
      }
      function speakNext() {
        if (!speaking || !sheet.isConnected) { stopTts(); return; }
        if (sentIdx >= sentQueue.length) { stopTts(); return; }
        var item = sentQueue[sentIdx];
        highlightSentence(item);
        var u = new SpeechSynthesisUtterance(item.text);
        u.rate = Number(ttsSpd.value) || 1;
        var v = voices.filter(function (x) { return x.name === ttsVoice.value; })[0];
        if (v) u.voice = v;
        u.onend = function () { if (speaking && !paused) { sentIdx++; speakNext(); } };
        u.onerror = function () { if (speaking && !paused) { sentIdx++; speakNext(); } };
        speechSynthesis.speak(u);
      }
      ttsPlay.onclick = function () {
        if (!speaking) {
          sentQueue = buildSentences();
          if (!sentQueue.length) return;
          speaking = true; paused = false; sentIdx = 0;
          ttsPlay.textContent = '⏸ Pause';
          ttsStop.hidden = false;
          speakNext();
        } else if (!paused) {
          paused = true;
          speechSynthesis.pause();
          ttsPlay.textContent = '▶ Resume';
        } else {
          paused = false;
          speechSynthesis.resume();
          ttsPlay.textContent = '⏸ Pause';
        }
      };
      ttsStop.onclick = stopTts;
    }
    var prog = el('div', 'lh-rprog'), fill = el('i'); add(prog, fill);
    var sheet = el('article', 'lh-rsheet'), title = el('h1', 'lh-rtitle srf', b.title);
    add(sheet, title, el('p', 'lh-bauthor', b.author || ''));
    var text = el('div', 'lh-rtext'); add(sheet, text);
    var tail = el('div', 'lh-rtail', 'Loading…'); add(sheet, tail);
    var dock = el('div', 'lh-rdock'); add(dock, tools, prog);
    add(body, dock, status, sumBox, sheet);
    fit();
    var total = 0, loading = false, ended = false, startOff = saved && saved.off > 0 ? saved.off : 0, chunks = [];
    function loadNext(off) {
      if (loading || ended) return Promise.resolve();
      loading = true;
      return booksApi('text', { id: b.id, src: b.src, offset: off }).then(function (j) {
        total = j.total;
        var sec = el('section', 'lh-chunk'); sec.setAttribute('data-off', j.offset); sec.setAttribute('data-len', j.text.length);
        paragraphs(sec, j.text); add(text, sec); chunks.push(sec);
        applyChunkHighlights(sec, hlList);
        loading = false;
        if (j.next === null) {
          ended = true;
          if (!b._finishedOnce) { b._finishedOnce = true; bumpReadingStat({ books_finished: 1 }, 'finish:' + key); }
          tail.textContent = ''; add(tail, el('b', 'srf', 'The end.'), (b.src === 'wp' || b.src === 'nr') && b.source ? extLink('lh-pill', b.src === 'nr' ? 'Scientific Reports · CC BY 4.0' : 'Wikipedia · CC BY-SA 4.0', b.source) : null, nav('lh-pill', '← Back to ' + b.title.slice(0, 28), 'books/' + key));
        }
        else { sec._next = j.next; tail._next = j.next; }
        return j;
      }).catch(function () { loading = false; tail.textContent = ''; add(tail, btn('lh-pill', 'Could not load more. Tap to retry', function () { tail.textContent = 'Loading…'; loadNext(tail._next || startOff); })); });
    }
    function more() {
      if (ended || loading) return;
      var next = chunks.length ? tail._next : startOff;
      if (next === undefined || next === null) return;
      loadNext(next).then(function () { if (!ended && tail.getBoundingClientRect().top < window.innerHeight + 900) more(); });
    }
    if (startOff && total === 0) {
      var resume = el('div', 'lh-rresume');
      add(resume, el('span', '', 'Continuing where you stopped.'), btn('lh-pill', 'Start from the beginning', function () { startOff = 0; saved = null; text.textContent = ''; chunks = []; ended = false; resume.remove(); tail.textContent = 'Loading…'; more(); }));
      sheet.insertBefore(resume, text);
    }
    var io = window.IntersectionObserver ? new IntersectionObserver(function (en) { if (en[0].isIntersecting) more(); }, { rootMargin: '0px 0px 1200px 0px' }) : null;
    if (io) io.observe(tail);
    var firstLoad = loadNext(startOff).then(function (j) {
      if (j && saved && saved.f && startOff) { var sec = chunks[0]; if (sec) window.scrollTo(0, Math.max(0, sec.getBoundingClientRect().top + window.scrollY + sec.offsetHeight * saved.f - 80)); }
      if (!io) more();
    });
    loadHighlights(key).then(function (list) {
      hlList = list || [];
      hlBtn.textContent = hlList.length ? 'Highlights (' + hlList.length + ')' : 'Highlights';
      chunks.forEach(function (sec) { applyChunkHighlights(sec, hlList); });
    });
    loadReadingProgress().then(function (progMap) {
      if (progMap && progMap[key] && (!saved || (progMap[key].t || 0) > (saved.t || 0))) {
        saved = progMap[key];
      }
    });
    var lastActive = Date.now();
    var markAct = function () { lastActive = Date.now(); };
    window.addEventListener('pointerdown', markAct, { passive: true });
    window.addEventListener('keydown', markAct, { passive: true });
    var minTimer = setInterval(function () {
      if (!sheet.isConnected) {
        clearInterval(minTimer);
        window.removeEventListener('pointerdown', markAct);
        window.removeEventListener('keydown', markAct);
        if (typeof speechSynthesis !== 'undefined') try { speechSynthesis.cancel(); } catch (e) {}
        return;
      }
      if (document.visibilityState === 'visible' && Date.now() - lastActive < 120000) {
        bumpReadingStat({ minutes_read: 1 }, 'min:' + key + ':' + Math.floor(Date.now() / 60000));
      }
    }, 60000);
    var lastSave = 0, lastP = -1, ticking = false, wasHere = false;
    function onScroll() {
      if (ticking) return; ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        if (sheet.isConnected) wasHere = true;
        else { if (wasHere) { window.removeEventListener('scroll', onScroll); if (io) io.disconnect(); } return; }
        if (!total) return;
        var mid = window.innerHeight * 0.4, cur = null, f = 0;
        for (var i = 0; i < chunks.length; i++) {
          var r = chunks[i].getBoundingClientRect();
          if (r.top <= mid && r.bottom > mid) { cur = chunks[i]; f = (mid - r.top) / Math.max(1, r.height); break; }
        }
        if (!cur) return;
        var off = Number(cur.getAttribute('data-off')), len = Number(cur.getAttribute('data-len'));
        var p = Math.min(1, (off + f * len) / total);
        fill.style.width = (p * 100).toFixed(1) + '%';
        if (Math.abs(p - lastP) > 0.002 && Date.now() - lastSave > 1500) {
          lastP = p; lastSave = Date.now();
          lastActive = Date.now();
          saveReadingProgress(b, { off: off, f: Math.round(f * 1000) / 1000, p: Math.round(p * 1000) / 1000 });
        }
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    selectable(text, b.title, function (hlData) {
      saveHighlight(key, hlData).then(function (savedHl) {
        hlList.push(savedHl);
        hlBtn.textContent = 'Highlights (' + hlList.length + ')';
        chunks.forEach(function (sec) {
          if (Number(sec.getAttribute('data-off')) === Number(savedHl.chunk_off)) applyChunkHighlights(sec, [savedHl]);
        });
      });
    });
    void firstLoad;
  }

  var TR_LANGS = [['uz', 'O‘zbekcha'], ['en', 'English'], ['ru', 'Русский']];
  function translatePageImage(imgSrc, targetLang, cacheKey, boxEl, btnEl) {
    var langLabel = (TR_LANGS.find(function (x) { return x[0] === targetLang; }) || ['', 'Uzbek'])[1];
    var fullKey = 'ufq_comic_tr_v1:' + cacheKey + ':' + targetLang;
    try {
      var cached = localStorage.getItem(fullKey);
      if (cached) { boxEl.textContent = cached; boxEl.style.display = 'block'; return; }
    } catch (e) {}
    if (!window.Ufq || typeof window.Ufq.ai !== 'function') {
      boxEl.textContent = 'Tarjima uchun tizimga kiring.'; boxEl.style.display = 'block'; return;
    }
    btnEl.disabled = true; btnEl.textContent = 'Tarjima qilinmoqda…';
    var sys = 'You are an expert manga & comic translator. Read every speech bubble, narration box, and sound effect on the page image in natural reading order and translate them accurately into ' + langLabel + '. Number each bubble (1., 2., 3., ...). Keep it clear and concise.';
    var absUrl = imgSrc.indexOf('http') === 0 ? imgSrc : (location.origin + imgSrc);
    window.Ufq.ai(sys, 'Translate all text on this manga/comic page into ' + langLabel + '.', 1000, absUrl).then(function (txt) {
      try { localStorage.setItem(fullKey, txt); } catch (e) {}
      boxEl.textContent = txt; boxEl.style.display = 'block';
      btnEl.disabled = false; btnEl.textContent = 'Tarjima (' + langLabel + ') ✓';
    }).catch(function (err) {
      boxEl.textContent = (err && err.message) || 'Tarjima qilib bo‘lmadi.'; boxEl.style.display = 'block';
      btnEl.disabled = false; btnEl.textContent = 'Tarjima (' + langLabel + ')';
    });
  }

  function renderPageCard(src, altText, cacheKey, getTargetLang, eager) {
    var card = el('div', 'lh-pagewrap');
    var img = el('img'); img.alt = altText; img.loading = eager ? 'eager' : 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    img.src = src;
    var trBar = el('div', 'lh-trbar');
    var trBox = el('div', 'lh-trbox'); trBox.style.display = 'none';
    var trBtn = el('button', 'lh-trbtn'); trBtn.type = 'button'; trBtn.textContent = 'Tarjima';
    trBtn.onclick = function () { translatePageImage(img.src, getTargetLang(), cacheKey, trBox, trBtn); };
    add(trBar, el('span', 'cap', altText), trBtn);
    add(card, img, trBar, trBox);
    return { card: card, img: img };
  }

  /* a free comic: its pages, one under the other, in the language chosen + AI page translation */
  function readComic(wrap, body, b) {
    body.className = 'lh-bookbody lh-rbody lh-comic';
    writeState({ last: { hash: 'books/pc-' + b.id + '/read', label: 'Reading · ' + b.title } });
    var c = b.comic, prefs = readState().comicLang || 'en';
    var lang = c.langs.indexOf(prefs) >= 0 ? prefs : 'en';
    var trLang = readState().trLang || 'uz';
    var names = null; try { names = new Intl.DisplayNames(['en'], { type: 'language' }); } catch (e) { names = null; }
    var bar = el('div', 'lh-rtools'), sel = el('select', 'lh-clang'); sel.setAttribute('aria-label', 'Language of the comic');
    c.langs.forEach(function (code) {
      var label = code; try { label = (names && names.of(code)) || code; } catch (e) { label = code; }
      var o = el('option', '', label + (label === code ? '' : ' · ' + code)); o.value = code; sel.appendChild(o);
    });
    sel.value = lang;
    var trSel = el('select', 'lh-clang'); trSel.setAttribute('aria-label', 'Tarjima tili');
    TR_LANGS.forEach(function (pair) { var o = el('option', '', 'Tarjima: ' + pair[1]); o.value = pair[0]; trSel.appendChild(o); });
    trSel.value = trLang;
    trSel.onchange = function () { trLang = trSel.value; writeState({ trLang: trLang }); };
    add(bar, el('span', 'cap', 'Language'), sel, trSel);
    var pages = el('div', 'lh-cpages');
    function paint() {
      pages.textContent = '';
      c.files.forEach(function (f, i) {
        var cardObj = renderPageCard(c.base + lang + '_' + f, 'Page ' + (i + 1) + ' / ' + c.files.length, 'pc:' + b.id + ':' + lang + ':' + i, function () { return trLang; }, i < 2);
        cardObj.img.onerror = function () { if (!cardObj.img.getAttribute('data-fallback') && lang !== 'en') { cardObj.img.setAttribute('data-fallback', '1'); cardObj.img.src = c.base + 'en_' + f; } };
        add(pages, cardObj.card);
      });
    }
    sel.onchange = function () { lang = sel.value; writeState({ comicLang: lang }); paint(); };
    var credit = el('p', 'lh-bnote'); add(credit, document.createTextNode(b.credit + ' '), extLink('', 'Open the episode on peppercarrot.com', b.source));
    var idx = Number((b.id.match(/^ep(\d+)/) || [])[1]), foot = el('div', 'lh-rtail');
    add(foot, el('b', 'srf', 'The end.'), nav('lh-pill', '← All episodes', 'books'));
    add(body, el('h1', 'lh-rtitle srf', b.title), bar, pages, foot, credit);
    void idx; paint();
  }

  /* Multi-source English Manga reader with full chapters + image-proxy + AI page translation */
  function readManga(wrap, body, b) {
    body.className = 'lh-bookbody lh-rbody lh-comic';
    writeState({ last: { hash: 'books/' + b.src + '-' + b.id + '/read', label: 'Reading · ' + b.title } });
    var trLang = readState().trLang || 'uz';
    var bar = el('div', 'lh-rtools');
    var srcBadge = el('span', 'lh-chip quiet', 'EN');
    var chSel = el('select', 'lh-clang'); chSel.setAttribute('aria-label', 'Chapter');
    var trSel = el('select', 'lh-clang'); trSel.setAttribute('aria-label', 'Tarjima tili');
    TR_LANGS.forEach(function (pair) { var o = el('option', '', 'Tarjima: ' + pair[1]); o.value = pair[0]; trSel.appendChild(o); });
    trSel.value = trLang;
    trSel.onchange = function () { trLang = trSel.value; writeState({ trLang: trLang }); };
    var prevBtn = btn('lh-pill', '← Prev', function () {});
    var nextBtn = btn('lh-pill', 'Next →', function () {});
    add(bar, srcBadge, chSel, prevBtn, nextBtn, trSel);

    var pages = el('div', 'lh-cpages');
    add(pages, el('p', 'lh-quiet', 'Loading English chapters across sources…'));
    var foot = el('div', 'lh-rtail');
    var credit = el('p', 'lh-bnote', b.credit || 'Multi-source English Manga reader.');
    add(body, el('h1', 'lh-rtitle srf', b.title), bar, pages, foot, credit);

    var chapters = [], curIdx = 0;
    function loadChapter(idx) {
      if (!chapters.length) { pages.textContent = ''; add(pages, el('p', 'lh-quiet', 'No English chapters found for this title.')); return; }
      curIdx = Math.max(0, Math.min(chapters.length - 1, idx));
      chSel.value = String(curIdx);
      prevBtn.disabled = curIdx <= 0;
      nextBtn.disabled = curIdx >= chapters.length - 1;
      var ch = chapters[curIdx];
      pages.textContent = ''; add(pages, el('p', 'lh-quiet', 'Loading Chapter ' + (ch.ch || (curIdx + 1)) + '…'));
      fetch('/api/manga/read?cid=' + encodeURIComponent(ch.id) + '&provider=' + encodeURIComponent(ch.provider || 'md')).then(function (r) { return r.json(); }).then(function (d) {
        pages.textContent = '';
        var list = (d && d.pages) || [];
        if (!list.length) { add(pages, el('p', 'lh-quiet', 'Could not load chapter pages.')); return; }
        list.forEach(function (src, i) {
          var cardObj = renderPageCard(src, 'Ch. ' + (ch.ch || (curIdx + 1)) + ' · Page ' + (i + 1) + ' / ' + list.length, (ch.provider || 'md') + ':' + ch.id + ':' + i, function () { return trLang; }, i < 2);
          add(pages, cardObj.card);
        });
      }).catch(function () {
        pages.textContent = ''; add(pages, el('p', 'lh-quiet', 'Error loading pages. Try another chapter.'));
      });
    }

    prevBtn.onclick = function () { loadChapter(curIdx - 1); scrollTo(0, 0); };
    nextBtn.onclick = function () { loadChapter(curIdx + 1); scrollTo(0, 0); };
    chSel.onchange = function () { loadChapter(Number(chSel.value)); };

    fetch('/api/manga/chapters?id=' + encodeURIComponent(b.id) + '&src=' + encodeURIComponent(b.src || 'md') + '&title=' + encodeURIComponent(b.title || '')).then(function (r) { return r.json(); }).then(function (d) {
      chapters = (d && d.chapters) || [];
      var pName = d.provider === 'mk' ? 'MangaKatana' : d.provider === 'wc' ? 'WeebCentral' : d.provider === 'ck' ? 'ComicK' : 'MangaDex';
      srcBadge.textContent = pName + ' · ' + chapters.length + ' EN ch';
      if (!chapters.length) { pages.textContent = ''; add(pages, el('p', 'lh-quiet', 'No English chapters found across providers.')); return; }
      chSel.textContent = '';
      chapters.forEach(function (c, i) {
        var lbl = (c.ch ? 'Ch. ' + c.ch : 'Oneshot') + (c.title ? ' · ' + c.title.slice(0, 30) : '');
        var o = el('option', '', lbl); o.value = String(i); chSel.appendChild(o);
      });
      loadChapter(0);
    }).catch(function () {
      pages.textContent = ''; add(pages, el('p', 'lh-quiet', 'Could not load chapter list.'));
    });
  }

  /* "Download PDF": the book is fetched in pieces and typeset here, on the reader's own device */
  function loadPdfLib() {
    if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve();
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = '/dc/vendor/jspdf.umd.min.js'; s.async = true;
      s.onload = function () { ok(); }; s.onerror = function () { no(new Error('The PDF maker did not load.')); };
      document.head.appendChild(s);
    });
  }
  function pdfSafe(s) {
    return s.replace(/[‘’‚′]/g, '’').replace(/[“”„″]/g, '”').replace(/[‐‑‒]/g, '-').replace(/―/g, '—')
      .replace(/ | | | | /g, ' ').replace(/[​-‍﻿]/g, '')
      .normalize('NFC').replace(/[^\x20-\x7E\xA1-\xFF–—‘’“”…•]/g, function (c) { var d = c.normalize('NFD').replace(/[̀-ͯ]/g, ''); return /^[\x20-\x7E]*$/.test(d) ? d : ''; });
  }
  /* a Unicode font (PT Serif: Latin and Cyrillic) so Uzbek letters like o‘ g‘ and ’ print correctly */
  var pdfFonts = null;
  function fetchFont(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('font'); return r.arrayBuffer(); }).then(function (buf) {
      var bytes = new Uint8Array(buf), out = '';
      for (var i = 0; i < bytes.length; i += 8192) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      return btoa(out);
    });
  }
  function loadPdfFonts() {
    if (!pdfFonts) pdfFonts = Promise.all([fetchFont('/dc/vendor/PTSerif-Regular.ttf'), fetchFont('/dc/vendor/PTSerif-Bold.ttf')]).catch(function () { pdfFonts = null; return null; });
    return pdfFonts;
  }
  function uniSafe(s) {
    return s.replace(/[ʻʽ]/g, '‘').replace(/[ʼʾ′]/g, '’').replace(/[ | | | | ]/g, ' ').replace(/[​-‍﻿]/g, '').normalize('NFC');
  }
  function makePdf(b, button, status) {
    if (button.disabled) return;
    var ovNow = shelf.overrides && shelf.overrides[bookKey(b)];
    if (ovNow && ovNow.hidden) {
      status.textContent = 'This title is not available.';
      return;
    }
    var label = button.textContent; button.disabled = true;
    var pieces = [], busy = function (t) { status.textContent = t; };
    busy('Getting the book…');
    function fetchAll(off) {
      return booksApi('text', { id: b.id, src: b.src, offset: off }).then(function (j) {
        pieces.push(j.text);
        busy('Getting the book… ' + Math.round(Math.min(1, (j.offset + j.text.length) / Math.max(1, j.total)) * 100) + '%');
        return j.next === null ? j : fetchAll(j.next);
      });
    }
    loadBookOverrides().then(function (ovMap) {
      var ov = ovMap && ovMap[bookKey(b)];
      if (ov && ov.hidden) {
        button.disabled = false;
        button.textContent = label;
        busy('This title is not available.');
        return;
      }
      return Promise.all([loadPdfLib(), fetchAll(0), loadPdfFonts()]).then(function (got) {
      var JS = window.jspdf.jsPDF, doc = new JS({ unit: 'pt', format: 'a5' });
      var fonts = got[2], FONT = 'times', safe = pdfSafe;
      if (fonts) {
        doc.addFileToVFS('PTSerif-Regular.ttf', fonts[0]); doc.addFont('PTSerif-Regular.ttf', 'PTSerif', 'normal');
        doc.addFileToVFS('PTSerif-Bold.ttf', fonts[1]); doc.addFont('PTSerif-Bold.ttf', 'PTSerif', 'bold');
        FONT = 'PTSerif'; safe = uniSafe;
      }
      var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 46, width = W - M * 2, lh = 14.5, y = M;
      doc.setFont(FONT, 'normal');
      doc.setFontSize(26); doc.setFont(FONT, 'bold');
      var tl = doc.splitTextToSize(safe(b.title), width); doc.text(tl, W / 2, H * 0.3, { align: 'center' });
      doc.setFontSize(14); doc.setFont(FONT, 'normal');
      doc.text(safe(b.author || ''), W / 2, H * 0.3 + tl.length * 30 + 16, { align: 'center' });
      doc.setFontSize(9); doc.text((b.src === 'ws' ? 'Public-domain text from Uzbek Wikisource' : b.src === 'wp' ? 'Text from Wikipedia, CC BY-SA 4.0 · wikipedia.org' : b.src === 'nr' ? 'Open-access article from Scientific Reports, CC BY 4.0 · nature.com' : 'Public-domain text from Project Gutenberg') + ' · Book Box', W / 2, H - 50, { align: 'center' });
      doc.addPage(); doc.setFontSize(11);
      var paras = pieces.join('').split(/\n{2,}/), i = 0;
      function newPage() { doc.addPage(); y = M; }
      function lines(arr, indent) {
        for (var k = 0; k < arr.length; k++) { if (y > H - M) newPage(); doc.text(arr[k], M + (indent || 0), y); y += lh; }
      }
      function step() {
        var stop = Math.min(paras.length, i + 220);
        for (; i < stop; i++) {
          var raw = paras[i].replace(/^\n+|\s+$/g, '');
          if (!raw.trim() || /^\s*\[(?:Illustration|Transcriber|Footnote)/i.test(raw)) continue;
          var ls = raw.split('\n').map(function (x) { return x.trim(); }).filter(Boolean), flat = ls.join(' ');
          if (!flat) continue;
          var clean = safe(flat.replace(/_/g, ''));
          var sect = /^§ /.test(flat);
          if (sect) clean = safe(flat.slice(2));
          var heading = sect || flat.length < 70 && (/^(chapter|book|part|volume|act|scene|canto|letter|section|preface|contents|prologue|epilogue|introduction)\b/i.test(flat) || (!/[a-z]/.test(flat) && /[A-Z]{3}/.test(flat)));
          if (heading) {
            var fresh = false;
            if (sect || /^(chapter|book|part|volume|act|canto)\b/i.test(flat) || y > H * 0.7) { if (y > M + 1) newPage(); fresh = true; } else y += 10;
            if (fresh) y += 36;
            doc.setFont(FONT, 'bold'); doc.setFontSize(13);
            var hl = doc.splitTextToSize(clean, width);
            if (y + hl.length * 17 > H - M) newPage();
            hl.forEach(function (t) { doc.text(t, W / 2, y, { align: 'center' }); y += 17; });
            doc.setFont(FONT, 'normal'); doc.setFontSize(11); y += 12;
            continue;
          }
          var verse = ls.length > 1 && ls.join('').length / ls.length < 46;
          if (verse) lines(ls.map(function (x) { return safe(x.replace(/_/g, '')); }), 12); else lines(doc.splitTextToSize(clean, width), 0);
          y += 6;
        }
        busy('Making the pages… ' + Math.round(i / Math.max(1, paras.length) * 100) + '%');
        if (i < paras.length) return setTimeout(step, 0);
        var n = doc.getNumberOfPages(); doc.setFontSize(9);
        for (var pg = 2; pg <= n; pg++) { doc.setPage(pg); doc.text(String(pg - 1), W / 2, H - 24, { align: 'center' }); }
        doc.setProperties({ title: b.title, author: b.author || '' });
        doc.save(String(b.title).replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).toLowerCase() + '.pdf');
        busy('Done · ' + n + ' pages. Your PDF is in your downloads.'); button.disabled = false; button.textContent = label;
      }
      step();
      });
    }).catch(function (e) { busy((e && e.message) || 'Could not make the PDF. Try again.'); button.disabled = false; button.textContent = label; });
  }

  /* select a word or passage in the text: vocabulary lookup + 4-color highlight toolbar (F37, F40) */
  var pop = null, popRange = null, popVocabBtn = null, popNoteInput = null, popOnHl = null;
  function hidePop() { if (pop) pop.style.display = 'none'; }
  function chunkOffsets(range) {
    var node = range.commonAncestorContainer;
    var elNode = node && (node.nodeType === 1 ? node : node.parentElement);
    var sec = elNode && elNode.closest('.lh-chunk');
    if (!sec) return null;
    var rStart = document.createRange(); rStart.selectNodeContents(sec); rStart.setEnd(range.startContainer, range.startOffset);
    var startOff = rStart.toString().length;
    var rEnd = document.createRange(); rEnd.selectNodeContents(sec); rEnd.setEnd(range.endContainer, range.endOffset);
    var endOff = rEnd.toString().length;
    return { chunk_off: Number(sec.getAttribute('data-off')) || 0, start_off: startOff, end_off: endOff };
  }
  function selectable(box, source, onHighlight) {
    popOnHl = onHighlight || null;
    if (!pop) {
      pop = el('div', 'lh-selpop');
      pop.addEventListener('pointerdown', function (e) { if (e.target !== popNoteInput) e.preventDefault(); });
      popVocabBtn = btn('lh-pill', '+ Vocab', function () {
        if (!popRange) return;
        V.showCard(String(popRange).trim(), V.sentenceAround(popRange), pop.getAttribute('data-source'));
        bumpReadingStat({ words_looked_up: 1 });
        hidePop(); window.getSelection().removeAllRanges();
      });
      popVocabBtn.style.background = '#FFFFFF'; popVocabBtn.style.color = '#003049';
      popNoteInput = el('input'); popNoteInput.type = 'text'; popNoteInput.placeholder = 'Optional note…';
      popNoteInput.setAttribute('aria-label', 'Optional highlight note');
      add(pop, popVocabBtn);
      HL_COLORS.forEach(function (c) {
        var sw = el('button', 'lh-swatch'); sw.type = 'button'; sw.style.background = c.hex;
        sw.setAttribute('aria-label', 'Highlight ' + c.name);
        sw.onclick = function () {
          if (!popRange || !popOnHl) return;
          var quote = String(popRange).replace(/\s+/g, ' ').trim().slice(0, 1000);
          var offs = chunkOffsets(popRange);
          if (quote && offs) {
            popOnHl(Object.assign({}, offs, { quote: quote, note: (popNoteInput.value || '').trim(), color: c.hex }));
          }
          popNoteInput.value = '';
          hidePop(); window.getSelection().removeAllRanges();
        };
        add(pop, sw);
      });
      add(pop, popNoteInput);
      document.body.appendChild(pop);
      document.addEventListener('selectionchange', function () { var s = window.getSelection(); if (!s || s.isCollapsed) hidePop(); });
      window.addEventListener('scroll', hidePop, { passive: true });
    }
    var check = function () {
      setTimeout(function () {
        if (document.activeElement === popNoteInput) return;
        var sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return;
        var r = sel.getRangeAt(0), word = String(r).trim();
        if (!box.contains(r.commonAncestorContainer) || !/[a-z]/i.test(word)) return hidePop();
        var wc = word.split(/\s+/).length;
        if (wc > 4 && !popOnHl) return hidePop();
        popVocabBtn.style.display = wc <= 4 ? '' : 'none';
        var showHl = !!popOnHl;
        popNoteInput.style.display = showHl ? '' : 'none';
        pop.querySelectorAll('.lh-swatch').forEach(function (s) { s.style.display = showHl ? '' : 'none'; });
        popRange = r.cloneRange();
        var rect = r.getBoundingClientRect();
        pop.setAttribute('data-source', source);
        pop.style.display = 'flex';
        pop.style.top = Math.min(window.innerHeight - 60, rect.bottom + 10) + 'px';
        pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, rect.left + rect.width / 2 - pop.offsetWidth / 2)) + 'px';
      }, 10);
    };
    box.addEventListener('pointerup', check);
    box.addEventListener('touchend', check);
    document.addEventListener('selectionchange', function () { clearTimeout(box._t); box._t = setTimeout(function () { if (box.isConnected) check(); }, 400); });
  }

  /* ---------------- Cheat sheets (F11) ---------------- */
  function mathEl(text, cls) {
    var m = document.createElement('ufq-math');
    if (cls) m.className = cls;
    m.setAttribute('text', text);
    if (!window.UfqMathBundle && U && typeof U.tex === 'function') m.textContent = U.tex(text);
    return m;
  }

  var GRAMMAR_SHEET = [
    {
      title: '1. Boundaries (Punctuation)',
      rules: [
        { name: 'Period (.) or Semicolon (;)', desc: 'Joins two complete independent clauses (IC + ; + IC). Never use a semicolon before a dependent clause.', ex: 'The telescope captured faint galaxies; astronomers spent months cataloging them.' },
        { name: 'Comma + FANBOYS (for, and, nor, but, or, yet, so)', desc: 'Joins two independent clauses (IC + , FANBOYS + IC). A comma alone between two ICs is a comma splice.', ex: 'The soil looked dry, yet the desert shrubs bloomed after dusk.' },
        { name: 'Colon (:)', desc: 'Must follow a complete independent clause. Introduces an explanation, list, or definition.', ex: 'The study revealed one clear trend: older trees stored more carbon than saplings.' },
        { name: 'Single Dash (—) vs. Pair of Dashes (— … —)', desc: 'A single dash after an IC adds emphasis/explanation. A pair of dashes (or commas) sets off nonessential information.', ex: 'Maya Lin—best known for the Vietnam Veterans Memorial—designed the library.' },
        { name: 'Conjunctive Adverbs (however, therefore, moreover)', desc: 'Use a semicolon or period before them and a comma after when linking two ICs: IC; however, IC.', ex: 'Early trials failed; however, a revised catalyst doubled the reaction yield.' }
      ]
    },
    {
      title: '2. Subject–Verb Agreement',
      rules: [
        { name: 'Ignore Prepositional & Nonessential Phrases', desc: 'Cross out phrases between the subject and verb ("of the paintings", "along with…") to match the true subject.', ex: 'A collection of rare manuscripts (was / were) donated to the archive. -> was' },
        { name: 'Indefinite Pronouns', desc: 'Each, every, everyone, anyone, no one, neither, and either are singular and take a singular verb.', ex: 'Neither of the proposed bus routes serves the eastern neighborhood.' },
        { name: 'Compound Subjects & "Neither…nor / Either…or"', desc: 'Subjects joined by "and" are plural. With "neither…nor" or "either…or", the verb agrees with the closer noun.', ex: 'Neither the curator nor the restorers were expecting the hidden sketch.' },
        { name: 'Inverted Sentences', desc: 'When a sentence starts with "There is/are" or a prepositional phrase, find the subject after the verb.', ex: 'Beneath the limestone floor lie three intact Roman mosaics.' }
      ]
    },
    {
      title: '3. Pronouns',
      rules: [
        { name: 'Pronoun–Antecedent Agreement', desc: 'Match singular nouns with singular pronouns (it/its) and plural nouns with plural pronouns (they/their).', ex: 'When a honeybee locates nectar, it performs a waggle dance to guide the hive.' },
        { name: 'Ambiguous Reference', desc: 'If a pronoun could refer to two different nouns, replace it with the specific noun.', ex: 'Unclear: Leo told Sam his essay won. -> Clear: Leo told Sam that Sam’s essay won.' },
        { name: 'Who vs. Whom & Possessives', desc: 'Use "who" for subjects (he/they) and "whom" for objects (him/them). "Its" = possessive; "it’s" = it is.', ex: 'The botanist whom the university honored discovered three alpine mosses.' }
      ]
    },
    {
      title: '4. Verb Tense & Form',
      rules: [
        { name: 'Finite Verb vs. Participle', desc: 'Every independent clause needs a main finite verb (e.g., "writes", "created"), not just an -ing or to-verb.', ex: 'Error: The mural depicting local history. -> Fix: The mural depicts local history.' },
        { name: 'Sequence & Consistency', desc: 'Keep tense consistent with the passage’s time frame unless a time marker shifts it.', ex: 'In 1928 Fleming noticed mold on a plate; by 1945 hospitals used penicillin widely.' },
        { name: 'Past Perfect (had + participle) & Conditionals', desc: 'Use "had + past participle" for an action completed before another past action. Match "if + had" with "would have".', ex: 'Had the crew checked the valve earlier, the pressure drop would not have occurred.' }
      ]
    },
    {
      title: '5. Modifiers',
      rules: [
        { name: 'Dangling Modifiers', desc: 'An opening descriptive phrase before a comma must describe the very first noun after the comma.', ex: 'Wrong: Exhausted from the hike, the cabin looked inviting. -> Right: Exhausted from the hike, the hikers welcomed the cabin.' },
        { name: 'Misplaced Modifiers', desc: 'Place modifiers directly next to the word they modify so the meaning is unambiguous.', ex: 'The chef served roasted beets only on weekends (not "only served roasted beets").' }
      ]
    },
    {
      title: '6. Transitions',
      rules: [
        { name: 'Addition / Continuation', desc: 'moreover, furthermore, in addition, similarly, likewise — adds a supporting or parallel point.', ex: 'The battery charges in ten minutes; moreover, it retains 95% capacity after 1,000 cycles.' },
        { name: 'Contrast / Concession', desc: 'however, nevertheless, conversely, on the other hand, still — signals an opposing idea.', ex: 'The novel sold poorly in 1920; nevertheless, critics later hailed it as a classic.' },
        { name: 'Cause & Effect', desc: 'therefore, consequently, thus, as a result, accordingly — shows a logical outcome.', ex: 'Rainfall fell 40% below average; consequently, reservoir levels hit a decade low.' },
        { name: 'Example / Specification', desc: 'for instance, specifically, in particular, indeed — narrows to a concrete illustration or emphasis.', ex: 'Several pollinators prefer night-blooming flora; specifically, sphinx moths target white petals.' }
      ]
    }
  ];

  var MATH_SHEET = [
    {
      title: 'On the SAT Reference Sheet (Provided)',
      badge: 'ref',
      badgeText: 'Provided on exam',
      rules: [
        { name: 'Circle Area & Circumference', desc: '$A = \\pi r^2 \\qquad C = 2\\pi r$' },
        { name: 'Rectangle & Triangle Area', desc: '$A_{\\text{rect}} = lw \\qquad A_{\\text{tri}} = \\frac{1}{2}bh$' },
        { name: 'Pythagorean Theorem', desc: '$c^2 = a^2 + b^2$ (for right triangles)' },
        { name: 'Special Right Triangles', desc: '$30^\\circ\\text{-}60^\\circ\\text{-}90^\\circ$: $x,\\; x\\sqrt{3},\\; 2x$ \\quad | \\quad $45^\\circ\\text{-}45^\\circ\\text{-}90^\\circ$: $x,\\; x,\\; x\\sqrt{2}$' },
        { name: 'Volumes', desc: 'Box: $V = lwh$ \\quad Cylinder: $V = \\pi r^2 h$ \\quad Cone: $V = \\frac{1}{3}\\pi r^2 h$ \\quad Pyramid: $V = \\frac{1}{3}lwh$ \\quad Sphere: $V = \\frac{4}{3}\\pi r^3$' },
        { name: 'Angles & Radians', desc: 'Circle = $360^\\circ = 2\\pi$ radians; Triangle angle sum = $180^\\circ$.' }
      ]
    },
    {
      title: 'Linear & Coordinate Geometry',
      badge: 'mem',
      badgeText: 'NOT on reference sheet',
      rules: [
        { name: 'Slope Formula', desc: '$m = \\frac{y_2 - y_1}{x_2 - x_1}$' },
        { name: 'Slope-Intercept & Point-Slope', desc: '$y = mx + b \\qquad y - y_1 = m(x - x_1)$' },
        { name: 'Parallel & Perpendicular Slopes', desc: 'Parallel: $m_1 = m_2$ \\quad Perpendicular: $m_1 \\cdot m_2 = -1$' },
        { name: 'Midpoint & Distance', desc: '$M = \\left(\\frac{x_1+x_2}{2},\\; \\frac{y_1+y_2}{2}\\right) \\qquad d = \\sqrt{(x_2-x_1)^2 + (y_2-y_1)^2}$' }
      ]
    },
    {
      title: 'Quadratics & Polynomials',
      badge: 'mem',
      badgeText: 'NOT on reference sheet',
      rules: [
        { name: 'Quadratic Formula', desc: '$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$ for $ax^2 + bx + c = 0$' },
        { name: 'Discriminant', desc: '$\\Delta = b^2 - 4ac$: $>0$ (2 real roots), $=0$ (1 real root), $<0$ (0 real roots)' },
        { name: 'Vertex Form & Axis of Symmetry', desc: '$y = a(x - h)^2 + k$ with vertex $(h, k)$ and $h = -\\frac{b}{2a}$' },
        { name: 'Sum & Product of Roots', desc: 'Sum $= -\\frac{b}{a}$ \\qquad Product $= \\frac{c}{a}$' },
        { name: 'Factoring Identities', desc: '$a^2 - b^2 = (a-b)(a+b) \\qquad (a \\pm b)^2 = a^2 \\pm 2ab + b^2$' }
      ]
    },
    {
      title: 'Circles & Geometry',
      badge: 'mem',
      badgeText: 'NOT on reference sheet',
      rules: [
        { name: 'Circle Equation', desc: '$(x - h)^2 + (y - k)^2 = r^2$ with center $(h, k)$ and radius $r$' },
        { name: 'Arc Length & Sector Area', desc: '$\\frac{\\text{arc}}{2\\pi r} = \\frac{\\text{sector}}{\\pi r^2} = \\frac{\\theta}{360^\\circ}$ (or $\\frac{\\theta}{2\\pi}$ in rad); $s = r\\theta$' },
        { name: 'Polygon Interior Angles', desc: 'Sum $= (n - 2)\\cdot 180^\\circ$' },
        { name: 'Inscribed Angle Theorem', desc: 'Inscribed angle $= \\frac{1}{2}$ central angle; angle in a semicircle $= 90^\\circ$.' }
      ]
    },
    {
      title: 'Exponents, Percents & Growth',
      badge: 'mem',
      badgeText: 'NOT on reference sheet',
      rules: [
        { name: 'Exponent Rules', desc: '$x^a x^b = x^{a+b}$, $\\frac{x^a}{x^b} = x^{a-b}$, $(x^a)^b = x^{ab}$, $x^{-a} = \\frac{1}{x^a}$, $x^{a/b} = \\sqrt[b]{x^a}$' },
        { name: 'Percent Change', desc: '$\\text{Percent Change} = \\frac{\\text{New} - \\text{Old}}{\\text{Old}} \\times 100\\%$' },
        { name: 'Exponential Growth / Decay', desc: '$y = a(1 \\pm r)^t$ ($a$ = initial value, $r$ = rate, $t$ = time)' }
      ]
    },
    {
      title: 'Trigonometry & Statistics',
      badge: 'mem',
      badgeText: 'NOT on reference sheet',
      rules: [
        { name: 'SOH-CAH-TOA', desc: '$\\sin\\theta = \\frac{\\text{opp}}{\\text{hyp}},\\; \\cos\\theta = \\frac{\\text{adj}}{\\text{hyp}},\\; \\tan\\theta = \\frac{\\text{opp}}{\\text{adj}}$' },
        { name: 'Cofunction & Pythagorean Identity', desc: '$\\sin(x) = \\cos(90^\\circ - x) \\qquad \\sin^2\\theta + \\cos^2\\theta = 1$' },
        { name: 'Mean, Median, Spread', desc: '$\\text{Mean} = \\frac{\\text{sum}}{n}$; Median resists outliers; SD measures spread around the mean.' }
      ]
    }
  ];

  function exportCheatSheetPdf(which, button, status) {
    if (button.disabled) return;
    var label = button.textContent;
    button.disabled = true;
    status.textContent = 'Preparing PDF…';
    Promise.all([loadPdfLib(), loadPdfFonts()]).then(function (got) {
      var JS = window.jspdf.jsPDF;
      var doc = new JS({ unit: 'pt', format: 'letter' });
      var fonts = got[1], FONT = 'times', safe = pdfSafe;
      if (fonts) {
        doc.addFileToVFS('PTSerif-Regular.ttf', fonts[0]); doc.addFont('PTSerif-Regular.ttf', 'PTSerif', 'normal');
        doc.addFileToVFS('PTSerif-Bold.ttf', fonts[1]); doc.addFont('PTSerif-Bold.ttf', 'PTSerif', 'bold');
        FONT = 'PTSerif'; safe = uniSafe;
      }
      var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 46, width = W - M * 2, y = M;
      var isMath = which === 'math';
      var dataList = isMath ? MATH_SHEET : GRAMMAR_SHEET;
      doc.setFont(FONT, 'bold'); doc.setFontSize(20);
      doc.text(safe(isMath ? 'SAT Math Formulas & Facts Cheat Sheet' : 'SAT R&W Grammar Cheat Sheet'), M, y);
      y += 20;
      doc.setFont(FONT, 'normal'); doc.setFontSize(9.5);
      doc.text(safe('Ufq Learning Hub · Quick Reference'), M, y);
      y += 22;
      function need(h) { if (y + h > H - M) { doc.addPage(); y = M; } }
      dataList.forEach(function (sec) {
        need(48);
        doc.setFont(FONT, 'bold'); doc.setFontSize(13);
        var secTitle = sec.title + (sec.badgeText ? ' [' + sec.badgeText + ']' : '');
        doc.text(safe(secTitle), M, y);
        y += 18;
        sec.rules.forEach(function (r) {
          var body = isMath ? U.tex(r.desc) : r.desc + (r.ex ? ' Example: ' + r.ex : '');
          doc.setFont(FONT, 'bold'); doc.setFontSize(10.5);
          var nl = doc.splitTextToSize(safe(r.name), width);
          doc.setFont(FONT, 'normal'); doc.setFontSize(10);
          var bl = doc.splitTextToSize(safe(body), width - 10);
          need(nl.length * 13 + bl.length * 13 + 10);
          doc.setFont(FONT, 'bold'); doc.setFontSize(10.5);
          nl.forEach(function (line) { doc.text(line, M, y); y += 13; });
          doc.setFont(FONT, 'normal'); doc.setFontSize(10);
          bl.forEach(function (line) { doc.text(line, M + 10, y); y += 13; });
          y += 7;
        });
        y += 8;
      });
      doc.save(isMath ? 'ufq-sat-math-cheatsheet.pdf' : 'ufq-sat-grammar-cheatsheet.pdf');
      status.textContent = 'PDF downloaded.';
      button.disabled = false; button.textContent = label;
    }).catch(function (e) {
      status.textContent = (e && e.message) || 'Could not generate PDF.';
      button.disabled = false; button.textContent = label;
    });
  }

  function cheatSheets(tab) {
    var active = tab === 'math' ? 'math' : 'grammar';
    var wrap = panel('books', { back: '', backLabel: '← All sections', links: ['english', 'math'], kicker: 'Quick reference · Print or PDF', title: 'Cheat', em: 'sheets.' });
    var bar = el('div', 'lh-cs-tabs');
    var tabs = el('div', 'lh-btabs');
    var gBtn = btn('lh-tab' + (active === 'grammar' ? ' on' : ''), 'R&W Grammar', function () { go('cheatsheets/grammar'); });
    var mBtn = btn('lh-tab' + (active === 'math' ? ' on' : ''), 'Math Formulas & Facts', function () { go('cheatsheets/math'); });
    add(tabs, gBtn, mBtn);
    var status = el('span', 'lh-bstatus');
    var printBtn = btn('lh-pill', 'Print', function () { window.print(); });
    var pdfBtn = btn('btn navy', 'Download PDF', function () { exportCheatSheetPdf(active, pdfBtn, status); });
    add(bar, tabs, el('span', 'lh-sp'), printBtn, pdfBtn);
    add(wrap, bar, status);

    var grid = el('div', 'lh-cs-grid');
    var list = active === 'math' ? MATH_SHEET : GRAMMAR_SHEET;
    list.forEach(function (sec) {
      var card = el('section', 'lh-cs-card sr fly');
      if (sec.badgeText) add(card, el('span', 'lh-cs-badge' + (sec.badge === 'ref' ? ' ref' : ''), sec.badgeText));
      add(card, el('h3', 'srf', sec.title));
      sec.rules.forEach(function (r) {
        var row = el('div', 'lh-cs-rule');
        add(row, el('b', '', r.name));
        if (active === 'math') add(row, mathEl(r.desc));
        else {
          add(row, el('span', '', r.desc));
          if (r.ex) add(row, el('span', 'lh-cs-ex', r.ex));
        }
        add(card, row);
      });
      add(grid, card);
    });
    add(wrap, grid);
    return wrap;
  }

  /* ---------------- Formula flashcards (F12) ---------------- */
  var FORMULAS = [
    /* Algebra (15) */
    { id: 'alg-slope', cat: 'Algebra', name: 'Slope between two points', tex: '$m = \\frac{y_2 - y_1}{x_2 - x_1}$', note: 'Rise over run; undefined for vertical lines.' },
    { id: 'alg-slope-int', cat: 'Algebra', name: 'Slope-intercept form', tex: '$y = mx + b$', note: '$m$ = slope, $b$ = y-intercept $(0, b)$.' },
    { id: 'alg-point-slope', cat: 'Algebra', name: 'Point-slope form', tex: '$y - y_1 = m(x - x_1)$', note: 'Fastest way to write a line from a point and slope.' },
    { id: 'alg-std-slope', cat: 'Algebra', name: 'Slope of standard form Ax + By = C', tex: '$m = -\\frac{A}{B}$', note: 'y-intercept is $C/B$; x-intercept is $C/A$.' },
    { id: 'alg-parallel', cat: 'Algebra', name: 'Parallel lines condition', tex: '$m_1 = m_2$', note: 'Same slope, different y-intercepts -> no solution.' },
    { id: 'alg-perp', cat: 'Algebra', name: 'Perpendicular lines condition', tex: '$m_1 \\cdot m_2 = -1$', note: 'Negative reciprocal slopes ($m_2 = -1/m_1$).' },
    { id: 'alg-inf-sol', cat: 'Algebra', name: 'Linear system: infinitely many solutions', tex: '$\\frac{a_1}{a_2} = \\frac{b_1}{b_2} = \\frac{c_1}{c_2}$', note: 'Equations are identical multiples (same line).' },
    { id: 'alg-no-sol', cat: 'Algebra', name: 'Linear system: no solution', tex: '$\\frac{a_1}{a_2} = \\frac{b_1}{b_2} \\neq \\frac{c_1}{c_2}$', note: 'Parallel lines: same slope, different constants.' },
    { id: 'alg-midpoint', cat: 'Algebra', name: 'Midpoint formula', tex: '$M = \\left(\\frac{x_1 + x_2}{2},\\; \\frac{y_1 + y_2}{2}\\right)$', note: 'Average of x-coordinates and y-coordinates.' },
    { id: 'alg-distance', cat: 'Algebra', name: 'Distance formula', tex: '$d = \\sqrt{(x_2 - x_1)^2 + (y_2 - y_1)^2}$', note: 'Pythagorean theorem on the coordinate plane.' },
    { id: 'alg-abs-eq', cat: 'Algebra', name: 'Absolute value equation |x - a| = b', tex: '$x - a = b \\quad\\text{or}\\quad x - a = -b$', note: 'Requires $b \\ge 0$; if $b < 0$, no real solution.' },
    { id: 'alg-abs-dist', cat: 'Algebra', name: 'Absolute value as distance', tex: '$|x - m| \\le d \\iff m - d \\le x \\le m + d$', note: '$m$ is the midpoint/target, $d$ is the tolerance.' },
    { id: 'alg-ineq-flip', cat: 'Algebra', name: 'Inequality sign flip rule', tex: '$a < b \\implies -a > -b$', note: 'Multiplying or dividing by a negative reverses the sign.' },
    { id: 'alg-x-int', cat: 'Algebra', name: 'Finding x-intercept and y-intercept', tex: '$x\\text{-int}: y = 0 \\qquad y\\text{-int}: x = 0$', note: 'Set the other variable to zero.' },
    { id: 'alg-rate', cat: 'Algebra', name: 'Average rate of change', tex: '$\\frac{f(b) - f(a)}{b - a}$', note: 'Slope of the secant line between $x=a$ and $x=b$.' },

    /* Advanced Math (18) */
    { id: 'adv-quad', cat: 'Advanced Math', name: 'Quadratic formula', tex: '$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$', note: 'Solves $ax^2 + bx + c = 0$.' },
    { id: 'adv-disc', cat: 'Advanced Math', name: 'Discriminant (number of real roots)', tex: '$\\Delta = b^2 - 4ac$', note: '$>0$: 2 real; $=0$: 1 real; $<0$: 0 real.' },
    { id: 'adv-vertex-form', cat: 'Advanced Math', name: 'Vertex form of a parabola', tex: '$y = a(x - h)^2 + k$', note: 'Vertex is $(h, k)$; opens up if $a > 0$, down if $a < 0$.' },
    { id: 'adv-vertex-h', cat: 'Advanced Math', name: 'Axis of symmetry / vertex x-coord', tex: '$h = -\\frac{b}{2a}$', note: 'Also equals midpoint of the two roots $\\frac{r_1 + r_2}{2}$.' },
    { id: 'adv-root-sum', cat: 'Advanced Math', name: 'Sum of roots of ax² + bx + c = 0', tex: '$r_1 + r_2 = -\\frac{b}{a}$', note: 'High-yield SAT shortcut — no need to solve for roots!' },
    { id: 'adv-root-prod', cat: 'Advanced Math', name: 'Product of roots of ax² + bx + c = 0', tex: '$r_1 \\cdot r_2 = \\frac{c}{a}$', note: 'Works even when roots are irrational or complex.' },
    { id: 'adv-factored', cat: 'Advanced Math', name: 'Factored form of a quadratic', tex: '$y = a(x - r_1)(x - r_2)$', note: '$r_1, r_2$ are the x-intercepts.' },
    { id: 'adv-diff-sq', cat: 'Advanced Math', name: 'Difference of squares', tex: '$a^2 - b^2 = (a - b)(a + b)$', note: 'Frequently tested in disguised algebraic expressions.' },
    { id: 'adv-sq-sum', cat: 'Advanced Math', name: 'Square of a binomial', tex: '$(a \\pm b)^2 = a^2 \\pm 2ab + b^2$', note: 'Never forget the middle $2ab$ term!' },
    { id: 'adv-exp-prod', cat: 'Advanced Math', name: 'Exponent product & quotient rules', tex: '$x^a \\cdot x^b = x^{a+b}, \\qquad \\frac{x^a}{x^b} = x^{a-b}$', note: 'Bases must be identical.' },
    { id: 'adv-exp-pow', cat: 'Advanced Math', name: 'Power of a power rule', tex: '$(x^a)^b = x^{ab}$', note: 'Multiply exponents when raising a power to a power.' },
    { id: 'adv-exp-neg', cat: 'Advanced Math', name: 'Negative & zero exponents', tex: '$x^{-n} = \\frac{1}{x^n}, \\qquad x^0 = 1\\; (x \\neq 0)$', note: 'Negative exponent flips the base to the denominator.' },
    { id: 'adv-exp-frac', cat: 'Advanced Math', name: 'Fractional exponent to radical', tex: '$x^{a/b} = \\sqrt[b]{x^a} = (\\sqrt[b]{x})^a$', note: 'Denominator is the root index; numerator is the power.' },
    { id: 'adv-exp-growth', cat: 'Advanced Math', name: 'Exponential growth / decay', tex: '$y = a(1 \\pm r)^t$', note: '$a$ = initial value, $r$ = rate per period, $t$ = periods.' },
    { id: 'adv-half-life', cat: 'Advanced Math', name: 'Doubling / half-life formula', tex: '$y = a \\cdot b^{t/k}$', note: 'Multiplies by $b$ ($2$ or $1/2$) every $k$ units of time.' },
    { id: 'adv-rem-thm', cat: 'Advanced Math', name: 'Polynomial Remainder Theorem', tex: '$P(x) \\div (x - c) \\implies \\text{Remainder} = P(c)$', note: 'If $P(c) = 0$, then $(x - c)$ is a factor.' },
    { id: 'adv-even-odd', cat: 'Advanced Math', name: 'Even and odd functions', tex: '$\\text{Even: } f(-x)=f(x) \\quad \\text{Odd: } f(-x)=-f(x)$', note: 'Even = y-axis symmetry; Odd = origin symmetry.' },
    { id: 'adv-shift', cat: 'Advanced Math', name: 'Function transformations', tex: '$y = f(x - h) + k$', note: 'Shifts right by $h$ and up by $k$.' },

    /* Problem-Solving & Data (12) */
    { id: 'psd-pct-chg', cat: 'Problem-Solving & Data', name: 'Percent change', tex: '$\\frac{\\text{New} - \\text{Old}}{\\text{Old}} \\times 100\\%$', note: 'Always divide by the ORIGINAL (Old) value.' },
    { id: 'psd-pct-mult', cat: 'Problem-Solving & Data', name: 'Percent increase / decrease multiplier', tex: '$\\text{New} = \\text{Old} \\cdot (1 \\pm p)$', note: '+20% -> $\\times 1.20$; -15% -> $\\times 0.85$.' },
    { id: 'psd-compound', cat: 'Problem-Solving & Data', name: 'Compound interest', tex: '$A = P\\left(1 + \\frac{r}{n}\\right)^{nt}$', note: '$n$ = compounding periods per year.' },
    { id: 'psd-mean', cat: 'Problem-Solving & Data', name: 'Arithmetic mean (average)', tex: '$\\bar{x} = \\frac{\\text{Sum of values}}{n}$', note: '$\\text{Sum} = \\text{Mean} \\times n$ is key for weighted averages.' },
    { id: 'psd-median', cat: 'Problem-Solving & Data', name: 'Median position', tex: '$\\text{Position} = \\frac{n + 1}{2}$', note: 'Median is resistant to extreme outliers; mean is pulled.' },
    { id: 'psd-sd', cat: 'Problem-Solving & Data', name: 'Standard deviation (SD) concept', tex: '$\\text{SD} \\propto \\text{spread from mean}$', note: 'Adding a constant $c$ keeps SD unchanged; multiplying by $k$ multiplies SD by $|k|$.' },
    { id: 'psd-prob', cat: 'Problem-Solving & Data', name: 'Basic & conditional probability', tex: '$P(A\\mid B) = \\frac{P(A \\cap B)}{P(B)}$', note: 'In two-way tables, "given B" restricts the denominator to row/col B.' },
    { id: 'psd-direct', cat: 'Problem-Solving & Data', name: 'Direct & inverse variation', tex: '$\\text{Direct: } y = kx \\qquad \\text{Inverse: } y = \\frac{k}{x}$', note: 'In inverse variation, $x \\cdot y = k$ is constant.' },
    { id: 'psd-speed', cat: 'Problem-Solving & Data', name: 'Distance, rate, time', tex: '$d = r \\cdot t \\qquad \\bar{r} = \\frac{\\text{Total } d}{\\text{Total } t}$', note: 'Average speed is total distance over total time, not mean of speeds.' },
    { id: 'psd-density', cat: 'Problem-Solving & Data', name: 'Density formula', tex: '$D = \\frac{m}{V}$', note: 'Mass divided by volume (or population divided by area).' },
    { id: 'psd-moe', cat: 'Problem-Solving & Data', name: 'Margin of error vs. sample size', tex: '$\\text{Larger } n \\implies \\text{Smaller MOE}$', note: 'Random sampling allows generalizing to the population; random assignment allows causation.' },
    { id: 'psd-r2', cat: 'Problem-Solving & Data', name: 'Line of best fit residual', tex: '$\\text{Residual} = y_{\\text{actual}} - y_{\\text{predicted}}$', note: 'Positive residual means the actual point is above the line.' },

    /* Geometry & Trig (15) */
    { id: 'geo-circle-eq', cat: 'Geometry & Trig', name: 'Circle equation in the xy-plane', tex: '$(x - h)^2 + (y - k)^2 = r^2$', note: 'Center $(h, k)$, radius $r$. Complete the square if in general form.' },
    { id: 'geo-arc', cat: 'Geometry & Trig', name: 'Arc length (degrees & radians)', tex: '$L = \\frac{\\theta}{360^\\circ}(2\\pi r) = r\\theta_{\\text{rad}}$', note: 'Proportion of the circumference.' },
    { id: 'geo-sector', cat: 'Geometry & Trig', name: 'Sector area (degrees & radians)', tex: '$A = \\frac{\\theta}{360^\\circ}(\\pi r^2) = \\frac{1}{2}r^2\\theta_{\\text{rad}}$', note: 'Proportion of the circle’s area.' },
    { id: 'geo-deg-rad', cat: 'Geometry & Trig', name: 'Degrees <-> Radians conversion', tex: '$\\pi\\text{ rad} = 180^\\circ$', note: 'Multiply by $\\frac{\\pi}{180}$ for rad, $\\frac{180}{\\pi}$ for deg.' },
    { id: 'geo-poly', cat: 'Geometry & Trig', name: 'Sum of interior angles of n-gon', tex: '$S = (n - 2) \\cdot 180^\\circ$', note: 'Each interior angle of a regular n-gon is $\\frac{(n-2)180^\\circ}{n}$.' },
    { id: 'geo-ext', cat: 'Geometry & Trig', name: 'Sum of exterior angles of any polygon', tex: '$\\sum \\text{ext} = 360^\\circ$', note: 'Always $360^\\circ$ regardless of number of sides.' },
    { id: 'geo-tri-ineq', cat: 'Geometry & Trig', name: 'Triangle Inequality Theorem', tex: '$|a - b| < c < a + b$', note: 'Third side must be strictly between difference and sum.' },
    { id: 'geo-sim', cat: 'Geometry & Trig', name: 'Similar figures: length, area, volume', tex: '$\\text{Scale } k \\implies \\text{Area } k^2,\\; \\text{Volume } k^3$', note: 'If sides double ($k=2$), area is $4\\times$ and volume is $8\\times$.' },
    { id: 'geo-eq-tri', cat: 'Geometry & Trig', name: 'Equilateral triangle area', tex: '$A = \\frac{s^2\\sqrt{3}}{4}$', note: 'Height is $\\frac{s\\sqrt{3}}{2}$.' },
    { id: 'geo-inscribed', cat: 'Geometry & Trig', name: 'Inscribed vs. central angle', tex: '$\\theta_{\\text{inscribed}} = \\frac{1}{2}\\theta_{\\text{central}}$', note: 'Any angle inscribed in a semicircle is $90^\\circ$.' },
    { id: 'geo-sohcahtoa', cat: 'Geometry & Trig', name: 'Right-triangle trig (SOH-CAH-TOA)', tex: '$\\sin\\theta=\\frac{O}{H},\\; \\cos\\theta=\\frac{A}{H},\\; \\tan\\theta=\\frac{O}{A}$', note: 'Also $\\tan\\theta = \\frac{\\sin\\theta}{\\cos\\theta}$.' },
    { id: 'geo-cofunc', cat: 'Geometry & Trig', name: 'Complementary angle trig identity', tex: '$\\sin(x) = \\cos(90^\\circ - x)$', note: 'In radians: $\\sin(x) = \\cos\\left(\\frac{\\pi}{2} - x\\right)$.' },
    { id: 'geo-pyth-trig', cat: 'Geometry & Trig', name: 'Pythagorean trig identity', tex: '$\\sin^2\\theta + \\cos^2\\theta = 1$', note: 'True for every angle $\\theta$.' },
    { id: 'geo-sa-cyl', cat: 'Geometry & Trig', name: 'Surface area of cylinder & sphere', tex: '$\\text{Cyl: } 2\\pi r^2 + 2\\pi r h \\quad \\text{Sph: } 4\\pi r^2$', note: 'Not on the SAT reference sheet!' },
    { id: 'geo-sa-cube', cat: 'Geometry & Trig', name: 'Surface area of rectangular prism', tex: '$\\text{SA} = 2(lw + lh + wh)$', note: 'For a cube of side $s$: $\\text{SA} = 6s^2$, diagonal $= s\\sqrt{3}$.' }
  ];

  function fkey() { return 'ufq_formula_boxes_' + ((U && U.user && U.user()) ? (U.user().id || '') : ''); }
  function readFormulaBoxes() { try { return JSON.parse(localStorage.getItem(fkey()) || '{}') || {}; } catch (e) { return {}; } }
  function writeFormulaBoxes(map) { try { localStorage.setItem(fkey(), JSON.stringify(map)); } catch (e) { /* storage full */ } }
  function formulaDueCount() {
    if (!V || typeof V.boxDue !== 'function') return 0;
    return V.boxDue(readFormulaBoxes()).length;
  }

  function formulaFlipCard(f) {
    var b = btn('lh-flip', null);
    var inner = el('span', 'lh-inner'), front = el('span', 'lh-face'), back = el('span', 'lh-face back');
    add(front, el('span', 'cap', f.cat), el('span', 'srf lh-word small', f.name), el('small', '', 'Recall the formula, then tap to flip'));
    front.querySelector('.lh-word').style.color = '#003049';
    add(back, el('span', 'cap', f.name), mathEl(f.tex, 'lh-fmath'), f.note ? el('small', '', f.note) : null);
    add(inner, front, back); add(b, inner);
    b.setAttribute('aria-pressed', 'false');
    b.onclick = function () { b.setAttribute('aria-pressed', b.classList.toggle('f') ? 'true' : 'false'); };
    return b;
  }

  function studyFormulas(box, list, finish) {
    var i = 0, queue = list.slice(), knownCount = 0;
    function show() {
      box.textContent = '';
      if (i >= queue.length) {
        var end = el('div', 'lh-empty');
        add(end, el('h2', 'srf', 'Formula session complete.'), el('p', '', count(list.length, 'formula') + ' studied, ' + knownCount + ' marked as known.'), btn('btn navy', 'Back to formulas', finish));
        add(box, end); return;
      }
      var f = queue[i], busy = false;
      var top = el('div', 'lh-deckbar'), bar = el('span', 'lh-meter'), fill = el('i');
      fill.style.width = Math.round(i / queue.length * 100) + '%'; add(bar, fill);
      add(top, el('span', 'cap', (i + 1) + ' of ' + queue.length), bar, btn('lh-mini', 'Close', finish));
      var deck = el('div', 'lh-deck'), card = formulaFlipCard(f); add(deck, card);
      var acts = el('div', 'lh-acts');
      var answer = function (knew) {
        if (busy) return; busy = true;
        var map = readFormulaBoxes();
        map[f.id] = V.boxGrade(map, f.id, knew, { id: f.id });
        writeFormulaBoxes(map);
        if (knew) knownCount++;
        if (!knew && !f.again) queue.push(Object.assign({}, f, { again: true }));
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

  function formulasPage(catParam) {
    var activeCat = catParam || 'All';
    var cats = ['All', 'Algebra', 'Advanced Math', 'Problem-Solving & Data', 'Geometry & Trig'];
    var wrap = panel('vocab', { back: '', backLabel: '← All sections', links: ['math', 'cheatsheets'], kicker: 'SAT Math · Spaced repetition', title: 'Formula', em: 'flashcards.' });
    var map = readFormulaBoxes();
    var learned = FORMULAS.filter(function (f) { return map[f.id] && map[f.id].box > 0; }).length;
    var dueList = V.boxDue(map).map(function (r) { return FORMULAS.filter(function (f) { return f.id === r.id; })[0]; }).filter(Boolean);

    var hero = el('div', 'vh-hero sr fly');
    var left = el('div');
    add(left, el('span', 'cap', 'Your formula mastery'), el('b', 'srf', String(learned)), el('span', '', 'of ' + FORMULAS.length + ' formulas in review boxes'));
    add(hero, left, ring(learned / FORMULAS.length));

    var catBar = el('div', 'lh-fcat');
    cats.forEach(function (c) {
      var chip = btn('lh-chip', c, function () { go(c === 'All' ? 'formulas' : 'formulas/' + encodeURIComponent(c)); });
      if (c === activeCat) { chip.style.background = '#003049'; chip.style.color = '#FFFFFF'; }
      add(catBar, chip);
    });

    var filtered = activeCat === 'All' ? FORMULAS : FORMULAS.filter(function (f) { return f.cat === activeCat; });
    var studyBox = el('div', 'lh-study'), listBox = el('div'), acts = el('div', 'lh-acts');
    var startAll = btn('btn navy', 'Study ' + count(filtered.length, 'formula') + ' →', function () {
      acts.hidden = true; catBar.hidden = true; listBox.hidden = true;
      studyFormulas(studyBox, filtered, function () { render(); });
    });
    add(acts, startAll);
    if (dueList.length) {
      add(acts, btn('btn', 'Review ' + count(dueList.length, 'due formula') + ' →', function () {
        acts.hidden = true; catBar.hidden = true; listBox.hidden = true;
        studyFormulas(studyBox, dueList, function () { render(); });
      }));
    }

    var grid = el('div', 'lh-words');
    filtered.forEach(function (f) {
      var boxNum = (map[f.id] && map[f.id].box) || 0;
      var item = el('div', 'lh-wordrow sr fly');
      add(item, el('span', 'cap', f.cat + (boxNum ? ' · Box ' + boxNum : '')), el('b', 'srf', f.name), mathEl(f.tex), f.note ? el('small', '', f.note) : null);
      add(grid, item);
    });
    add(listBox, grid);
    add(wrap, hero, catBar, acts, studyBox, listBox);
    return wrap;
  }

  /* ---------------- moving between views ---------------- */
  var FILL = { english: english, math: math, vocab: vocab, books: books };
  function section(key) {
    if (key === 'cheatsheets') return cheatSheets('grammar');
    if (key === 'formulas') return formulasPage('All');
    var s = SECTIONS[key];
    var p = panel(key, { back: '', backLabel: '← All sections', links: ORDER.filter(function (k) { return k !== key; }), kicker: s.kicker, title: s.name, em: s.tail });
    FILL[key](p);
    return p;
  }
  function view(hash) {
    var parts = hash.split('/'), node = null;
    if (!hash) node = hub();
    else if (SECTIONS[parts[0]] && parts.length === 1) node = section(parts[0]);
    else if (parts[0] === 'cheatsheets') node = cheatSheets(parts[1]);
    else if (parts[0] === 'formulas') node = formulasPage(parts[1] ? decodeURIComponent(parts[1]) : 'All');
    else if (parts[0] === 'english' || parts[0] === 'math') node = topic(parts[0], parts[1], parts[2]);
    else if (parts[0] === 'vocab') node = vocabPage(parts[1], parts[2]);
    else if (parts[0] === 'books') {
      var isRead = parts.length > 2 && parts[parts.length - 1] === 'read';
      var bRef = isRead ? parts.slice(1, -1).join('/') : parts.slice(1).join('/');
      node = book(bRef, isRead ? 'read' : '');
    }
    else if (parts[0] === 'articles') node = section('books');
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
