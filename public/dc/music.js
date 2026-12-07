/* Ufq music — free, full tracks from Audius (audio only, our own player).
   The site is made of separate pages, so while music plays the page that owns the <audio> stays alive
   and the next pages open in a full-window frame on top of it ("hosting"). */
(function () {
  'use strict';
  if (window.__ufqMusic) return;
  window.__ufqMusic = true;

  var CATS = [['today', 'Daily mix'], ['lofi', 'Lo-fi'], ['classical', 'Classical'], ['piano', 'Piano'], ['ambient', 'Ambient'], ['nature', 'Nature']];
  var API = 'https://api.audius.co/v1';
  var STORE = 'ufq_music';
  var hostWin = null;
  try { if (window.parent !== window && window.parent.UfqMusicCore) hostWin = window.parent; } catch (e) { /* framed by another site */ }

  /* ---------------- the player (lives in the top page) ---------------- */
  function makeCore() {
    var audio = new Audio(); audio.preload = 'none';
    var list = [], index = -1, cat = 'today', fails = 0, subs = [], pending = 0, saved = 0, level = 1, ducks = {};
    var shuffleOn = false, repeatOn = false, buffering = false, mode = 'audio';
    var ytP = null, ytReady = false, ytPlaying = false, ytTime = 0, ytDur = 0, ytTick = null, ytPendingId = null, ytBufTimer = null, loadSeq = 0;

    function ensureYT(cb) {
      if (window.YT && window.YT.Player) return cb();
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () { if (prev) prev(); cb(); };
      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
      }
    }
    function stopYT() {
      clearInterval(ytTick); ytTick = null; clearTimeout(ytBufTimer); ytPlaying = false; ytTime = 0; ytDur = 0;
      if (ytP && ytReady && ytP.stopVideo) { try { ytP.stopVideo(); } catch (e) {} }
    }
    function startYtTick() {
      clearInterval(ytTick);
      ytTick = setInterval(function () {
        if (!ytP || !ytReady || !ytPlaying) return;
        try {
          ytTime = ytP.getCurrentTime ? ytP.getCurrentTime() : ytTime;
          ytDur = (ytP.getDuration && ytP.getDuration()) || ytDur;
        } catch (e) {}
        emit();
      }, 500);
    }
    function mountYT(vid, autoplay) {
      mode = 'yt'; audio.pause(); audio.removeAttribute('src');
      buffering = !!autoplay; clearTimeout(ytBufTimer);
      if (buffering) ytBufTimer = setTimeout(function () { if (buffering) { buffering = false; emit(); } }, 6000);
      emit();
      ensureYT(function () {
        var host = document.getElementById('ufq-yt-audio-host');
        if (!host) {
          host = document.createElement('div'); host.id = 'ufq-yt-audio-host';
          host.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1;overflow:hidden';
          var inner = document.createElement('div'); inner.id = 'ufq-yt-audio-inner'; host.appendChild(inner);
          (document.documentElement || document.body).appendChild(host);
        }
        if (ytP && ytP.getIframe && !document.contains(ytP.getIframe())) {
          ytP = null; ytReady = false;
        }
        if (ytP && ytReady) {
          try {
            if (autoplay) { ytP.loadVideoById(vid); if (ytP.playVideo) ytP.playVideo(); }
            else ytP.cueVideoById(vid);
            applyVolume();
          } catch (e) {}
          return;
        }
        ytPendingId = { vid: vid, autoplay: autoplay };
        if (ytP) return;
        ytP = new window.YT.Player('ufq-yt-audio-inner', {
          width: '2', height: '2', videoId: vid,
          playerVars: { autoplay: autoplay ? 1 : 0, controls: 0, disablekb: 1, fs: 0, playsinline: 1, origin: location.origin },
          events: {
            onReady: function () {
              ytReady = true; applyVolume();
              if (ytPendingId) {
                var p = ytPendingId; ytPendingId = null;
                if (p.vid !== vid) { if (p.autoplay) { ytP.loadVideoById(p.vid); ytP.playVideo(); } else ytP.cueVideoById(p.vid); }
                else if (p.autoplay && ytP.playVideo) ytP.playVideo();
              }
            },
            onStateChange: function (ev) {
              var st = ev && ev.data;
              if (st === 1) {
                ytPlaying = true; buffering = false; fails = 0; clearTimeout(ytBufTimer);
                ytDur = (ytP.getDuration && ytP.getDuration()) || (track() ? track().d : 0);
                startYtTick();
                emit();
              } else if (st === 2) {
                ytPlaying = false; buffering = false; clearTimeout(ytBufTimer); clearInterval(ytTick); emit();
              } else if (st === 3) {
                buffering = true; emit();
              } else if (st === 5 && ytPendingId && ytPendingId.autoplay && ytP.playVideo) {
                ytP.playVideo();
              } else if (st === 0) {
                ytPlaying = false; buffering = false; clearTimeout(ytBufTimer); clearInterval(ytTick);
                if (repeatOn) load(index, true); else core.next();
              }
            },
            onError: function () {
              ytPlaying = false; buffering = false; clearTimeout(ytBufTimer); clearInterval(ytTick);
              if (++fails < 4) core.next(); else emit();
            }
          }
        });
      });
    }

    function applyVolume() {
      var f = Object.keys(ducks).reduce(function (m, k) { return Math.min(m, ducks[k]); }, 1), want = level * f;
      audio.volume = want;
      /* iPhone and iPad ignore .volume: mute there instead */
      audio.muted = Math.abs(audio.volume - want) > 0.01 && f < 1;
      if (ytP && ytReady && ytP.setVolume) {
        try { ytP.setVolume(Math.round(want * 100)); if (want === 0) ytP.mute(); else if (ytP.unMute) ytP.unMute(); } catch (e) {}
      }
    }
    function track() { return list[index] || null; }
    function emit() {
      subs = subs.filter(function (fn) { try { fn(); return true; } catch (e) { return false; } });
    }
    function save() {
      try { if (!track()) localStorage.removeItem(STORE); else localStorage.setItem(STORE, JSON.stringify({ list: list, index: index, cat: cat, time: mode === 'yt' ? ytTime : (audio.currentTime || pending || 0), volume: level })); } catch (e) { /* storage blocked */ }
    }
    function load(i, autoplay) {
      if (!list.length) return;
      index = (i + list.length) % list.length; pending = 0;
      var cur = list[index], seq = ++loadSeq;
      if ('mediaSession' in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: cur.t, artist: cur.a, album: 'Ufq' });
      save();
      if (cur.ytId && !cur.url) {
        audio.pause(); audio.removeAttribute('src');
        mountYT(cur.ytId, autoplay);
        return;
      }
      stopYT(); mode = 'audio';
      audio.src = cur.url || (API + '/tracks/' + encodeURIComponent(cur.id) + '/stream?app_name=ufq');
      if (autoplay) { buffering = true; start(); } else buffering = false;
      emit();
    }
    function start() {
      if (!track()) return;
      if (mode === 'yt') { if (ytP && ytReady && ytP.playVideo) ytP.playVideo(); return; }
      var p = audio.play(); if (p && p.catch) p.catch(function () { buffering = false; emit(); });
    }
    var core = {
      audio: audio,
      state: function () {
        var t = track();
        return {
          track: t, list: list, index: index, cat: cat,
          playing: !!t && (mode === 'yt' ? ytPlaying : !audio.paused),
          buffering: buffering, shuffle: shuffleOn, repeat: repeatOn,
          time: mode === 'yt' ? ytTime : (audio.currentTime || pending || 0),
          duration: mode === 'yt' ? (ytDur || (t ? t.d : 0)) : (isFinite(audio.duration) && audio.duration ? audio.duration : (t ? t.d : 0)),
          volume: level
        };
      },
      /* copies keep the list alive after the page that passed it is gone */
      play: function (tracks, i, category) { list = JSON.parse(JSON.stringify(tracks)); cat = category; fails = 0; load(i, true); },
      toggle: function () {
        if (!track()) return;
        if (mode === 'yt') { if (ytPlaying) { if (ytP && ytReady) ytP.pauseVideo(); } else start(); return; }
        if (audio.paused) { if (!audio.src) load(index, true); else start(); } else audio.pause();
      },
      pause: function () { audio.pause(); if (ytP && ytReady && ytP.pauseVideo) try { ytP.pauseVideo(); } catch (e) {} },
      next: function () {
        if (!list.length) return;
        var ni = shuffleOn && list.length > 1 ? Math.floor(Math.random() * list.length) : index + 1;
        load(ni, true);
      },
      prev: function () {
        var curT = mode === 'yt' ? ytTime : audio.currentTime;
        if (curT > 4) { core.seek(0); return; }
        load(index - 1, true);
      },
      seek: function (f) {
        var d = core.state().duration;
        if (!d) return;
        if (mode === 'yt') { if (ytP && ytReady && ytP.seekTo) { ytP.seekTo(f * d, true); ytTime = f * d; emit(); } return; }
        if (audio.src) { try { audio.currentTime = f * d; } catch (e) { /* not seekable yet */ } }
      },
      toggleShuffle: function () { shuffleOn = !shuffleOn; emit(); },
      toggleRepeat: function () { repeatOn = !repeatOn; emit(); },
      setVolume: function (v) { level = Math.max(0, Math.min(1, v)); applyVolume(); save(); emit(); },
      duck: function (key, f) { if (f === null || f === undefined) delete ducks[key]; else ducks[key] = f; applyVolume(); },
      unduck: function () { ducks = {}; applyVolume(); },
      stop: function () { loadSeq++; stopYT(); audio.pause(); audio.removeAttribute('src'); buffering = false; list = []; index = -1; save(); emit(); },
      keepTick: function () { if (mode === 'yt' && ytPlaying) startYtTick(); },
      on: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; }
    };
    audio.addEventListener('ended', function () { if (repeatOn) load(index, true); else core.next(); });
    audio.addEventListener('waiting', function () { buffering = true; emit(); });
    audio.addEventListener('playing', function () { fails = 0; buffering = false; emit(); });
    ['pause', 'play', 'loadedmetadata'].forEach(function (n) { audio.addEventListener(n, function () { if (n === 'pause') buffering = false; save(); emit(); }); });
    audio.addEventListener('timeupdate', function () { if (Date.now() - saved > 4000) { saved = Date.now(); save(); } emit(); });
    audio.addEventListener('error', function () { if (!audio.getAttribute('src')) return; buffering = false; if (++fails < 4) core.next(); else emit(); });
    if ('mediaSession' in navigator) {
      [['play', core.toggle], ['pause', core.pause], ['nexttrack', core.next], ['previoustrack', core.prev]].forEach(function (h) { try { navigator.mediaSession.setActionHandler(h[0], h[1]); } catch (e) { /* unsupported */ } });
    }
    /* after a full reload: the same song, paused, from where it was */
    try {
      var s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (s && s.list && s.list[s.index]) {
        list = s.list; index = s.index; cat = s.cat || 'today'; pending = s.time || 0; level = s.volume >= 0 && s.volume <= 1 ? s.volume : 1; applyVolume();
        if (!list[index].ytId) {
          audio.src = list[index].url || (API + '/tracks/' + encodeURIComponent(list[index].id) + '/stream?app_name=ufq');
          audio.addEventListener('loadedmetadata', function once() { audio.removeEventListener('loadedmetadata', once); if (pending) { try { audio.currentTime = pending; } catch (e) { /* ignore */ } pending = 0; } });
        }
      }
    } catch (e) { /* nothing saved */ }
    return core;
  }

  /* ---------------- keep playing (and keep a call alive) across pages ---------------- */
  var STAY_OUT = /^\/(|auth|reset-password|welcome|api\/.*|dc\/(Main|Auth|ResetPassword|Welcome)\.dc\.html)$/;
  /* tests and games run on their own clocks: those pages are never left running underneath for a call */
  var TIMED = /^\/(practice\/session|mock-test|games\/(speed|survival|duel)|dc\/(Practice|MockTest|SpeedRound|Survival|Duel)\.dc\.html)$/;
  var KEEP = ['ufq-music-ui', 'ufq-yt-audio-host', 'ufq-meet-live', 'ufq-meet-mini'];
  function inCall() { return !!(window.__ufqCall && window.__ufqCall.active()); }
  function setupHosting(core) {
    var frame = null;
    /* a meeting joined from a framed page is run here, in the window that stays */
    window.__ufqAdoptCall = function () {
      if (window.__ufqCall) { window.__ufqCall.adopt(); return; }
      if (document.querySelector('script[src="/dc/meet.js"]')) return;
      var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/dc/meet.css';
      var js = document.createElement('script'); js.src = '/dc/meet.js';
      document.head.appendChild(css); document.head.appendChild(js);
    };
    function inApp(u) { return u.origin === location.origin && !STAY_OUT.test(u.pathname); }
    function sync() {
      try {
        var w = frame.contentWindow, l = w.location;
        if (l.origin !== location.origin) return;
        history.replaceState(history.state, '', l.pathname + l.search + l.hash);
        document.title = w.document.title;
        w.addEventListener('hashchange', sync);
      } catch (e) { /* mid navigation */ }
    }
    function host(u) {
      core.unduck(); /* the page underneath is going away, with whatever it was recording */
      /* the page underneath is done: stop its timers (polling, countdowns) and drop its content.
         A call needs its timers, so then only the page's own requests are held back (see Ufq.rest). */
      if (!inCall()) {
        var last = setTimeout(function () {}, 0);
        for (var i = 0; i <= last; i++) { clearTimeout(i); clearInterval(i); }
      }
      window.__ufqHosted = true;
      document.documentElement.classList.add('ufq-hosted');
      window.dispatchEvent(new Event('ufq-hosted'));
      frame = document.createElement('iframe');
      frame.setAttribute('allow', 'autoplay; microphone; camera; display-capture; clipboard-write; fullscreen');
      frame.setAttribute('title', 'Ufq');
      frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;margin:0;z-index:2147483000;background:#fff;opacity:0;transition:opacity .24s ease';
      /* until then the page underneath stays on screen, with a line on top to show it heard the press */
      var done = window.Ufq && window.Ufq.progress ? window.Ufq.progress() : null, shown = false, watch;
      var clear = function () {
        Array.prototype.slice.call(document.body.children).forEach(function (ch) {
          if (ch !== frame && KEEP.indexOf(ch.id) < 0) ch.remove();
        });
      };
      var reveal = function () {
        if (shown) return;
        shown = true;
        clearInterval(watch);
        frame.style.opacity = '1';
        if (done) done();
        setTimeout(clear, 300);
      };
      watch = setInterval(function () {
        try {
          var d = frame.contentDocument;
          if (d && d.readyState !== 'loading' && d.querySelector('main, aside')) requestAnimationFrame(reveal);
        } catch (e) { reveal(); }
      }, 60);
      setTimeout(reveal, 6000);
      frame.addEventListener('load', function () {
        sync();
        if (shown) clear(); else reveal();
      });
      frame.src = u.href;
      history.pushState(null, '', u.href);
      document.documentElement.style.overflow = 'hidden';
      document.body.appendChild(frame);
      if (core.keepTick) core.keepTick();
      frame.focus();
    }
    /* during a call the front page would hang up; for someone signed in it only leads to Today anyway */
    function aim(u) { return inCall() && u.origin === location.origin && u.pathname === '/' ? new URL('/dashboard', u) : u; }
    function wanted(u) {
      if (frame || !inApp(u)) return false;
      if (inCall()) return !TIMED.test(location.pathname);
      return core.state().playing;
    }
    if (window.navigation && window.navigation.addEventListener) {
      window.navigation.addEventListener('navigate', function (e) {
        if (!e.cancelable || e.hashChange || e.downloadRequest !== null || e.formData || e.destination.sameDocument || e.navigationType === 'traverse' || e.navigationType === 'reload') return;
        var u = aim(new URL(e.destination.url));
        if (wanted(u)) { e.preventDefault(); host(u); }
      });
    } else {
      window.addEventListener('click', function (e) {
        var a = e.target && e.target.closest && e.target.closest('a[href]');
        if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.getAttribute('href').charAt(0) === '#') return;
        var u = aim(new URL(a.href, location.href));
        if (wanted(u)) { e.preventDefault(); host(u); }
      });
    }
    window.addEventListener('popstate', function () {
      if (!frame) return;
      try { var l = frame.contentWindow.location; if (l.pathname + l.search !== location.pathname + location.search) l.replace(location.href); } catch (e) { frame.src = location.href; }
    });
  }

  var core;
  if (hostWin) core = hostWin.UfqMusicCore;
  else { core = makeCore(); window.UfqMusicCore = core; setupHosting(core); }

  /* ---------------- catalogue ---------------- */
  var catalogue = null, tableMissing = false;
  function loadCatalogue(force) {
    if (catalogue && !force) return catalogue;
    var base = fetch('/dc/music-tracks.json').then(function (r) { return r.json(); });
    var extra = window.Ufq ? window.Ufq.rest('/rest/v1/music_tracks?select=track_id,category,title,artist,duration,hidden&order=created_at.desc&limit=1000', { fresh: true })
      .then(function (rows) { tableMissing = false; return rows || []; }, function () { tableMissing = true; return []; }) : Promise.resolve([]);
    catalogue = Promise.all([base, extra]).then(function (r) {
      var out = {};
      CATS.slice(1).forEach(function (c) {
        var key = c[0], mine = r[1].filter(function (x) { return x.category === key; });
        var gone = {}; mine.forEach(function (x) { gone[x.track_id] = 1; });
        out[key] = mine.filter(function (x) { return !x.hidden; }).map(function (x) { return { id: x.track_id, t: x.title, a: x.artist, d: x.duration }; })
          .concat((r[0][key] || []).filter(function (t) { return !gone[t.id]; }));
      });
      out.today = daily(out);
      return out;
    }).catch(function (e) { catalogue = null; throw e; });
    return catalogue;
  }
  /* the same 15 songs all day, new ones tomorrow */
  function daily(all) {
    var day = new Date().toLocaleDateString('en-CA'), seed = 0;
    for (var i = 0; i < day.length; i++) seed = (seed * 31 + day.charCodeAt(i)) % 2147483647;
    function rnd() { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }
    var out = [];
    CATS.slice(1).forEach(function (c) {
      var pool = all[c[0]].slice();
      for (var n = 0; n < 3 && pool.length; n++) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    });
    for (var j = out.length - 1; j > 0; j--) { var k = Math.floor(rnd() * (j + 1)), t = out[j]; out[j] = out[k]; out[k] = t; }
    return out;
  }

  /* ---------------- small helpers ---------------- */
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function btn(cls, label, aria, fn) { var b = el('button', cls); b.type = 'button'; b.innerHTML = label; if (aria) b.setAttribute('aria-label', aria); b.addEventListener('click', fn); return b; }
  function clock(s) { s = Math.max(0, Math.floor(s || 0)); var m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); }
  function svg(d, fill) { return '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '" fill="' + (fill ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }
  var ICON = { play: svg('M8 5l11 7-11 7z', true), pause: svg('M8 5v14M16 5v14'), next: svg('M6 6l9 6-9 6zM18 6v12', true), prev: svg('M18 6l-9 6 9 6zM6 6v12', true), close: svg('M6 6l12 12M18 6L6 18'), note: svg('M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z') };

  var CSS = '*{box-sizing:border-box;margin:0;font-family:"Inter Tight","Helvetica Neue",Arial,sans-serif}' +
    'button{border:0;background:none;color:inherit;cursor:pointer;font-weight:600;font-size:13px;line-height:1}button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible{outline:2px solid #669BBC;outline-offset:2px}' +
    'input[type=search]::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none}' +
    '.ic{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;flex:none;transition:background .2s,transform .15s}.ic:hover{background:rgba(102,155,188,.18)}.ic:active{transform:scale(.94)}.ic.on{color:#F6DDB0;background:rgba(246,221,176,.16)}.go{width:48px;height:48px;background:#C1121F;color:#fff;box-shadow:0 10px 24px -10px rgba(193,18,31,.8)}.go:hover{background:#A00F1A}' +
    '.art{width:54px;height:54px;border-radius:14px;object-fit:cover;flex:none;background:rgba(255,255,255,.12);box-shadow:0 8px 20px rgba(0,0,0,.35)}.art.spin{box-shadow:0 0 0 2px rgba(246,221,176,.55),0 8px 24px rgba(193,18,31,.45)}' +
    '.spinb{width:18px;height:18px;border:2.5px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:mspin .7s linear infinite}@keyframes mspin{to{transform:rotate(360deg)}}' +
    '.eq{display:inline-flex;align-items:flex-end;gap:2px;height:14px}.eq i{display:block;width:3px;background:#C1121F;border-radius:2px;animation:meq .7s ease-in-out infinite alternate}.eq i:nth-child(2){animation-delay:.2s}.eq i:nth-child(3){animation-delay:.4s}@keyframes meq{from{height:4px}to{height:14px}}' +
    '.qchips{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.qchip{padding:7px 13px;border-radius:999px;background:#EEF2F5;color:#003049;font-size:12.5px;transition:background .2s}.qchip:hover{background:#DCE5EC}' +
    '.thumb{width:42px;height:42px;border-radius:10px;object-fit:cover;flex:none;background:rgba(0,48,73,.08)}' +
    '.meta{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3;text-align:left}.meta b,.meta span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.meta b{font-size:14.5px}.meta span{font-size:12px;opacity:.7}' +
    '.row{display:flex;align-items:center;gap:8px;min-width:0}input[type=range]{width:100%;accent-color:#C1121F;height:20px;cursor:pointer}.time{font-size:11.5px;opacity:.7;width:42px;flex:none;text-align:center;font-variant-numeric:tabular-nums}' +
    '.chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;flex:none}.chip{flex:none;padding:0 15px;height:36px;border-radius:999px;background:#EEF2F5;color:#003049;transition:background .2s,color .2s}.chip[aria-pressed=true]{background:#003049;color:#fff}' +
    '.list{display:flex;flex-direction:column;gap:4px;overflow-y:auto;min-height:0;scrollbar-width:thin}.item{display:flex;align-items:center;gap:12px;padding:8px 10px;border-radius:14px;width:100%;color:#003049;transition:background .2s}.item:hover{background:#F4F6F8}.item.on{background:#FBF3E3}.item .num{width:24px;flex:none;display:grid;place-items:center;font-size:12px;opacity:.55}.item.on .num{opacity:1;color:#C1121F}' +
    '.note{font-size:13px;opacity:.65;padding:10px 4px;line-height:1.45}.credit{font-size:11.5px;opacity:.55}.credit a{color:inherit}';

  /* ---------------- floating pill + pop-up player (every page) ---------------- */
  function isMock() { return /[?&]mock=/.test(location.search) && /practice/i.test(location.pathname); }
  var tight = /\/(practice\/session|games\/(speed|survival|duel)|community)|(Practice|SpeedRound|Survival|Duel|Community)\.dc/.test(location.pathname);

  var rootHost = el('div'); rootHost.id = 'ufq-music-ui';
  var shadow = rootHost.attachShadow({ mode: 'open' });
  var style = el('style');
  style.textContent = CSS +
    '.pill{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:9000;display:flex;align-items:center;gap:4px;padding:6px;width:min(330px,calc(100vw - 32px));background:#003049;color:#fff;border-radius:999px;box-shadow:0 18px 40px -18px rgba(0,30,46,.7);transition:right .55s cubic-bezier(.16,1,.3,1),transform .55s cubic-bezier(.16,1,.3,1),visibility .55s}' +
    /* a friend chat is open on the right: the player glides to its left; on narrow screens it leaves (the chat has a music button) */
    '.pill.aside{right:476px}@media (max-width:830px){.pill.aside{right:16px;transform:translateX(calc(100% + 24px));visibility:hidden}}@media (prefers-reduced-motion:reduce){.pill{transition:none}}' +
    '.tab{position:fixed;right:0;top:58%;z-index:9000;width:30px;height:48px;border-radius:14px 0 0 14px;background:#003049;color:#fff;display:grid;place-items:center;opacity:.9}' +
    '.veil{position:fixed;inset:0;z-index:9001}' +
    '.panel{position:fixed;z-index:9002;width:min(360px,calc(100vw - 24px));max-height:min(560px,calc(100dvh - 24px));display:flex;flex-direction:column;gap:10px;padding:14px;background:#fff;color:#003049;border-radius:22px;box-shadow:0 0 0 1px rgba(0,48,73,.12),0 30px 70px -26px rgba(0,30,46,.55);animation:grow .42s cubic-bezier(.16,1,.3,1)}' +
    '@keyframes grow{from{transform:scale(.2);opacity:0}to{transform:none;opacity:1}}@media (prefers-reduced-motion:reduce){.panel{animation:none}}' +
    '.head{display:flex;align-items:center;justify-content:space-between}.head b{font-family:Newsreader,Georgia,serif;font-size:24px;font-weight:500}.panel .list{height:210px;flex:1 1 auto}';
  shadow.appendChild(style);
  var slot = el('div'); shadow.appendChild(slot);

  var panel = null, panelCat = null, pillSig = '';
  function nowRow(big) {
    var wrap = el('div'); wrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;flex:none';
    var top = el('div', 'row');
    var art = document.createElement('img'); art.className = 'art'; art.alt = ''; art.style.display = 'none';
    var meta = el('div', 'meta'), t = el('b'), a = el('span'); meta.appendChild(t); meta.appendChild(a);
    var shufBtn = btn('ic', '⇄', 'Shuffle', core.toggleShuffle);
    var repBtn = btn('ic', '↻', 'Repeat', core.toggleRepeat);
    var play = btn('ic go', ICON.play, 'Play', function () { if (core.state().track) core.toggle(); else loadCatalogue().then(function (c) { core.play(c.today, 0, 'today'); }); });
    top.appendChild(art); top.appendChild(meta);
    if (big) top.appendChild(shufBtn);
    top.appendChild(btn('ic', ICON.prev, 'Previous song', core.prev)); top.appendChild(play); top.appendChild(btn('ic', ICON.next, 'Next song', core.next));
    if (big) top.appendChild(repBtn);
    var seekRow = el('div', 'row'), at = el('span', 'time'), seek = el('input'), end = el('span', 'time');
    seek.type = 'range'; seek.min = 0; seek.max = 1000; seek.setAttribute('aria-label', 'Position in song');
    var dragging = false;
    seek.addEventListener('input', function () { dragging = true; });
    seek.addEventListener('change', function () { dragging = false; core.seek(seek.value / 1000); });
    seekRow.appendChild(at); seekRow.appendChild(seek); seekRow.appendChild(end);
    var volWrap = el('div', 'row'); volWrap.style.cssText = 'flex:none;width:118px;gap:4px';
    var muteBtn = btn('ic', '🔊', 'Mute', function () { var s = core.state(); core.setVolume(s.volume > 0 ? 0 : 1); }), vol = el('input'); vol.type = 'range'; vol.min = 0; vol.max = 100; vol.setAttribute('aria-label', 'Volume');
    muteBtn.style.width = '30px'; muteBtn.style.height = '30px';
    vol.addEventListener('input', function () { core.setVolume(vol.value / 100); });
    volWrap.appendChild(muteBtn); volWrap.appendChild(vol);
    if (big) seekRow.appendChild(volWrap);
    wrap.appendChild(top); wrap.appendChild(seekRow);
    var was = null, wasBuf = null;
    wrap.update = function () {
      var s = core.state();
      t.textContent = s.track ? s.track.t : 'Nothing playing yet';
      a.textContent = s.track ? s.track.a : 'Press play for today’s mix';
      if (s.track && s.track.thumb) { art.src = s.track.thumb; art.style.display = ''; art.classList.toggle('spin', s.playing); } else { art.style.display = 'none'; }
      if (was !== s.playing || wasBuf !== s.buffering) {
        was = s.playing; wasBuf = s.buffering;
        play.innerHTML = s.buffering ? '<span class="spinb"></span>' : (s.playing ? ICON.pause : ICON.play);
        play.setAttribute('aria-label', s.playing ? 'Pause' : 'Play');
      }
      shufBtn.classList.toggle('on', !!s.shuffle);
      repBtn.classList.toggle('on', !!s.repeat);
      muteBtn.textContent = s.volume === 0 ? '🔇' : '🔊';
      at.textContent = clock(s.time); end.textContent = clock(s.duration);
      if (!dragging) seek.value = s.duration ? Math.round(s.time / s.duration * 1000) : 0;
      vol.value = Math.round(s.volume * 100);
    };
    return wrap;
  }
  function trackItem(tracks, i, category) {
    var t = tracks[i];
    var b = btn('item', '', 'Play ' + t.t, function () { var s = core.state(); if (s.track && s.track.id === t.id) core.toggle(); else core.play(tracks, i, category); });
    var num = el('span', 'num', String(i + 1)), meta = el('span', 'meta'); meta.appendChild(el('b', '', t.t)); meta.appendChild(el('span', '', t.a));
    b.appendChild(num);
    if (t.thumb) { var im = document.createElement('img'); im.className = 'thumb'; im.src = t.thumb; im.alt = ''; im.loading = 'lazy'; b.appendChild(im); }
    b.appendChild(meta); b.appendChild(el('span', 'time', clock(t.d)));
    b.dataset.id = t.id; b.dataset.n = i + 1;
    return b;
  }
  function markList(node) {
    var s = core.state(), id = s.track && s.track.id;
    Array.prototype.forEach.call(node.querySelectorAll('.item'), function (b) {
      var on = b.dataset.id === id, state = on ? (s.playing ? 'p' : 's') : '';
      if (b.dataset.s === state) return; b.dataset.s = state;
      b.classList.toggle('on', on);
      b.firstChild.innerHTML = on ? (s.playing ? '<span class="eq"><i></i><i></i><i></i></span>' : ICON.play) : b.dataset.n;
    });
  }

  function closePanel() { if (!panel) return; panel.veil.remove(); panel.box.remove(); panel = null; refresh(); }
  function openPanel(anchor) {
    if (panel) { closePanel(); return; }
    var veil = el('div', 'veil'); veil.addEventListener('click', closePanel);
    var box = el('div', 'panel'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Music');
    var head = el('div', 'head'); head.appendChild(el('b', '', 'Music')); head.appendChild(btn('ic', ICON.close, 'Close', closePanel));
    var now = nowRow(true), chips = el('div', 'chips'), list = el('div', 'list');
    var all = el('p', 'credit'); all.innerHTML = '<a href="/music">All music →</a> · from <a href="https://audius.co" target="_blank" rel="noopener">Audius</a>';
    box.appendChild(head); box.appendChild(chips); box.appendChild(now); box.appendChild(list); box.appendChild(all);
    all.querySelector('a').addEventListener('click', function (e) { e.preventDefault(); location.assign('/music'); });
    slot.appendChild(veil); slot.appendChild(box);
    panel = { veil: veil, box: box, now: now, list: list };
    panelCat = core.state().track ? core.state().cat : 'today';
    function show() {
      Array.prototype.forEach.call(chips.children, function (c) { c.setAttribute('aria-pressed', c.dataset.k === panelCat ? 'true' : 'false'); });
      list.innerHTML = ''; list.appendChild(el('p', 'note', 'Loading…'));
      var want = panelCat;
      loadCatalogue().then(function (c) {
        if (want !== panelCat) return;
        list.innerHTML = '';
        c[want].forEach(function (t, i) { list.appendChild(trackItem(c[want], i, want)); });
        markList(list);
      }).catch(function () { list.innerHTML = ''; list.appendChild(el('p', 'note', 'Could not load the songs. Check your connection.')); });
    }
    CATS.forEach(function (c) { var chip = btn('chip', c[1], null, function () { panelCat = c[0]; show(); }); chip.dataset.k = c[0]; chips.appendChild(chip); });
    show(); now.update();
    /* grow out of the button that opened it */
    var r = anchor && anchor.getBoundingClientRect(), w = box.offsetWidth, h = Math.min(560, window.innerHeight - 24);
    if (r && r.width) {
      var left = Math.max(12, Math.min(window.innerWidth - w - 12, r.right - w));
      var below = r.bottom + 10, up = below + 420 > window.innerHeight;
      box.style.left = left + 'px';
      if (up) { box.style.bottom = '12px'; box.style.transformOrigin = (r.left + r.width / 2 - left) + 'px bottom'; }
      else { box.style.top = below + 'px'; box.style.maxHeight = Math.min(h, window.innerHeight - below - 12) + 'px'; box.style.transformOrigin = (r.left + r.width / 2 - left) + 'px top'; }
    } else { box.style.right = '12px'; box.style.bottom = '12px'; box.style.transformOrigin = 'bottom right'; }
    refresh();
  }

  var pill = null;
  function refresh() {
    var s = core.state();
    var want = s.track && !panel && !isMock() && !document.getElementById('ufq-music') ? (tight ? 'tab' : 'pill') : '';
    if (want !== pillSig) {
      if (pill) pill.remove(); pill = null; pillSig = want;
      if (want === 'tab') pill = btn('tab', ICON.note, 'Open music player', function () { openPanel(null); });
      else if (want === 'pill') {
        pill = el('div', 'pill');
        var play = btn('ic go', ICON.play, 'Play', core.toggle), meta = btn('meta', '<b></b><span></span>', 'Open music player', function () { openPanel(pill); });
        pill.appendChild(play); pill.appendChild(meta); pill.appendChild(btn('ic', ICON.next, 'Next song', core.next)); pill.appendChild(btn('ic', ICON.close, 'Stop music', core.stop));
        pill.update = function () {
          var st = core.state(); if (!st.track) return;
          if (pill.was !== st.playing) { pill.was = st.playing; play.innerHTML = st.playing ? ICON.pause : ICON.play; play.setAttribute('aria-label', st.playing ? 'Pause' : 'Play'); }
          meta.children[0].textContent = st.track.t; meta.children[1].textContent = st.track.a;
        };
      }
      if (pill) slot.appendChild(pill);
    }
    if (pill && pill.update) pill.update();
    if (pill && want === 'pill') {
      var aside = !!document.querySelector('.dmveil');
      if (aside !== pill.classList.contains('aside')) { void pill.offsetWidth; pill.classList.toggle('aside', aside); }
    }
    if (panel) { panel.now.update(); markList(panel.list); }
    if (page) page.update();
  }

  /* ---------------- the Music page ---------------- */
  var page = null;
  function mountPage(box) {
    var cat = core.state().track ? core.state().cat : 'today', admin = false, data = null;
    var sh = box.attachShadow({ mode: 'open' });
    var css = el('style');
    css.textContent = CSS + '.wrap{display:flex;flex-direction:column;gap:16px;color:#003049}.card{background:#fff;border-radius:22px;box-shadow:inset 0 0 0 1px rgba(0,48,73,.1);padding:16px 18px}' +
      '.now{position:sticky;top:10px;z-index:2;background:linear-gradient(135deg,#003049 0%,#0B253A 100%);color:#fff;box-shadow:0 24px 50px -24px rgba(0,30,46,.75),inset 0 0 0 1px rgba(255,255,255,.12)}.now .ic:hover{background:rgba(255,255,255,.14)}.now input[type=range]{accent-color:#F6DDB0}' +
      '.list{overflow:visible}.line{display:flex;align-items:center;gap:6px}.line .item{flex:1;min-width:0}' +
      '.small{height:30px;padding:0 12px;border-radius:999px;background:#EEF2F5;flex:none}.small.red{background:#C1121F;color:#fff}.small:disabled{opacity:.5}' +
      '.sbar{display:flex;gap:8px;align-items:center}.sbar input{flex:1;min-width:0;height:44px;border:0;border-radius:14px;box-shadow:inset 0 0 0 1.5px rgba(0,48,73,.16);padding:0 14px;font:500 15px "Inter Tight",sans-serif;color:#003049;background:#F9FAFB}' +
      '.admin{display:flex;flex-direction:column;gap:10px}.admin input[type=search],.admin select{height:42px;border:0;border-radius:12px;box-shadow:inset 0 0 0 1.5px rgba(0,48,73,.22);padding:0 12px;font-size:15px;color:#003049;background:#fff;min-width:0}.admin input{flex:1}';
    sh.appendChild(css);
    var wrap = el('div', 'wrap'), searchCard = el('div', 'card'), chips = el('div', 'chips'), nowCard = el('div', 'card now'), now = nowRow(true), listCard = el('div', 'card'), list = el('div', 'list'), adminCard = el('div', 'card admin');
    nowCard.appendChild(now); listCard.appendChild(list); adminCard.style.display = 'none';
    var sForm = el('form', 'sbar'), sInp = el('input'), sClear = btn('small', '✕', 'Clear search', null), sBtn = btn('small red', 'Search', 'Search any song', null);
    sInp.type = 'search'; sInp.placeholder = 'Search any song or artist…'; sInp.setAttribute('aria-label', 'Search any song');
    sClear.style.display = 'none'; sBtn.type = 'submit'; sBtn.style.height = '44px'; sBtn.style.padding = '0 18px';
    sForm.appendChild(sInp); sForm.appendChild(sClear); sForm.appendChild(sBtn); searchCard.appendChild(sForm);
    var sResults = null, sTerm = '', sTimer = null, activeChip = '';
    sClear.addEventListener('click', function () { sInp.value = ''; sClear.style.display = 'none'; sResults = null; sTerm = ''; activeChip = ''; show(); sInp.focus(); });
    var credit = el('p', 'credit'); credit.innerHTML = 'Full-length audio streamed directly in Ufq\'s player across all pages. Music pauses during mock tests.';
    [searchCard, chips, nowCard, adminCard, listCard, credit].forEach(function (n) { wrap.appendChild(n); });
    sh.appendChild(wrap);

    function runGlobalSearch() {
      var q = sInp.value.trim();
      sClear.style.display = q ? '' : 'none';
      if (!q) { sResults = null; sTerm = ''; show(); return; }
      sTerm = q; sResults = 'loading'; show();
      fetch('/api/music/search?q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (j) {
        if (sTerm !== q) return;
        sResults = j.results || []; show();
      }).catch(function () { if (sTerm === q) { sResults = []; show(); } });
    }
    sForm.addEventListener('submit', function (e) { e.preventDefault(); clearTimeout(sTimer); runGlobalSearch(); });
    sInp.addEventListener('input', function () {
      activeChip = '';
      sClear.style.display = sInp.value.trim() ? '' : 'none';
      clearTimeout(sTimer);
      if (!sInp.value.trim()) { sResults = null; sTerm = ''; show(); return; }
      sTimer = setTimeout(runGlobalSearch, 350);
    });

    function row(c, rows) {
      if (!tableMissing) return window.Ufq.rest('/rest/v1/music_tracks?on_conflict=track_id,category', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(Object.assign({ category: c }, rows)) });
      return Promise.reject(new Error('Run supabase/migrations/20261206_music.sql first.'));
    }
    function reload() { return loadCatalogue(true).then(function (c) { data = c; show(); }); }
    function show() {
      Array.prototype.forEach.call(chips.children, function (c) {
        var on = activeChip ? c.dataset.k === activeChip : (!sTerm && c.dataset.k === cat);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      list.innerHTML = '';
      if (sTerm) {
        if (sResults === 'loading') { list.appendChild(el('p', 'note', 'Searching…')); return; }
        if (!sResults || !sResults.length) { list.appendChild(el('p', 'note', 'Nothing found. Try another name.')); return; }
        sResults.forEach(function (t, i) {
          var line = el('div', 'line');
          line.appendChild(trackItem(sResults, i, 'search'));
          list.appendChild(line);
        });
        markList(list);
        return;
      }
      if (!data) { list.appendChild(el('p', 'note', 'Loading…')); return; }
      if (!data[cat].length) list.appendChild(el('p', 'note', 'No songs here yet.'));
      data[cat].forEach(function (t, i) {
        var line = el('div', 'line'); line.appendChild(trackItem(data[cat], i, cat));
        if (admin && cat !== 'today') line.appendChild(btn('small', 'Remove', 'Remove ' + t.t, function () {
          row(cat, { track_id: t.id, title: t.t.slice(0, 120), artist: t.a.slice(0, 80), duration: t.d, hidden: true }).then(reload).catch(function (e) { window.Ufq.toast(e.message); });
        }));
        list.appendChild(line);
      });
      markList(list);
    }
    function buildAdmin() {
      adminCard.style.display = '';
      adminCard.appendChild(el('b', '', 'Add songs (admin)'));
      var form = el('form', 'row'), q = el('input'), pick = el('select'), results = el('div', 'list');
      q.type = 'search'; q.placeholder = 'Search Audius: song or artist'; q.setAttribute('aria-label', 'Search Audius');
      CATS.slice(1).forEach(function (c) { var o = el('option', '', c[1]); o.value = c[0]; pick.appendChild(o); });
      pick.setAttribute('aria-label', 'Add to');
      var go = el('button', 'small red', 'Search'); go.type = 'submit';
      form.appendChild(q); form.appendChild(pick); form.appendChild(go);
      adminCard.appendChild(form); adminCard.appendChild(results);
      if (tableMissing) adminCard.appendChild(el('p', 'note', 'To save changes, run supabase/migrations/20261206_music.sql once in Supabase.'));
      form.addEventListener('submit', function (e) {
        e.preventDefault(); if (!q.value.trim()) return;
        results.innerHTML = ''; results.appendChild(el('p', 'note', 'Searching…'));
        fetch(API + '/tracks/search?app_name=ufq&limit=15&query=' + encodeURIComponent(q.value.trim())).then(function (r) { return r.json(); }).then(function (j) {
          var found = (j.data || []).filter(function (x) { return x.is_streamable && !x.is_delete && !x.is_stream_gated; })
            .map(function (x) { return { id: x.id, t: String(x.title).slice(0, 120), a: String((x.user || {}).name || '').slice(0, 80), d: x.duration || 0 }; });
          results.innerHTML = '';
          if (!found.length) results.appendChild(el('p', 'note', 'Nothing found.'));
          found.forEach(function (t, i) {
            var line = el('div', 'line'); line.appendChild(trackItem(found, i, 'search'));
            var add = btn('small red', 'Add', 'Add ' + t.t, function () {
              add.disabled = true;
              row(pick.value, { track_id: t.id, title: t.t, artist: t.a, duration: t.d, hidden: false }).then(function () { add.textContent = 'Added'; return reload(); }).catch(function (er) { add.disabled = false; window.Ufq.toast(er.message); });
            });
            line.appendChild(add); results.appendChild(line);
          });
          markList(results);
        }).catch(function () { results.innerHTML = ''; results.appendChild(el('p', 'note', 'Search failed. Try again.')); });
      });
      page.results = results;
    }
    CATS.forEach(function (c) { var chip = btn('chip', c[1], null, function () { activeChip = ''; sTerm = ''; sResults = null; sInp.value = ''; sClear.style.display = 'none'; cat = c[0]; show(); }); chip.dataset.k = c[0]; chips.appendChild(chip); });
    [['uzbek', 'O‘zbekcha'], ['hits', 'Top Hits'], ['phonk', 'Phonk'], ['anime', 'Anime OST']].forEach(function (q) {
      var chip = btn('chip', q[1], null, function () { activeChip = q[0]; sInp.value = q[1]; sClear.style.display = ''; runGlobalSearch(); });
      chip.dataset.k = q[0]; chips.appendChild(chip);
    });
    page = { update: function () { now.update(); markList(list); if (page.results) markList(page.results); } };
    show(); now.update();
    loadCatalogue(true).then(function (c) {
      data = c; show();
      var uid = window.Ufq && (window.Ufq.user() || {}).id;
      if (uid) window.Ufq.rest('/rest/v1/profiles?select=role&id=eq.' + uid).then(function (r) {
        var role = r && r[0] && r[0].role;
        if (role === 'admin' || role === 'owner') { admin = true; buildAdmin(); show(); }
      }).catch(function () { /* not an admin view */ });
    }).catch(function () { list.innerHTML = ''; list.appendChild(el('p', 'note', 'Could not load the songs. Check your connection.')); });
  }

  /* ---------------- wire up ---------------- */
  function ready() {
    document.body.appendChild(rootHost);
    /* the YouTube iframe API is loaded lazily by ensureYT() the first time a YouTube track is
       actually played — injecting it on every page cost a third-party script for nothing */
    var off = core.on(refresh);
    /* the chat drawer is added to and removed from <body>: move the player even while the music is paused */
    new MutationObserver(refresh).observe(document.body, { childList: true });
    window.addEventListener('pagehide', off);
    window.addEventListener('pageshow', function (e) { if (e.persisted) off = core.on(refresh); });
    if (isMock()) core.pause();
    /* the page content is drawn after this script runs, and may be drawn again: keep the Music page filled */
    function find() {
      var box = document.getElementById('ufq-music');
      if (box && !box.shadowRoot && !box.closest('x-dc')) { mountPage(box); refresh(); return true; }
      return false;
    }
    if (/\/music$|Music\.dc/.test(location.pathname)) {
      /* mount as soon as the page is drawn (watcher) instead of polling the DOM five times a second */
      if (!find()) {
        var mo = new MutationObserver(function () { if (find()) mo.disconnect(); });
        mo.observe(document.body, { childList: true, subtree: true });
        var tries = 0;
        var iv = setInterval(function () { if (find() || ++tries > 40) { clearInterval(iv); mo.disconnect(); } }, 250);
      }
    }
    refresh();
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('[data-ufq-music-open]');
    if (a) { e.preventDefault(); openPanel(a); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePanel(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
