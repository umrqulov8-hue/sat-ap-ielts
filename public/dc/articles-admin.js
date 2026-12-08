/* Admin → Articles: write, edit, publish and delete the reading shown in the Learning Hub.
   Drawn into #ufq-articles-admin whenever that tab is open. The database only lets admins write. */
(function () {
  'use strict';
  var U, rows = null, editing = null, host = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; }
  function btn(cls, label, fn) { var b = el('button', cls, label); b.type = 'button'; b.onclick = fn; return b; }
  function field(label, node) { var l = el('label', 'flab', label); l.appendChild(node); return l; }
  function input(value, placeholder, type) { var i = el('input', 'ainp'); i.type = type || 'text'; i.value = value || ''; i.placeholder = placeholder || ''; return i; }

  function load() {
    U.rest('/rest/v1/articles?select=id,title,body,source_name,source_url,published,created_at&order=created_at.desc&limit=300', { keepCache: true })
      .then(function (r) { rows = r || []; draw(); }, function () { rows = false; draw(); });
  }
  function form(a) {
    var box = el('div', 'acard');
    box.style.cssText = 'display:flex;flex-direction:column;gap:12px';
    var title = input(a.title, 'Article title');
    var body = el('textarea', 'ainp'); body.value = a.body || ''; body.rows = 14; body.placeholder = 'The text. Leave an empty line between paragraphs.';
    body.style.cssText = 'min-height:260px;resize:vertical;padding:12px;line-height:1.55';
    var name = input(a.source_name, 'e.g. your own text, or the publication');
    var url = input(a.source_url, 'https://…', 'url');
    var pub = el('input'); pub.type = 'checkbox'; pub.checked = a.published !== false;
    var pubL = el('label'); pubL.style.cssText = 'display:flex;gap:8px;align-items:center;font-weight:600';
    pubL.appendChild(pub); pubL.appendChild(document.createTextNode('Published (students can see it)'));
    var acts = el('div'); acts.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap';
    var save = btn('btn', a.id ? 'Save changes' : 'Add article', function () {
      var data = { title: title.value.trim(), body: body.value.trim(), source_name: name.value.trim(), source_url: url.value.trim(), published: pub.checked };
      if (!data.title || !data.body) return U.toast('Give the article a title and a text.');
      if (data.source_url && !/^https?:\/\//.test(data.source_url)) return U.toast('The source link must start with https://');
      save.disabled = true;
      U.rest('/rest/v1/articles' + (a.id ? '?id=eq.' + a.id : ''), { method: a.id ? 'PATCH' : 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(data) })
        .then(function () { editing = null; U.toast('Saved.'); load(); }, function (e) { save.disabled = false; U.toast((e && e.message) || 'Could not save.'); });
    });
    save.style.minHeight = '46px';
    acts.appendChild(save);
    if (a.id) acts.appendChild(btn('sg', 'Cancel', function () { editing = null; draw(); }));
    [el('span', 'cap', a.id ? 'Edit article' : 'Add a reading article'), field('Title', title), field('Text', body), field('Source name (optional)', name), field('Source link (optional)', url), pubL,
      el('small', '', 'Only publish text you wrote or are allowed to reuse, and name the source.'), acts].forEach(function (n) { box.appendChild(n); });
    return box;
  }
  function draw() {
    if (!host || !host.isConnected) return;
    host.textContent = '';
    host.style.cssText = 'display:flex;flex-direction:column;gap:16px';
    if (rows === null) { host.appendChild(el('p', '', 'Loading…')); return; }
    if (rows === false) { host.appendChild(el('p', '', 'The articles table is not there yet. Run supabase/migrations/20261211_learning.sql in the Supabase SQL Editor, then reload.')); return; }
    host.appendChild(form(editing || {}));
    rows.forEach(function (a) {
      var row = el('div', 'qrow');
      var text = el('div'); text.style.cssText = 'display:flex;flex-direction:column;gap:4px;min-width:0;flex:1';
      text.appendChild(el('b', '', a.title));
      text.appendChild(el('small', '', (a.published ? 'Published' : 'Hidden') + (a.source_name ? ' · ' + a.source_name : '')));
      row.appendChild(text);
      row.appendChild(btn('sg', 'Edit', function () { editing = a; draw(); window.scrollTo(0, 0); }));
      row.appendChild(btn('sg', 'Delete', function () {
        if (!window.confirm('Delete the article “' + a.title + '”?')) return;
        U.rest('/rest/v1/articles?id=eq.' + a.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).then(load, function (e) { U.toast((e && e.message) || 'Could not delete.'); });
      }));
      host.appendChild(row);
    });
    if (!rows.length) host.appendChild(el('p', '', 'No articles yet.'));
  }
  function watch() {
    var now = document.getElementById('ufq-articles-admin');
    if (now && now !== host && window.Ufq) { host = now; U = window.Ufq; editing = null; draw(); load(); }
    else if (!now) host = null;
  }
  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
