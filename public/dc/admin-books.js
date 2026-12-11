/* Admin -> Book Box: search public-domain books and manage hide/feature/note overrides.
   Drawn into #ufq-admin-books whenever that tab is open. */
(function () {
  'use strict';

  var U = null;
  var host = null;
  var overrides = null; // null = loading, false = table missing, Array = rows
  var searchQuery = '';
  var searchKind = 'books'; // 'books' | 'articles' | 'comics' | 'manga'
  var searchState = 'idle'; // 'idle' | 'loading' | 'done' | 'error'
  var searchError = '';
  var searchResults = [];
  var bookMetaCache = {}; // "src:id" -> { title, author, cover }

  var COLORS = {
    navy: '#003049',
    red: '#C1121F',
    sky: '#669BBC',
    crimson: '#780000',
    sand: '#F6DDB0',
    bg: '#F1F4F7'
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function btn(cls, label, fn) {
    var b = el('button', cls, label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }

  function keyFor(src, id) {
    return String(src || '') + ':' + String(id || '');
  }

  function detectKind(src, fallback) {
    var s = String(src || '').toLowerCase();
    if (s === 'wp' || s === 'nr') return 'articles';
    if (s === 'pc') return 'comics';
    if (s === 'md' || s === 'wc' || s === 'ck' || s === 'mk') return 'manga';
    if (s === 'pg' || s === 'ia' || s === 'ws') return 'books';
    return fallback || 'books';
  }

  function findOverride(src, id) {
    if (!Array.isArray(overrides)) return null;
    for (var i = 0; i < overrides.length; i++) {
      if (overrides[i].src === src && overrides[i].book_id === id) return overrides[i];
    }
    return null;
  }

  function logAction(action) {
    if (U && typeof U.adminLog === 'function') {
      return U.adminLog(action, 'Content');
    }
    if (!U) return Promise.resolve();
    var me = (typeof U.user === 'function' ? U.user() : null) || {};
    var whoName = (typeof U.displayName === 'function' ? U.displayName() : '') || me.email || 'Admin';
    return U.rest('/rest/v1/admin_audit', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        who: me.id || null,
        who_name: whoName,
        action: action,
        kind: 'Content'
      })
    }).catch(function () { /* best effort */ });
  }

  function isMissingTableError(err) {
    if (!err) return false;
    var status = err.status || err.code;
    if (status === 404 || status === 400 || status === '42P01' || status === 'PGRST205') return true;
    var msg = String(err.message || '').toLowerCase();
    return msg.indexOf('book_overrides') !== -1 || msg.indexOf('404') !== -1 || msg.indexOf('not found') !== -1 || msg.indexOf('does not exist') !== -1;
  }

  function loadOverrides() {
    if (!U) return;
    U.rest('/rest/v1/book_overrides?select=*&order=updated_at.desc', { keepCache: true })
      .then(function (rows) {
        overrides = Array.isArray(rows) ? rows : [];
        draw();
      }, function (err) {
        if (isMissingTableError(err)) {
          overrides = false;
        } else {
          overrides = false;
        }
        draw();
      });
  }

  function upsertOverride(src, bookId, patch, logMsg) {
    if (!U) return Promise.reject(new Error('Not ready'));
    var existing = findOverride(src, bookId);
    var me = (typeof U.user === 'function' ? U.user() : null) || {};
    var rank = patch.featured_rank !== undefined
      ? patch.featured_rank
      : (existing ? Number(existing.featured_rank) || 0 : 0);
    if (!Number.isFinite(rank) || rank < 0) rank = 0;
    rank = Math.floor(rank);

    var kind = patch.kind || (existing && existing.kind) || detectKind(src, searchKind);

    var payload = {
      src: String(src),
      book_id: String(bookId),
      kind: kind,
      hidden: patch.hidden !== undefined ? !!patch.hidden : !!(existing && existing.hidden),
      featured: rank > 0,
      featured_rank: rank,
      note: patch.note !== undefined ? String(patch.note) : (existing ? String(existing.note || '') : ''),
      updated_by: me.id || null,
      updated_at: new Date().toISOString()
    };

    function send(bodyObj) {
      return U.rest('/rest/v1/book_overrides?on_conflict=src,book_id', {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify(bodyObj)
      });
    }

    return send(payload).catch(function (err) {
      var msg = String((err && (err.message || err.code || err.status)) || '');
      if ((err && (err.status === 400 || err.code === '42703')) || msg.indexOf('42703') !== -1 || msg.indexOf('kind') !== -1) {
        var withoutKind = Object.assign({}, payload);
        delete withoutKind.kind;
        return send(withoutKind);
      }
      throw err;
    }).then(function () {
      logAction(logMsg);
      U.toast('Book override saved.');
      loadOverrides();
    }, function (err) {
      if (isMissingTableError(err)) {
        overrides = false;
        draw();
      }
      U.toast((err && err.message) || 'Could not save override.');
    });
  }

  function deleteOverride(src, bookId) {
    if (!U) return;
    var path = '/rest/v1/book_overrides?src=eq.' + encodeURIComponent(src) + '&book_id=eq.' + encodeURIComponent(bookId);
    U.rest(path, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    }).then(function () {
      logAction('removed book override ' + src + '-' + bookId);
      U.toast('Override removed.');
      loadOverrides();
    }, function (err) {
      U.toast((err && err.message) || 'Could not remove override.');
    });
  }

  function runSearch(query) {
    var q = String(query || '').trim();
    searchQuery = q;
    if (q.length < 2) {
      searchState = 'error';
      searchError = 'Enter at least 2 characters to search.';
      searchResults = [];
      draw();
      return;
    }
    searchState = 'loading';
    searchError = '';
    draw();

    var url = searchKind === 'manga'
      ? '/api/manga/search?q=' + encodeURIComponent(q)
      : '/api/books?op=search&kind=' + encodeURIComponent(searchKind) + '&q=' + encodeURIComponent(q);

    fetch(url, { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('Search failed (' + r.status + ')');
        return r.json();
      })
      .then(function (data) {
        var list = (data && Array.isArray(data.results)) ? data.results : [];
        searchResults = list;
        list.forEach(function (b) {
          var src = b.src || b.source || '';
          var id = b.id || b.book_id || '';
          if (src && id) {
            bookMetaCache[keyFor(src, id)] = {
              title: b.title || '',
              author: b.author || '',
              cover: b.cover || ''
            };
          }
        });
        searchState = 'done';
        draw();
      })
      .catch(function (err) {
        searchState = 'error';
        searchError = (err && err.message) || 'Could not search books. Try again.';
        searchResults = [];
        draw();
      });
  }

  function badge(text, bg, fg) {
    var b = el('span', '', text);
    b.style.cssText = 'display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:0.01em;background:' + bg + ';color:' + fg + ';white-space:nowrap;';
    return b;
  }

  function flatButton(label, bg, fg, fn) {
    var b = btn('', label, fn);
    b.style.cssText = 'min-height:36px;padding:0 14px;border-radius:10px;border:1px solid ' + bg + ';background:' + bg + ';color:' + fg + ';font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;';
    return b;
  }

  function outlineButton(label, borderColor, fg, fn) {
    var b = btn('', label, fn);
    b.style.cssText = 'min-height:36px;padding:0 14px;border-radius:10px;border:1px solid ' + borderColor + ';background:#FFFFFF;color:' + fg + ';font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;';
    return b;
  }

  function renderSearchSection() {
    var card = el('div', 'acard');
    card.style.cssText = 'display:flex;flex-direction:column;gap:14px;background:#FFFFFF;border:1px solid #D5DEE6;box-shadow:none;';

    var header = el('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px;';
    var title = el('span', 'cap', 'Search Book Box Catalog');
    title.style.color = COLORS.navy;
    header.appendChild(title);
    header.appendChild(el('small', '', 'Project Gutenberg, Internet Archive, and Wikisource'));
    card.appendChild(header);

    var formRow = el('form');
    formRow.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;';
    var kindSel = el('select', 'ainp');
    kindSel.setAttribute('aria-label', 'Catalog kind');
    kindSel.style.cssText = 'min-height:44px;padding:0 12px;border-radius:10px;background:' + COLORS.bg + ';box-shadow:none;border:1px solid #C8D3DC;font-size:14px;font-weight:600;color:' + COLORS.navy + ';';
    [['books', 'Books'], ['articles', 'Articles'], ['comics', 'Comics'], ['manga', 'Manga']].forEach(function (opt) {
      var o = el('option', '', opt[1]);
      o.value = opt[0];
      if (searchKind === opt[0]) o.selected = true;
      kindSel.appendChild(o);
    });
    kindSel.onchange = function () {
      searchKind = kindSel.value;
      if (inp.value.trim().length >= 2) runSearch(inp.value);
    };

    var inp = el('input', 'ainp');
    inp.type = 'search';
    inp.value = searchQuery;
    inp.placeholder = 'Search by title or author (e.g. Pride and Prejudice, Orwell)...';
    inp.style.cssText = 'flex:1;min-width:220px;min-height:44px;background:' + COLORS.bg + ';box-shadow:none;border:1px solid #C8D3DC;';

    var submitBtn = btn('', 'Search', function () { runSearch(inp.value); });
    submitBtn.type = 'submit';
    submitBtn.style.cssText = 'min-height:44px;padding:0 20px;border-radius:10px;border:0;background:' + COLORS.navy + ';color:#FFFFFF;font-size:14px;font-weight:600;cursor:pointer;';
    if (searchState === 'loading') {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Searching...';
    }

    formRow.onsubmit = function (e) {
      e.preventDefault();
      runSearch(inp.value);
    };
    formRow.appendChild(kindSel);
    formRow.appendChild(inp);
    formRow.appendChild(submitBtn);
    card.appendChild(formRow);

    if (searchState === 'loading') {
      var loadingNote = el('p', '', 'Searching books...');
      loadingNote.style.cssText = 'margin:4px 0 0;color:' + COLORS.navy + ';font-size:14px;';
      card.appendChild(loadingNote);
    } else if (searchState === 'error') {
      var errBox = el('div', '', searchError);
      errBox.style.cssText = 'padding:10px 12px;border-radius:10px;background:' + COLORS.sand + ';color:' + COLORS.crimson + ';font-size:13px;font-weight:600;';
      card.appendChild(errBox);
    } else if (searchState === 'done' && !searchResults.length) {
      var emptyNote = el('p', '', 'No books found for "' + searchQuery + '".');
      emptyNote.style.cssText = 'margin:4px 0 0;color:' + COLORS.navy + ';font-size:14px;';
      card.appendChild(emptyNote);
    } else if (searchState === 'done' && searchResults.length) {
      var listWrap = el('div');
      listWrap.style.cssText = 'display:flex;flex-direction:column;gap:12px;margin-top:4px;';
      searchResults.forEach(function (b) {
        listWrap.appendChild(renderBookResult(b));
      });
      card.appendChild(listWrap);
    }

    return card;
  }

  function renderBookResult(b) {
    var src = String(b.src || b.source || '');
    var bookId = String(b.id || b.book_id || '');
    var ov = findOverride(src, bookId);
    var isHidden = !!(ov && ov.hidden);
    var currentRank = ov ? (Number(ov.featured_rank) || 0) : 0;
    var currentNote = ov ? String(ov.note || '') : '';

    var row = el('div');
    row.style.cssText = 'display:flex;flex-direction:column;gap:12px;padding:14px;border-radius:14px;background:' + (isHidden ? '#F9ECEC' : COLORS.bg) + ';border:1px solid ' + (isHidden ? COLORS.red : '#D5DEE6') + ';';

    var top = el('div');
    top.style.cssText = 'display:flex;gap:14px;align-items:flex-start;';

    var coverBox = el('div');
    coverBox.style.cssText = 'width:48px;height:68px;flex:0 0 48px;border-radius:6px;overflow:hidden;background:#DCE5EC;display:flex;align-items:center;justify-content:center;color:' + COLORS.navy + ';font-size:11px;font-weight:700;';
    if (b.cover) {
      var img = document.createElement('img');
      img.src = b.cover;
      img.alt = b.title || 'Book cover';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
      img.onerror = function () {
        coverBox.textContent = src.toUpperCase() || 'BOOK';
      };
      coverBox.appendChild(img);
    } else {
      coverBox.textContent = src.toUpperCase() || 'BOOK';
    }
    top.appendChild(coverBox);

    var meta = el('div');
    meta.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;';

    var titleLine = el('div');
    titleLine.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;';
    var titleEl = el('b', '', b.title || '(Untitled)');
    titleEl.style.cssText = 'color:' + COLORS.navy + ';font-size:15px;';
    titleLine.appendChild(titleEl);
    titleLine.appendChild(badge((src || 'unknown').toUpperCase() + ' · ' + bookId, COLORS.sky, '#FFFFFF'));
    if (isHidden) titleLine.appendChild(badge('Hidden', COLORS.red, '#FFFFFF'));
    if (currentRank > 0) titleLine.appendChild(badge('Featured #' + currentRank, COLORS.sand, COLORS.navy));
    meta.appendChild(titleLine);

    if (b.author) {
      var authorEl = el('small', '', b.author);
      authorEl.style.cssText = 'color:' + COLORS.navy + ';opacity:0.8;font-size:13px;';
      meta.appendChild(authorEl);
    }
    top.appendChild(meta);
    row.appendChild(top);

    var controls = el('div');
    controls.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding-top:8px;border-top:1px solid #D5DEE6;';

    var itemKind = detectKind(src, searchKind);
    var refLabel = src + '-' + bookId + (b.title ? ' (' + b.title + ')' : '');

    // 1. Hide / Unhide toggle
    var hideBtn = isHidden
      ? flatButton('Unhide', COLORS.navy, '#FFFFFF', function () {
          hideBtn.disabled = true;
          upsertOverride(src, bookId, { hidden: false, kind: itemKind }, 'unhid book ' + refLabel);
        })
      : outlineButton('Hide', COLORS.red, COLORS.red, function () {
          hideBtn.disabled = true;
          upsertOverride(src, bookId, { hidden: true, kind: itemKind }, 'hid book ' + refLabel);
        });
    controls.appendChild(hideBtn);

    // 2. Feature rank input + save + unfeature
    var rankWrap = el('div');
    rankWrap.style.cssText = 'display:flex;align-items:center;gap:6px;';
    var rankInp = el('input', 'ainp');
    rankInp.type = 'number';
    rankInp.min = '0';
    rankInp.step = '1';
    rankInp.value = currentRank > 0 ? String(currentRank) : '';
    rankInp.placeholder = 'Rank';
    rankInp.style.cssText = 'width:76px;min-height:36px;padding:0 10px;border-radius:8px;background:#FFFFFF;box-shadow:none;border:1px solid #C8D3DC;font-size:13px;';
    var rankBtn = flatButton('Set rank', COLORS.navy, '#FFFFFF', function () {
      var parsed = parseInt(rankInp.value, 10);
      if (rankInp.value.trim() !== '' && (isNaN(parsed) || parsed < 0)) {
        return U.toast('Enter a rank of 1 or higher (or 0 to unfeature).');
      }
      var nextRank = (!isNaN(parsed) && parsed > 0) ? parsed : 0;
      rankBtn.disabled = true;
      upsertOverride(
        src,
        bookId,
        { featured_rank: nextRank, kind: itemKind },
        (nextRank > 0 ? 'featured book ' + refLabel + ' #' + nextRank : 'unfeatured book ' + refLabel)
      );
    });
    rankWrap.appendChild(rankInp);
    rankWrap.appendChild(rankBtn);
    if (currentRank > 0) {
      var unfeatBtn = outlineButton('Unfeature', COLORS.crimson, COLORS.crimson, function () {
        unfeatBtn.disabled = true;
        upsertOverride(src, bookId, { featured_rank: 0, kind: itemKind }, 'unfeatured book ' + refLabel);
      });
      rankWrap.appendChild(unfeatBtn);
    }
    controls.appendChild(rankWrap);

    // 3. Note input + save
    var noteWrap = el('div');
    noteWrap.style.cssText = 'display:flex;align-items:center;gap:6px;flex:1;min-width:220px;';
    var noteInp = el('input', 'ainp');
    noteInp.type = 'text';
    noteInp.value = currentNote;
    noteInp.placeholder = 'Admin note (optional)...';
    noteInp.style.cssText = 'flex:1;min-width:140px;min-height:36px;padding:0 10px;border-radius:8px;background:#FFFFFF;box-shadow:none;border:1px solid #C8D3DC;font-size:13px;';
    var noteBtn = flatButton('Save note', COLORS.sky, '#FFFFFF', function () {
      noteBtn.disabled = true;
      upsertOverride(src, bookId, { note: noteInp.value.trim(), kind: itemKind }, 'updated note for book ' + refLabel);
    });
    noteWrap.appendChild(noteInp);
    noteWrap.appendChild(noteBtn);
    controls.appendChild(noteWrap);

    row.appendChild(controls);
    return row;
  }

  function renderOverridesSection() {
    var card = el('div', 'acard');
    card.style.cssText = 'display:flex;flex-direction:column;gap:12px;background:#FFFFFF;border:1px solid #D5DEE6;box-shadow:none;';

    var header = el('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;';
    var title = el('span', 'cap', 'Current Overrides');
    title.style.color = COLORS.navy;
    header.appendChild(title);
    if (Array.isArray(overrides)) {
      header.appendChild(badge(overrides.length + ' active', COLORS.bg, COLORS.navy));
    }
    card.appendChild(header);

    if (overrides === null) {
      card.appendChild(el('p', '', 'Loading overrides...'));
      return card;
    }

    if (!overrides.length) {
      var empty = el('p', '', 'No Book Box overrides yet. Search above to hide, feature, or annotate a book.');
      empty.style.cssText = 'margin:0;color:' + COLORS.navy + ';font-size:14px;';
      card.appendChild(empty);
      return card;
    }

    overrides.forEach(function (ov) {
      var cached = bookMetaCache[keyFor(ov.src, ov.book_id)];
      var row = el('div', 'qrow');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 14px;border-radius:12px;background:' + COLORS.bg + ';border:1px solid #D5DEE6;box-shadow:none;';

      var info = el('div');
      info.style.cssText = 'display:flex;flex-direction:column;gap:5px;min-width:0;flex:1;';

      var topLine = el('div');
      topLine.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;';
      var label = cached && cached.title ? cached.title : (ov.src.toUpperCase() + ' · ' + ov.book_id);
      var bTitle = el('b', '', label);
      bTitle.style.color = COLORS.navy;
      topLine.appendChild(bTitle);
      topLine.appendChild(badge(ov.src.toUpperCase() + ' · ' + ov.book_id, COLORS.sky, '#FFFFFF'));
      topLine.appendChild(badge(ov.kind || detectKind(ov.src), COLORS.bg, COLORS.navy));
      if (ov.hidden) topLine.appendChild(badge('Hidden', COLORS.red, '#FFFFFF'));
      if (ov.featured_rank > 0) topLine.appendChild(badge('Featured #' + ov.featured_rank, COLORS.sand, COLORS.navy));
      info.appendChild(topLine);

      if (ov.note) {
        var noteEl = el('small', '', 'Note: ' + ov.note);
        noteEl.style.cssText = 'color:' + COLORS.navy + ';font-size:13px;';
        info.appendChild(noteEl);
      }

      if (ov.updated_at) {
        var ts = el('small', '', 'Updated ' + new Date(ov.updated_at).toLocaleString());
        ts.style.cssText = 'color:' + COLORS.navy + ';opacity:0.7;font-size:12px;';
        info.appendChild(ts);
      }

      row.appendChild(info);

      var undoBtn = outlineButton('Undo', COLORS.crimson, COLORS.crimson, function () {
        undoBtn.disabled = true;
        deleteOverride(ov.src, ov.book_id);
      });
      row.appendChild(undoBtn);

      card.appendChild(row);
    });

    return card;
  }

  function draw() {
    if (!host || !host.isConnected) return;
    host.textContent = '';
    host.style.cssText = 'display:flex;flex-direction:column;gap:16px;';

    if (overrides === false) {
      var notice = el('div', 'acard');
      notice.style.cssText = 'padding:18px;border-radius:14px;background:' + COLORS.sand + ';border:1px solid ' + COLORS.crimson + ';color:' + COLORS.crimson + ';font-weight:600;box-shadow:none;';
      notice.textContent = 'Run migration 20261212_admin_v2.sql to enable Book Box overrides.';
      host.appendChild(notice);
      return;
    }

    host.appendChild(renderSearchSection());
    host.appendChild(renderOverridesSection());
  }

  function watch() {
    var now = document.getElementById('ufq-admin-books');
    if (now && now !== host && window.Ufq) {
      host = now;
      U = window.Ufq;
      overrides = null;
      draw();
      loadOverrides();
    } else if (!now) {
      host = null;
    }
  }

  new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true });
  watch();
})();
