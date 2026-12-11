/* Theater: solo movies, series, and anime powered by TMDB & multi-server streaming. */
(function () {
  'use strict';
  var box, tab = 'all', found = null, trending = null, loadingGrid = false, loadingMore = false, curPage = 1, hasMore = false, query = '';
  var selected = null, activeSrv = 0, curSeason = 1, curEpisode = 1, tvSeasons = [], searchTimer = null, searchCtrl = null;
  var playerBox, grid, chips, moreBox;

  var MOVIE_SERVERS = [
    { name: 'VidLink', url: function (id) { return 'https://vidlink.pro/movie/' + encodeURIComponent(id); } },
    { name: 'VidLink JW', url: function (id) { return 'https://vidlink.pro/movie/' + encodeURIComponent(id) + '?player=jw'; } },
    { name: 'VidSrc', url: function (id) { return 'https://vidsrc.to/embed/movie/' + encodeURIComponent(id); } }
  ];
  var TV_SERVERS = [
    { name: 'VidLink', url: function (id, s, e) { return 'https://vidlink.pro/tv/' + encodeURIComponent(id) + '/' + s + '/' + e + '?nextbutton=true'; } },
    { name: 'VidLink JW', url: function (id, s, e) { return 'https://vidlink.pro/tv/' + encodeURIComponent(id) + '/' + s + '/' + e + '?player=jw&nextbutton=true'; } },
    { name: 'VidSrc', url: function (id, s, e) { return 'https://vidsrc.to/embed/tv/' + encodeURIComponent(id) + '/' + s + '/' + e; } }
  ];

  var ANIME_SERVERS = [
    { name: 'VidLink (Sub)', url: function (id, s, e) { return 'https://vidlink.pro/anime/' + encodeURIComponent(id) + '/' + (e || 1) + '/sub?nextbutton=true'; } },
    { name: 'VidLink (Dub)', url: function (id, s, e) { return 'https://vidlink.pro/anime/' + encodeURIComponent(id) + '/' + (e || 1) + '/dub?nextbutton=true'; } },
    { name: 'VidSrc', url: function (id, s, e) { return 'https://vidsrc.icu/embed/anime/' + encodeURIComponent(id) + '/' + (e || 1) + '/0'; } }
  ];

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; }
  function btn(label, cls, fn) { var b = el('button', cls || 'mbtn', label); b.type = 'button'; if (fn) b.onclick = fn; return b; }
  function serversFor(type) { return type === 'anime' ? ANIME_SERVERS : type === 'tv' ? TV_SERVERS : MOVIE_SERVERS; }
  function isComingSoon(item) {
    if (!item || !item.releaseDate) return false;
    var today = new Date().toISOString().slice(0, 10);
    return item.releaseDate > today;
  }
  function pauseMusic() { try { var c = window.UfqMusicCore || window.parent.UfqMusicCore; if (c) c.pause(); } catch (e) { /* no music */ } }
  function closePlayer() {
    if (!selected) return;
    selected = null;
    renderPlayer();
  }

  function dedupeItems(arr) {
    var seen = {};
    return (arr || []).filter(function (x) {
      var k = (x.type || 'movie') + ':' + String(x.id);
      if (seen[k]) return false;
      seen[k] = 1;
      return true;
    });
  }

  function loadTrending(page) {
    page = page || 1;
    var t = (tab === 'movie' || tab === 'tv' || tab === 'anime') ? tab : 'all';
    if (page === 1) { curPage = 1; hasMore = false; loadingGrid = true; renderPage(); }
    else { if (loadingMore || page <= curPage) return Promise.resolve(); loadingMore = true; renderMore(); }
    return fetch('/api/tmdb/trending?type=' + encodeURIComponent(t) + '&page=' + page)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        loadingGrid = false; loadingMore = false; curPage = page; hasMore = !!j.hasMore;
        var rows = j.results || [];
        trending = dedupeItems(page === 1 ? rows : (trending || []).concat(rows));
        renderPage();
      })
      .catch(function () {
        loadingGrid = false; loadingMore = false; trending = trending || [];
        if (window.Ufq && window.Ufq.toast) window.Ufq.toast('Could not load trending.');
        renderPage();
      });
  }

  function searchTmdb(q, page) {
    page = page || 1;
    if (page > 1 && (loadingMore || page <= curPage)) return Promise.resolve();
    if (searchCtrl) { try { searchCtrl.abort(); } catch (e) {} }
    searchCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = (tab === 'movie' || tab === 'tv' || tab === 'anime') ? tab : 'all';
    if (page === 1) { curPage = 1; hasMore = false; found = []; loadingGrid = true; renderPage(); }
    else { loadingMore = true; renderMore(); }
    return fetch('/api/tmdb/search?q=' + encodeURIComponent(q) + '&type=' + encodeURIComponent(t) + '&page=' + page, searchCtrl ? { signal: searchCtrl.signal } : {})
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        loadingGrid = false; loadingMore = false; curPage = page; hasMore = !!j.hasMore;
        var rows = j.results || [];
        found = dedupeItems(page === 1 ? rows : (found || []).concat(rows));
        renderPage();
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        loadingGrid = false; loadingMore = false; found = found || [];
        if (window.Ufq) window.Ufq.toast('Search failed. Check your connection.');
        renderPage();
      });
  }

  function renderMore() {
    if (!moreBox) return;
    moreBox.textContent = '';
    if (!loadingGrid && hasMore) {
      var b = btn(loadingMore ? 'Loading…' : 'Load more', 'mbtn dark', function () {
        if (loadingMore) return;
        if (query) searchTmdb(query, curPage + 1); else loadTrending(curPage + 1);
      });
      b.disabled = loadingMore;
      moreBox.appendChild(b);
    }
  }

  function openMedia(item) {
    pauseMusic();
    selected = item; activeSrv = 0; curSeason = 1; curEpisode = 1;
    tvSeasons = [{ season_number: 1, name: 'Season 1', episode_count: 12 }];
    renderPlayer();
    if (playerBox && playerBox.scrollIntoView) playerBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (item.type === 'anime') {
      var asels = el('div', 'tsels');
      var aeCount = Math.max(1, Math.min(2000, Number(item.episodes || 24)));
      var aeSel = el('select'); aeSel.setAttribute('aria-label', 'Episode');
      for (var aep = 1; aep <= aeCount; aep++) { var aeo = el('option', '', 'Episode ' + aep); aeo.value = aep; aeSel.appendChild(aeo); }
      aeSel.value = String(curEpisode);
      aeSel.onchange = function () { curEpisode = Number(aeSel.value) || 1; renderPlayer(); };
      asels.appendChild(aeSel);
      srvBar.appendChild(asels);
    } else if (item.type === 'tv') {
      fetch('/api/tmdb/tv?id=' + encodeURIComponent(item.id))
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (j) {
          if (selected && selected.id === item.id && j && j.seasons && j.seasons.length) {
            tvSeasons = j.seasons;
            curSeason = tvSeasons[0].season_number || 1;
            curEpisode = 1;
            renderPlayer();
          }
        }).catch(function () { /* keep default seasons */ });
    }
  }

  function renderPlayer() {
    if (!playerBox) return;
    playerBox.textContent = '';
    if (!selected) { playerBox.hidden = true; return; }
    playerBox.hidden = false;
    var item = selected, srvs = serversFor(item.type);
    if (activeSrv >= srvs.length) activeSrv = 0;
    var wrap = el('section', 'tplayer');

    var frame = el('div', 'tframe');
    var soon = isComingSoon(item) && !item._forcePlay;
    if (soon) {
      var sb = el('div', 'tsoonbox');
      sb.appendChild(el('span', 'mcap', 'Coming soon'));
      sb.appendChild(el('h3', 'srf', item.title));
      sb.appendChild(el('p', '', 'Release date: ' + item.releaseDate + '. This film has not been released yet, so there is nothing to stream.'));
      sb.appendChild(btn('Try the servers anyway', 'mbtn glass', function () { item._forcePlay = true; renderPlayer(); }));
      frame.appendChild(sb);
    } else {
      var ifr = document.createElement('iframe');
      ifr.src = srvs[activeSrv].url(item.id, curSeason, curEpisode);
      ifr.allow = 'fullscreen; encrypted-media; picture-in-picture';
      ifr.allowFullscreen = true;
      ifr.referrerPolicy = 'origin';
      ifr.title = item.title;
      frame.appendChild(ifr);
    }
    wrap.appendChild(frame);

    var srvBar = el('div', 'tservers');
    srvs.forEach(function (sv, idx) {
      var b = btn(sv.name, 'tsrv', function () { activeSrv = idx; renderPlayer(); });
      b.setAttribute('aria-pressed', idx === activeSrv ? 'true' : 'false');
      srvBar.appendChild(b);
    });
    if (item.type === 'anime') {
      var asels = el('div', 'tsels');
      var aeCount = Math.max(1, Math.min(2000, Number(item.episodes || 24)));
      var aeSel = el('select'); aeSel.setAttribute('aria-label', 'Episode');
      for (var aep = 1; aep <= aeCount; aep++) { var aeo = el('option', '', 'Episode ' + aep); aeo.value = aep; aeSel.appendChild(aeo); }
      aeSel.value = String(curEpisode);
      aeSel.onchange = function () { curEpisode = Number(aeSel.value) || 1; renderPlayer(); };
      asels.appendChild(aeSel);
      srvBar.appendChild(asels);
    } else if (item.type === 'tv') {
      var sels = el('div', 'tsels');
      var sSel = el('select'); sSel.setAttribute('aria-label', 'Season');
      tvSeasons.forEach(function (sn) { var o = el('option', '', sn.name || ('Season ' + sn.season_number)); o.value = sn.season_number; sSel.appendChild(o); });
      sSel.value = String(curSeason);
      sSel.onchange = function () { curSeason = Number(sSel.value) || 1; curEpisode = 1; renderPlayer(); };

      var curSnObj = tvSeasons.filter(function (x) { return x.season_number === curSeason; })[0] || tvSeasons[0] || { episode_count: 12 };
      var eCount = Math.max(1, Math.min(100, Number(curSnObj.episode_count || 12)));
      var eSel = el('select'); eSel.setAttribute('aria-label', 'Episode');
      for (var ep = 1; ep <= eCount; ep++) { var eo = el('option', '', 'Episode ' + ep); eo.value = ep; eSel.appendChild(eo); }
      eSel.value = String(curEpisode);
      eSel.onchange = function () { curEpisode = Number(eSel.value) || 1; renderPlayer(); };
      sels.appendChild(sSel); sels.appendChild(eSel);
      srvBar.appendChild(sels);
    }
    wrap.appendChild(srvBar);
    wrap.appendChild(el('p', 'thint', 'If the video does not load or is slow, choose another server.'));

    var det = el('div', 'tdetails');
    var left = el('div'); left.style.flex = '1'; left.style.minWidth = '220px';
    var meta = el('div', 'tmeta');
    meta.appendChild(el('span', '', item.type === 'anime' ? 'Anime' : item.type === 'tv' ? 'Serial' : 'Film'));
    if (item.year) meta.appendChild(el('span', '', '· ' + item.year));
    if (item.rating) meta.appendChild(el('span', '', '· ★ ' + item.rating));
    left.appendChild(meta);
    left.appendChild(el('h2', 'srf', item.title));
    if (item.overview) left.appendChild(el('p', 'tover', item.overview));
    det.appendChild(left);

    var actions = el('div', 'mrow mwrap');
    actions.appendChild(btn('Close player', 'mbtn glass', closePlayer));
    det.appendChild(actions);
    wrap.appendChild(det);

    playerBox.appendChild(wrap);
  }

  function mediaCard(item) {
    var card = btn('', 'mcard', function () { openMedia(item); });
    var pic = el('span', 'mpic poster');
    if (item.poster) { var img = el('img'); img.src = item.poster; img.alt = item.title; img.loading = 'lazy'; img.decoding = 'async'; pic.appendChild(img); }
    pic.appendChild(el('i', 'mq', item.type === 'tv' ? 'Serial' : 'Film'));
    if (item.rating) pic.appendChild(el('i', 'mrate', '★ ' + item.rating));
    if (isComingSoon(item)) pic.appendChild(el('i', 'msoon', 'Coming soon · ' + (item.releaseDate || item.year)));
    card.appendChild(pic);
    card.appendChild(el('b', '', item.title));
    card.appendChild(el('span', '', [item.year || '—', item.type === 'tv' ? 'TV Series' : 'Movie'].join(' · ')));
    return card;
  }

  function renderPage() {
    Array.prototype.forEach.call(chips.children, function (c) { c.setAttribute('aria-pressed', c.dataset.k === tab ? 'true' : 'false'); });
    grid.textContent = ''; grid.className = 'mgrid';
    if (loadingGrid) {
      for (var sk = 0; sk < 8; sk++) {
        var s = el('div', 'mskel'); s.appendChild(el('span', 'mpic poster')); s.appendChild(el('i')); s.appendChild(el('i'));
        s.lastChild.style.width = '60%'; grid.appendChild(s);
      }
      renderMore();
      return;
    }
    var list = query ? (found || []) : (trending || []);
    if (tab === 'movie' || tab === 'tv') list = list.filter(function (x) { return x.type === tab; });
    list.forEach(function (item) { grid.appendChild(mediaCard(item)); });
    if (!list.length) grid.appendChild(el('p', 'mnote', query ? 'Nothing found: “' + query + '”. Try another title.' : 'Loading…'));
    renderMore();
  }

  function mount() {
    box = document.getElementById('ufq-movies');
    if (!box || box.closest('x-dc') || !window.Ufq) { setTimeout(mount, 80); return; }
    if (box.dataset.ready) return; box.dataset.ready = '1';

    var form = el('form', 'mrow'), sw = el('div', 'tsearch'); sw.style.flex = '1';
    var q = el('input', 'minp'); q.type = 'search'; q.placeholder = 'Search movies, TV series, anime (e.g. Avengers, Attack on Titan, Inside Out)…'; q.setAttribute('aria-label', 'Search movies and series');
    q.style.paddingRight = '42px';
    var clr = btn('✕', 'tclear', function () { q.value = ''; clr.hidden = true; if (query) { query = ''; found = null; renderPage(); } q.focus(); });
    clr.hidden = true; clr.setAttribute('aria-label', 'Clear search');
    sw.appendChild(q); sw.appendChild(clr);
    var go = el('button', 'mbtn red', 'Search'); go.type = 'submit';
    form.appendChild(sw); form.appendChild(go);

    function runSearch() {
      var asked = q.value.trim();
      clr.hidden = !asked;
      if (!asked) { query = ''; found = null; loadingGrid = false; renderPage(); return; }
      query = asked;
      searchTmdb(asked);
    }
    form.onsubmit = function (e) { e.preventDefault(); clearTimeout(searchTimer); runSearch(); };
    q.oninput = function () {
      clr.hidden = !q.value.trim();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(runSearch, 350);
    };

    chips = el('div', 'mchips');
    [['all', 'All'], ['movie', 'Movies'], ['tv', 'Series'], ['anime', 'Anime']].forEach(function (t) {
      var c = btn(t[1], 'mchip', function () {
        closePlayer();
        tab = t[0];
        if (query) searchTmdb(query, 1);
        else loadTrending(1);
      });
      c.dataset.k = t[0]; chips.appendChild(c);
    });

    var bar = el('div', 'ttoolbar');
    bar.appendChild(form); bar.appendChild(chips);
    playerBox = el('div'); playerBox.id = 'ufq-theater-player'; playerBox.hidden = true;
    grid = el('div', 'mgrid');
    moreBox = el('div', 'mrow'); moreBox.style.justifyContent = 'center'; moreBox.style.padding = '8px 0';
    var credit = el('p', 'mnote'); credit.textContent = 'Powered by TMDB & multi-server streaming. Solo Theater — watch at your own pace.';
    box.textContent = ''; [bar, playerBox, grid, moreBox, credit].forEach(function (n) { box.appendChild(n); });

    if (typeof IntersectionObserver !== 'undefined') {
      new IntersectionObserver(function (entries) {
        if (entries[0] && entries[0].isIntersecting && hasMore && !loadingMore && !loadingGrid) {
          if (query) searchTmdb(query, curPage + 1); else loadTrending(curPage + 1);
        }
      }, { rootMargin: '240px' }).observe(moreBox);
    }
    loadTrending(1);
  }
  mount();
})();
