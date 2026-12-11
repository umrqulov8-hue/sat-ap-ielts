/* Admin -> Universities: the curated universities list (schools the College Scorecard does not cover,
   or ones we want to correct) and the Financial Aid guide students read in /universities.
   Tables: universities_extra, guides (slug 'financial-aid'). Admins and owners only (RLS enforces it). */
(function () {
  'use strict';
  var U = null, host = null;
  var rows = null, guide = null, err = '', msg = '', formErr = '', editing = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function log(text) { if (U && typeof U.adminLog === 'function') U.adminLog(text, 'Content'); }
  function isMissing(e) { return /PGRST202|PGRST205|42P01|404|does not exist|schema cache/i.test(String((e && e.message) || e || '')); }
  function num(v, min, max) {
    var t = String(v == null ? '' : v).trim();
    if (!t) return null;
    var n = Number(t);
    return isFinite(n) && n >= min && n <= max ? n : NaN;
  }
  function slug(name) { return 'x:' + String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); }

  /* keep what the admin typed when a validation error re-draws the forms */
  function show() {
    if (!host) return;
    var snap = {};
    Array.prototype.forEach.call(host.querySelectorAll('#un-form [name], #gd-form [name]'), function (i) { if (i.value !== i.defaultValue) snap[i.form.id + i.name] = i.value; });
    render();
    Array.prototype.forEach.call(host.querySelectorAll('#un-form [name], #gd-form [name]'), function (i) { var k = i.form.id + i.name; if (k in snap) i.value = snap[k]; });
  }

  function load() {
    U.rest('/rest/v1/universities_extra?select=*&order=name.asc&limit=500')
      .then(function (r) { rows = Array.isArray(r) ? r : []; err = ''; show(); })
      .catch(function (e) { rows = []; err = isMissing(e) ? 'missing' : 'failed'; show(); });
    U.rest('/rest/v1/guides?slug=eq.financial-aid&select=slug,title,body&limit=1')
      .then(function (r) { guide = (Array.isArray(r) && r[0]) || { slug: 'financial-aid', title: 'Financial Aid Guide (FAFSA & CSS Profile)', body: '' }; show(); })
      .catch(function () { guide = { slug: 'financial-aid', title: '', body: '' }; show(); });
  }

  function save(form) {
    var E = form.elements;
    var name = E["name"].value.trim();
    if (name.length < 2) { formErr = 'Write the university name.'; return show(); }
    var adm = num(E.adm.value, 0, 100), rw25 = num(E.rw25.value, 200, 800), rw75 = num(E.rw75.value, 200, 800),
      m25 = num(E.m25.value, 200, 800), m75 = num(E.m75.value, 200, 800), cost = num(E.cost.value, 0, 500000), size = num(E.size.value, 0, 500000);
    if ([adm, rw25, rw75, m25, m75, cost, size].some(function (x) { return x !== x; })) { formErr = 'A number is out of range (SAT sections are 200–800, admission rate is 0–100).'; return show(); }
    if ((rw25 != null && rw75 != null && rw25 > rw75) || (m25 != null && m75 != null && m25 > m75)) { formErr = 'The 25th percentile cannot be above the 75th.'; return show(); }
    var site = E.site.value.trim();
    if (site && !/^https?:\/\//i.test(site)) site = 'https://' + site;
    var row = {
      id: editing || slug(name), name: name, city: E.city.value.trim(), country: E.country.value.trim(),
      admission_rate: adm == null ? null : adm / 100, sat_rw_25: rw25, sat_rw_75: rw75, sat_math_25: m25, sat_math_75: m75,
      cost: cost, size: size, website: site
    };
    formErr = '';
    U.rest('/rest/v1/universities_extra', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) })
      .then(function () { log((editing ? 'edited' : 'added') + ' the curated university "' + name + '"'); editing = null; msg = 'Saved.';
        Array.prototype.forEach.call(host.querySelectorAll('#un-form [name]'), function (i) { i.value = ''; });
        load(); })
      .catch(function (e) { formErr = isMissing(e) ? 'Run the v4 wave 4 SQL first.' : ((e && e.message) || 'Could not save.'); show(); });
  }
  function remove(id, name) {
    if (!window.confirm('Remove "' + name + '" from the curated list?')) return;
    U.rest('/rest/v1/universities_extra?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
      .then(function () { log('removed the curated university "' + name + '"'); load(); })
      .catch(function () { if (U.toast) U.toast('Could not remove it.'); });
  }
  function saveGuide(form) {
    var title = form.elements.gt.value.trim(), body = form.elements.gb.value.trim();
    if (!title || body.length < 20) { msg = 'Give the guide a title and some text.'; return show(); }
    U.rest('/rest/v1/guides', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ slug: 'financial-aid', title: title, body: body, updated_by: U.user() && U.user().id, updated_at: new Date().toISOString() })
    }).then(function () { log('edited the Financial Aid guide'); msg = 'Guide saved.'; if (U.toast) U.toast('Guide saved.', 'ok'); load(); })
      .catch(function (e) { msg = (e && e.message) || 'Could not save the guide.'; show(); });
  }

  var INP = 'width:100%;min-height:38px;padding:8px 12px;border-radius:10px;border:1px solid rgba(0,48,73,.2);font:14px Inter Tight,sans-serif;box-sizing:border-box';
  var LBL = 'font-size:12.5px;font-weight:600;display:flex;flex-direction:column;gap:4px';
  function f(name, label, val, ph, w) {
    return '<label style="' + LBL + ';flex:1 1 ' + (w || 140) + 'px">' + label + '<input name="' + name + '" value="' + esc(val == null ? '' : val) + '" placeholder="' + esc(ph || '') + '" style="' + INP + '"></label>';
  }
  function render() {
    if (!host) return;
    if (rows === null) { host.innerHTML = '<p style="color:rgba(0,48,73,.65)">Loading…</p>'; return; }
    var e = editing ? rows.filter(function (r) { return r.id === editing; })[0] || {} : {};
    var warn = err === 'missing' ? '<p style="margin:0;padding:12px 14px;border-radius:12px;background:#F6DDB0;color:#780000;font-size:13.5px">Run supabase/migrations/20261218_v4_wave4.sql in the Supabase SQL Editor first.</p>'
      : err === 'failed' ? '<p style="margin:0;color:#780000;font-size:13.5px">Could not load the list.</p>' : '';
    var list = rows.map(function (r) {
      var sat = r.sat_rw_25 != null && r.sat_math_25 != null && r.sat_rw_75 != null && r.sat_math_75 != null ? (r.sat_rw_25 + r.sat_math_25) + '–' + (r.sat_rw_75 + r.sat_math_75) : 'no SAT range';
      return '<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;padding:10px 14px;border-radius:14px;background:#F4F6F8;flex-wrap:wrap">' +
        '<div><b>' + esc(r.name) + '</b> <span style="color:rgba(0,48,73,.65);font-size:13px">' + esc([r.city, r.country].filter(Boolean).join(', ')) + ' · ' + esc(sat) +
        (r.admission_rate != null ? ' · ' + Math.round(r.admission_rate * 100) + '% admitted' : '') + '</span></div>' +
        '<div style="display:flex;gap:8px"><button type="button" data-edit="' + esc(r.id) + '" style="min-height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(0,48,73,.3);background:transparent;font:600 12.5px Inter Tight,sans-serif;cursor:pointer">Edit</button>' +
        '<button type="button" data-del="' + esc(r.id) + '" data-name="' + esc(r.name) + '" style="min-height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(193,18,31,.35);background:transparent;color:#C1121F;font:600 12.5px Inter Tight,sans-serif;cursor:pointer">Remove</button></div></div>';
    }).join('');
    host.innerHTML = '<div style="display:flex;flex-direction:column;gap:18px;max-width:820px">' + warn +
      '<div><b style="font-size:16px">Curated universities</b><p style="margin:4px 0 0;font-size:13px;color:rgba(0,48,73,.7)">Shown in the student Database tab next to the built-in list. Only enter numbers you can source — leave a box empty if unknown.</p></div>' +
      '<div style="display:flex;flex-direction:column;gap:8px">' + (list || '<p style="margin:0;color:rgba(0,48,73,.65);font-size:14px">Nothing curated yet.</p>') + '</div>' +
      '<form id="un-form" style="display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:16px;box-shadow:inset 0 0 0 1px rgba(0,48,73,.14)">' +
      '<b>' + (editing ? 'Edit ' + esc(e.name || '') : 'Add a university') + '</b>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' + f('name', 'Name', e.name, 'University of Oxford', 240) + f('city', 'City', e.city, 'Oxford') + f('country', 'Country', e.country, 'UK') + '</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' + f('adm', 'Admission rate %', e.admission_rate != null ? Math.round(e.admission_rate * 1000) / 10 : '', '17') + f('rw25', 'R&amp;W 25th', e.sat_rw_25, '700') + f('rw75', 'R&amp;W 75th', e.sat_rw_75, '770') + f('m25', 'Math 25th', e.sat_math_25, '720') + f('m75', 'Math 75th', e.sat_math_75, '790') + '</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' + f('cost', 'Cost per year (USD)', e.cost, '60000') + f('size', 'Undergrads', e.size, '12000') + f('site', 'Website', e.website, 'ox.ac.uk', 220) + '</div>' +
      (formErr ? '<p role="alert" style="margin:0;color:#C1121F;font-size:13.5px">' + esc(formErr) + '</p>' : '') +
      '<div style="display:flex;gap:10px"><button type="submit" class="btn" style="min-height:42px">' + (editing ? 'Save changes' : 'Add university') + '</button>' +
      (editing ? '<button type="button" id="un-cancel" class="ghost" style="min-height:42px">Cancel</button>' : '') + '</div></form>' +
      '<hr style="border:0;border-top:1px solid rgba(0,48,73,.12);width:100%">' +
      '<div><b style="font-size:16px">Financial Aid guide</b><p style="margin:4px 0 0;font-size:13px;color:rgba(0,48,73,.7)">Lines starting with “## ” are headings, lines starting with “- ” are bullets (wrap a lead word in **bold**). Students see this in Universities → Financial Aid.</p></div>' +
      '<form id="gd-form" style="display:flex;flex-direction:column;gap:10px">' +
      '<label style="' + LBL + '">Title<input name="gt" value="' + esc(guide ? guide.title : '') + '" style="' + INP + '"></label>' +
      '<label style="' + LBL + '">Text<textarea name="gb" rows="14" style="' + INP + ';font-family:ui-monospace,Menlo,monospace;font-size:13px">' + esc(guide ? guide.body : '') + '</textarea></label>' +
      (msg ? '<p role="status" style="margin:0;font-size:13.5px;color:#003049">' + esc(msg) + '</p>' : '') +
      '<button type="submit" class="btn" style="align-self:flex-start;min-height:42px">Save guide</button></form></div>';
    host.querySelector('#un-form').onsubmit = function (ev) { ev.preventDefault(); msg = ''; save(ev.target); };
    host.querySelector('#gd-form').onsubmit = function (ev) { ev.preventDefault(); msg = ''; saveGuide(ev.target); };
    var c = host.querySelector('#un-cancel'); if (c) c.onclick = function () { editing = null; formErr = ''; render(); };
    Array.prototype.forEach.call(host.querySelectorAll('[data-edit]'), function (b) { b.onclick = function () { editing = b.getAttribute('data-edit'); formErr = ''; render(); if (host.scrollIntoView) host.querySelector('#un-form').scrollIntoView({ block: 'center' }); }; });
    Array.prototype.forEach.call(host.querySelectorAll('[data-del]'), function (b) { b.onclick = function () { remove(b.getAttribute('data-del'), b.getAttribute('data-name')); }; });
  }

  function watch() {
    var now = document.getElementById('ufq-admin-universities');
    if (now && now !== host && window.Ufq) { host = now; U = window.Ufq; rows = null; guide = null; editing = null; msg = ''; formErr = ''; load(); render(); }
    else if (!now) host = null;
  }
  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
