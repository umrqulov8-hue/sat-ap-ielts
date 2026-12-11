/* Admin -> Checkpoints: put a question at a moment in a video; the Learning Hub player pauses there.
   Table: video_checkpoints (video_id, at_seconds, custom_q {prompt, choices[], answer, explanation}). */
(function () {
  'use strict';
  var U = null, host = null;
  var videos = null, checkpoints = {}, pick = '', err = '', draftErr = '';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function stamp(sec) { sec = Math.max(0, Number(sec) || 0); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }
  function parseTime(text) {
    var t = String(text || '').trim();
    var m = t.match(/^(\d{1,3}):([0-5]?\d)$/);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    if (/^\d{1,5}$/.test(t)) return Number(t);
    return null;
  }
  function log(text) { if (U && typeof U.adminLog === 'function') U.adminLog(text, 'Content'); }
  function isMissing(e) { return /PGRST202|PGRST205|42P01|404|does not exist|schema cache/i.test(String((e && e.message) || e || '')); }

  function loadVideos() {
    U.rest('/rest/v1/videos?select=id,title,order_index&order=order_index.asc&limit=500', { keepCache: true })
      .then(function (rows) { videos = Array.isArray(rows) ? rows : []; if (!pick && videos[0]) pick = videos[0].id; loadCheckpoints(); render(); })
      .catch(function () { videos = false; render(); });
  }
  function loadCheckpoints() {
    if (!pick) return;
    var id = pick;
    U.rest('/rest/v1/video_checkpoints?select=id,at_seconds,custom_q,question_id&video_id=eq.' + encodeURIComponent(id) + '&order=at_seconds.asc')
      .then(function (rows) { checkpoints[id] = Array.isArray(rows) ? rows : []; err = ''; render(); })
      .catch(function (e) { checkpoints[id] = []; err = isMissing(e) ? 'missing' : 'failed'; render(); });
  }

  /* keep what the admin typed when a validation error re-draws the form */
  function show() {
    var snap = {};
    Array.prototype.forEach.call(host.querySelectorAll('#cp-form [name]'), function (i) { if (i.value !== i.defaultValue) snap[i.name] = i.value; });
    render();
    Array.prototype.forEach.call(host.querySelectorAll('#cp-form [name]'), function (i) { if (i.name in snap) i.value = snap[i.name]; });
  }

  function add(form) {
    var at = parseTime(form.t.value);
    var prompt = form.q.value.trim();
    var choices = [form.a.value, form.b.value, form.c.value, form.d.value].map(function (x) { return x.trim(); }).filter(Boolean);
    var right = Number(form.r.value);
    if (at === null) { draftErr = 'Time looks like 1:30 or 90.'; return show(); }
    if (prompt.length < 5) { draftErr = 'Write the question.'; return show(); }
    if (choices.length < 2) { draftErr = 'Give at least two choices.'; return show(); }
    if (!(right >= 0 && right < choices.length)) { draftErr = 'Pick which choice is right (it must be one you filled in).'; return show(); }
    draftErr = '';
    var custom = { prompt: prompt, choices: choices, answer: right, explanation: form.e.value.trim() };
    U.rest('/rest/v1/video_checkpoints', {
      method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ video_id: pick, at_seconds: at, custom_q: custom })
    }).then(function () {
      var v = (videos || []).filter(function (x) { return x.id === pick; })[0];
      log('added a checkpoint at ' + stamp(at) + ' to video "' + (v ? v.title : pick) + '"');
      if (U.toast) U.toast('Checkpoint added.', 'ok');
      loadCheckpoints();
    }).catch(function (e) { draftErr = isMissing(e) ? 'Run the v4 wave 4 SQL first.' : ((e && e.message) || 'Could not save.'); show(); });
  }
  function remove(id, at) {
    U.rest('/rest/v1/video_checkpoints?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
      .then(function () { log('removed the checkpoint at ' + stamp(at)); loadCheckpoints(); })
      .catch(function () { if (U.toast) U.toast('Could not remove it.'); });
  }

  var INP = 'width:100%;min-height:38px;padding:8px 12px;border-radius:10px;border:1px solid rgba(0,48,73,.2);font:14px Inter Tight,sans-serif;box-sizing:border-box';
  function render() {
    if (!host) return;
    if (videos === null) { host.innerHTML = '<p style="color:rgba(0,48,73,.65)">Loading videos…</p>'; return; }
    if (videos === false) { host.innerHTML = '<p style="color:#780000">Could not load the videos.</p>'; return; }
    if (!videos.length) { host.innerHTML = '<p style="color:rgba(0,48,73,.65)">No videos yet. Add videos first (Videos tab).</p>'; return; }
    var list = checkpoints[pick] || [];
    var opts = videos.map(function (v) { return '<option value="' + esc(v.id) + '"' + (v.id === pick ? ' selected' : '') + '>' + esc(v.title) + '</option>'; }).join('');
    var rows = list.map(function (c) {
      var q = c.custom_q || {};
      return '<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:14px;background:#F4F6F8">' +
        '<div><b>' + stamp(c.at_seconds) + '</b> · ' + esc(q.prompt || (c.question_id ? 'Question from the bank' : 'Checkpoint')) +
        (Array.isArray(q.choices) ? '<div style="font-size:12.5px;color:rgba(0,48,73,.65);margin-top:4px">' + q.choices.map(function (x, i) { return (i === q.answer ? '✓ ' : '') + esc(x); }).join(' · ') + '</div>' : '') + '</div>' +
        '<button type="button" data-del="' + esc(c.id) + '" data-at="' + esc(c.at_seconds) + '" style="flex:none;min-height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(193,18,31,.35);background:transparent;color:#C1121F;font:600 12.5px Inter Tight,sans-serif;cursor:pointer">Remove</button></div>';
    }).join('');
    var warn = err === 'missing' ? '<p style="margin:0;padding:12px 14px;border-radius:12px;background:#F6DDB0;color:#780000;font-size:13.5px">Run supabase/migrations/20261218_v4_wave4.sql in the Supabase SQL Editor to turn checkpoints on.</p>'
      : err === 'failed' ? '<p style="margin:0;color:#780000;font-size:13.5px">Could not load checkpoints.</p>' : '';
    host.innerHTML = '<div style="display:flex;flex-direction:column;gap:14px;max-width:760px">' +
      '<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600">Video<select id="cp-video" style="' + INP + '">' + opts + '</select></label>' + warn +
      '<div style="display:flex;flex-direction:column;gap:8px">' + (rows || '<p style="margin:0;color:rgba(0,48,73,.65);font-size:14px">No checkpoints on this video yet.</p>') + '</div>' +
      '<form id="cp-form" style="display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:16px;box-shadow:inset 0 0 0 1px rgba(0,48,73,.14)">' +
      '<b>Add a checkpoint</b>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap"><label style="flex:0 0 120px;font-size:13px;font-weight:600">Time<input name="t" placeholder="1:30" style="' + INP + '"></label>' +
      '<label style="flex:1;min-width:220px;font-size:13px;font-weight:600">Question<input name="q" placeholder="What is the hypotenuse?" style="' + INP + '"></label></div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">' +
      ['a', 'b', 'c', 'd'].map(function (k, i) { return '<label style="font-size:13px;font-weight:600">Choice ' + 'ABCD'[i] + '<input name="' + k + '" style="' + INP + '"></label>'; }).join('') + '</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap"><label style="flex:0 0 160px;font-size:13px;font-weight:600">Right choice<select name="r" style="' + INP + '"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></label>' +
      '<label style="flex:1;min-width:220px;font-size:13px;font-weight:600">Explanation (optional)<input name="e" style="' + INP + '"></label></div>' +
      (draftErr ? '<p role="alert" style="margin:0;color:#C1121F;font-size:13.5px">' + esc(draftErr) + '</p>' : '') +
      '<button type="submit" class="btn" style="align-self:flex-start;min-height:42px">Add checkpoint</button></form></div>';
    host.querySelector('#cp-video').onchange = function (ev) { pick = ev.target.value; draftErr = ''; loadCheckpoints(); render(); };
    host.querySelector('#cp-form').onsubmit = function (ev) { ev.preventDefault(); add(ev.target); };
    Array.prototype.forEach.call(host.querySelectorAll('[data-del]'), function (b) {
      b.onclick = function () { remove(b.getAttribute('data-del'), b.getAttribute('data-at')); };
    });
  }

  function watch() {
    var now = document.getElementById('ufq-admin-checkpoints');
    if (now && now !== host && window.Ufq) { host = now; U = window.Ufq; videos = null; loadVideos(); render(); }
    else if (!now) host = null;
  }
  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
