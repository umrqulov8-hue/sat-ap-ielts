/* Ufq bridge — connects the exported design pages (*.dc.html) to the real site.
   - clean URLs (/dashboard instead of /dc/Dashboard.dc.html)
   - shared Supabase session with the rest of the site (localStorage "satap_session")
   - sign in / sign up / reset / Google, sign out
   - redirects signed-out visitors away from the app pages
   The design pages themselves are otherwise unchanged. */
(function () {
  'use strict';

  var ROUTES = {
    Main: '/', Auth: '/auth', ResetPassword: '/reset-password', Welcome: '/welcome', Dashboard: '/dashboard',
    Lesson: '/lesson', PracticeHub: '/practice', Practice: '/practice/session', MockTests: '/mock-tests',
    MockTest: '/mock-test', Plan: '/plan', Mistakes: '/mistakes', Report: '/report', History: '/history',
    Profile: '/profile', Settings: '/settings', Notifications: '/notifications', Help: '/help', Admin: '/admin', Games: '/games', SpeedRound: '/games/speed', Survival: '/games/survival', Leaderboard: '/games/leaderboard', Duel: '/games/duel', GameReview: '/games/review', Friends: '/games/friends', Community: '/community', Music: '/music', Movies: '/theater', Theater: '/theater', LiveChat: '/meet', Meet: '/meet', Learning: '/learning', Statement: '/statement',
    NotFound: '/404', Verify: '/verify', Teacher: '/teacher', Parent: '/parent', Stories: '/stories', Universities: '/universities', Saved: '/saved', SatTopic: '/sat', Blog: '/blog',
  };
  var PUBLIC = { Main: 1, Auth: 1, ResetPassword: 1, NotFound: 1, Help: 1, Verify: 1, Parent: 1, Stories: 1, SatTopic: 1, Blog: 1 };
  var KEY = 'satap_session';

  var m = /\/([A-Za-z]+)\.dc\.html$/.exec(location.pathname);
  var BY_PATH = {};
  Object.keys(ROUTES).forEach(function (k) { BY_PATH[ROUTES[k]] = k; });
  var cleanPath = location.pathname.replace(/\/+$/, '') || '/';
  var page = m ? m[1] : (BY_PATH[cleanPath] || (cleanPath.indexOf('/meet/') === 0 ? 'Meet' : (cleanPath.indexOf('/verify') === 0 ? 'Verify' : (cleanPath.indexOf('/sat/') === 0 ? 'SatTopic' : (cleanPath.indexOf('/blog/') === 0 ? 'Blog' : null)))));
  var cfg = window.UFQ_CONFIG || { url: '', key: '' };

  /* Pages used to paint twice: first the design's sample numbers (or "Loading…"), then the real ones a moment
     later, shifting everything under them. The main column of a data page now stays invisible until its first
     requests have settled (or 1.3 s, whichever comes first) and then fades in once. */
  var GATED = { Dashboard: 1, Plan: 1, Learning: 1, PracticeHub: 1, Mistakes: 1, MockTests: 1, Universities: 1, Games: 1, Community: 1, Music: 1, Movies: 1, Theater: 1, Friends: 1, Report: 1, History: 1, Profile: 1, Settings: 1, Notifications: 1, Saved: 1, Leaderboard: 1 };
  try {
    var gateCss = document.createElement('style');
    /* placeholders that are filled by scripts must not take a gap in the column while empty: they used to
       vanish a moment later and pull the page up by one gap */
    gateCss.textContent = '#ufq-announcements:empty,#ufq-live-mock-card:empty,#ufq-homework-card:empty,#ufq-join-class:empty{display:none!important}' +
      (GATED[page] ? 'html.ufq-wait main{opacity:0!important}main{transition:opacity .2s ease}' +
        /* the entrance animations of the cards wait too, so they play when the page appears instead of finishing unseen */
        'html.ufq-wait main,html.ufq-wait main *,html.ufq-wait main *::before,html.ufq-wait main *::after{animation-play-state:paused!important}' +
        /* between two app pages the side menu and the snow stay where they are; only the page crossfades (browsers without cross-document view transitions just navigate as before) */
        '@view-transition{navigation:auto}.side{view-transition-name:ufq-side}#ufq-snow{view-transition-name:ufq-snow}::view-transition-group(root){animation-duration:.18s}' : '');
    (document.head || document.documentElement).appendChild(gateCss);
    if (GATED[page]) {
      var rootEl = document.documentElement;
      rootEl.classList.add('ufq-wait');
      var gOpen = false, gBusy = 0, gSeen = false, gTimer = 0, gDom = document.readyState !== 'loading';
      var gRelease = function () { if (gOpen) return; gOpen = true; clearTimeout(gTimer); rootEl.classList.remove('ufq-wait'); };
      var gCheck = function () { clearTimeout(gTimer); if (!gOpen && gDom && gBusy === 0) gTimer = setTimeout(gRelease, gSeen ? 100 : 150); };
      if (!gDom) document.addEventListener('DOMContentLoaded', function () { gDom = true; gCheck(); });
      setTimeout(gRelease, 950);
      var rawFetch = window.fetch;
      if (rawFetch) {
        window.fetch = function (input) {
          var pr = rawFetch.apply(this, arguments);
          if (!gOpen) {
            var u = ''; try { u = typeof input === 'string' ? input : (input && input.url) || ''; } catch (e) { u = ''; }
            var gm = ''; try { gm = String((arguments[1] && arguments[1].method) || (input && input.method) || 'GET').toUpperCase(); } catch (e) { gm = 'GET'; }
            /* hold page reveal briefly until initial data GETs settle so widgets do not pop in after paint */
            if (/supabase\.co|\/api\//.test(u) && gm === 'GET' && !/\/rpc\/|\/auth\/v1\/|profiles\?select=(role|tour_done)|site_settings|teacher_notes|\/api\/(reminders|admin)/.test(u)) { gBusy++; gSeen = true; clearTimeout(gTimer); var fin = function () { gBusy--; gCheck(); }; pr.then(fin, fin); }
          }
          return pr;
        };
      }
      gCheck();
    }
  } catch (e) { /* never block a page on this */ document.documentElement.classList.remove('ufq-wait'); }

  /* the design runtime re-fetches the current page to refresh its template; on a normal page load
     the HTML is already complete, so skip that extra full-page download. Admin is the exception: the
     browser's parser moves <sc-for> rows out of its tables, so it needs the page text as written */
  if (page !== 'Admin' && !window.__resources) window.__resources = {};

  /* apply theme synchronously before first paint to prevent white loading flashes */
  try {
    var htmlEl = document.documentElement;
    htmlEl.setAttribute('data-ufq-page', page || '');
    var sv0 = JSON.parse(localStorage.getItem('ufq_settings') || 'null');
    var pref0 = (sv0 && sv0.theme) || 'light';
    var res0 = pref0 === 'system'
      ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : pref0;
    htmlEl.setAttribute('data-theme', res0 === 'dark' ? 'dark' : 'light');
    if (res0 === 'dark' && page !== 'MockTest' && !document.getElementById('ufq-dark-boot')) {
      var bst = document.createElement('style');
      bst.id = 'ufq-dark-boot';
      bst.textContent = 'html,body,#ufq-gate,.gate{background:#081820!important;color:#F8FAFC!important}';
      (document.head || htmlEl).appendChild(bst);
    }
  } catch (e) { /* ignore */ }

  /* every design page forgot rel=icon, manifest, dark-mode.css, and app-extras.js */
  try {
    var headEl = document.head || document.documentElement;
    if (!document.querySelector('link[rel~="icon"]')) {
      var ico = document.createElement('link');
      ico.rel = 'icon'; ico.type = 'image/png'; ico.href = '/favicon-64.png';
      headEl.appendChild(ico);
    }
    if (!document.querySelector('link[rel="manifest"]')) {
      var man = document.createElement('link');
      man.rel = 'manifest'; man.href = '/manifest.webmanifest';
      headEl.appendChild(man);
    }
    if (!document.querySelector('link[href*="/dc/dark-mode.css"]')) {
      var dcss = document.createElement('link');
      dcss.rel = 'stylesheet'; dcss.href = '/dc/dark-mode.css';
      headEl.appendChild(dcss);
    }
    if (!document.querySelector('script[src*="/dc/app-extras.js"]')) {
      var ext = document.createElement('script');
      ext.src = '/dc/app-extras.js'; ext.defer = true;
      headEl.appendChild(ext);
    }
  } catch (e) { /* ignore */ }

  /* ---------------- session ---------------- */
  /* short-lived read cache: a page opened again within 5 minutes paints with its real data at once instead of empty-then-filled.
     Any write (POST/PATCH/DELETE) empties it, so results you just saved always show. */
  var CACHEABLE = /\/rest\/v1\/(user_scores|login_streaks|subjects|mock_tests|practice_progress|profiles|universities_extra|saved_universities|university_deadlines|guides|site_settings|announcements|live_mocks|assignments|assignment_status|qotd_answers|xp_events|videos|book_overrides|vocab_edits|saved_questions|class_members|mistake_tags|practice_tests|certificates|classes|friendships|reading_progress|reading_stats|success_stories|posts)\?/;
  var revalAt = {};
  function cacheGet(key) {
    try {
      var r = JSON.parse(localStorage.getItem(key) || sessionStorage.getItem(key) || 'null');
      if (r && Date.now() - r.t < 600000) return r.v;
    } catch (e) { /* ignore */ }
    return undefined;
  }
  function cachePut(key, v) {
    try {
      var j = JSON.stringify({ t: Date.now(), v: v });
      if (j.length < 400000) localStorage.setItem(key, j);
      else if (j.length < 600000) sessionStorage.setItem(key, j);
    } catch (e) { /* storage full or blocked */ }
  }
  function cacheClear() {
    try {
      Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf('ufq_c:') === 0) sessionStorage.removeItem(k); });
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf('ufq_c:') === 0) localStorage.removeItem(k); });
    } catch (e) { /* ignore */ }
  }
  /* last known numbers, kept on this device: a page shows them at once and swaps in the server's answer when it arrives */
  var SAVED = 'ufq_d:';
  function savedKey(name) { return SAVED + ((Ufq.user() || {}).id || '') + ':' + name; }
  function savedGet(name, maxAge) { try { var r = JSON.parse(localStorage.getItem(savedKey(name)) || 'null'); if (r && Date.now() - r.t < (maxAge || 604800000)) return r; } catch (e) { /* ignore */ } return null; }
  function savedPut(name, v) { try { var j = JSON.stringify({ t: Date.now(), v: v }); if (j.length < 400000) localStorage.setItem(savedKey(name), j); } catch (e) { /* storage full or blocked */ } }
  function savedForget(name) { try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(SAVED) === 0 && (!name || k.slice(-name.length - 1) === ':' + name)) localStorage.removeItem(k); }); } catch (e) { /* ignore */ } }
  window.__ufqBootUntil = Date.now() + 900;
  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function save(s) {
    if (!s) { cacheClear(); savedForget(); try { localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ } return null; }
    if (!s.expires_at && s.expires_in) s.expires_at = Math.floor(Date.now() / 1000) + Number(s.expires_in);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage blocked */ }
    return s;
  }
  /* a sign-in issued by another database (the site moved) cannot work here: drop it, so the person signs in again
     instead of seeing empty pages */
  (function () {
    var s = read();
    if (!s || !s.access_token || !cfg.url) return;
    try {
      var iss = JSON.parse(atob(String(s.access_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).iss;
      if (iss && String(iss).indexOf(cfg.url.replace(/\/+$/, '') + '/') !== 0) { save(null); cacheClear(); }
    } catch (e) { /* not a readable token: leave it */ }
  })();
  function authHeaders(token) {
    return { apikey: cfg.key, Authorization: 'Bearer ' + (token || cfg.key), 'Content-Type': 'application/json' };
  }
  function api(path, opts) {
    return fetch(cfg.url + path, opts).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        if (!r.ok) {
          var msg = (j && (j.msg || j.message || j.error_description || j.error)) || ('Request failed (' + r.status + ')');
          var err = new Error(friendly(msg)); err.status = r.status; throw err;
        }
        return j;
      });
    });
  }
  function friendly(msg) {
    msg = String(msg);
    if (/invalid login/i.test(msg)) return 'Wrong email or password.';
    if (/email not confirmed/i.test(msg)) return 'Please confirm your email first — check your inbox.';
    if (/already registered|already been registered/i.test(msg)) return 'This email already has an account. Log in instead.';
    if (/password.*(short|least)/i.test(msg)) return 'Password must be at least 6 characters.';
    if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Try again in a minute.';
    if (/provider is not enabled/i.test(msg)) return 'Google sign-in is not enabled yet.';
    return msg;
  }

  var refreshing = null;
  var restPending = {};
  function ensureFresh() {
    var s = read();
    if (!s || !s.refresh_token) return Promise.resolve(s);
    if (s.expires_at && s.expires_at - 120 > Date.now() / 1000) return Promise.resolve(s);
    if (!refreshing) {
      refreshing = new Promise(function (resolve) {
        setTimeout(function () {
          var latest = read();
          if (latest && latest.expires_at && latest.expires_at - 120 > Date.now() / 1000) { resolve(latest); return; }
          var tok = (latest && latest.refresh_token) || s.refresh_token;
          api('/auth/v1/token?grant_type=refresh_token', {
            method: 'POST', headers: authHeaders(), body: JSON.stringify({ refresh_token: tok }),
          }).then(function (j) { resolve(save(j)); }).catch(function (err) {
            var cur = read();
            if (cur && cur.expires_at && cur.expires_at > Date.now() / 1000) { resolve(cur); return; }
            if (err && (err.status === 400 || err.status === 401)) resolve(s);
            else resolve(s);
          });
        }, 10);
      }).then(function (r) { refreshing = null; return r; });
    }
    return refreshing;
  }

  /* a request answered 401 ("JWT expired"): the token ran out before the quiet refresh got through (sleeping laptop, throttled tab,
     two tabs refreshing at once). Refresh it now, once, and let the caller try again. null = the sign-in itself is dead. */
  var recovering = null;
  function recover(stale) {
    var cur = read();
    if (cur && cur.access_token && cur.access_token !== stale && cur.expires_at && cur.expires_at - 10 > Date.now() / 1000) return Promise.resolve(cur);
    if (!cur || !cur.refresh_token) return Promise.resolve(null);
    if (!recovering) {
      recovering = api('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ refresh_token: cur.refresh_token }),
      }).then(function (j) { return save(j); }).catch(function (err) {
        if (!err || [400, 401, 403].indexOf(err.status) < 0) throw err; /* offline or server trouble: not a dead sign-in */
        /* another tab may have rotated the token a moment ago */
        return new Promise(function (r) { setTimeout(r, 500); }).then(function () {
          var again = read();
          return again && again.access_token && again.access_token !== stale && again.expires_at && again.expires_at - 10 > Date.now() / 1000 ? again : null;
        });
      }).then(function (r) { recovering = null; return r; }, function (e) { recovering = null; throw e; });
    }
    return recovering;
  }
  var ending = false;
  function sessionEnded() {
    if (ending) return;
    ending = true;
    save(null); cacheClear();
    try { sessionStorage.setItem('ufq_expired', '1'); } catch (e) { /* storage blocked */ }
    if (page && !PUBLIC[page]) location.replace('/auth');
  }
  /* one signed request that mends an expired token by itself: send(token) must return a fetch Response */
  function signedFetch(send) {
    return ensureFresh().then(function (s) {
      var token = s && s.access_token;
      return send(token).then(function (r) {
        if (r.status !== 401 || !token) return r;
        return recover(token).then(function (n) {
          if (!n) { sessionEnded(); return r; }
          return send(n.access_token);
        });
      });
    });
  }

  /* Google refuses to sign in inside apps' built-in browsers (Telegram, Instagram, Facebook) */
  function inAppBrowser() {
    return !!(window.TelegramWebviewProxy || window.TelegramWebview) || /; wv\)|Instagram|FBAN|FBAV|Line\//.test(navigator.userAgent);
  }
  function openOutside() {
    if (document.getElementById('ufq-outside')) return;
    var link = location.origin + '/auth', android = /Android/i.test(navigator.userAgent);
    var box = document.createElement('div'); box.id = 'ufq-outside';
    box.setAttribute('style', 'position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:16px;background:rgba(0,48,73,.5);font:16px/1.5 "Inter Tight",sans-serif');
    var btn = 'display:block;box-sizing:border-box;width:100%;min-height:48px;margin-top:10px;padding:12px;border:0;border-radius:999px;font:600 15px "Inter Tight",sans-serif;text-align:center;text-decoration:none;cursor:pointer;';
    box.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Open in your browser" style="width:min(420px,100%);background:#fff;color:#003049;border-radius:22px;padding:24px">' +
      '<b style="font-size:20px">Open Ufq in your browser</b>' +
      '<p style="margin:8px 0 4px">Google does not allow sign-in inside Telegram or other apps. Open Ufq in ' + (android ? 'Chrome' : 'Safari') + ' and sign in there.</p>' +
      (android ? '<a style="' + btn + 'background:#003049;color:#fff" href="intent://' + location.host + '/auth#Intent;scheme=https;package=com.android.chrome;end">Open in Chrome</a>' : '') +
      '<button type="button" data-a="copy" style="' + btn + 'background:#EEF2F5;color:#003049">Copy link</button>' +
      '<button type="button" data-a="go" style="' + btn + 'background:none;color:#003049">Try here anyway</button>' +
      '<button type="button" data-a="close" style="' + btn + 'background:none;color:#669BBC;margin-top:0">Close</button></div>';
    box.addEventListener('click', function (e) {
      var a = e.target.getAttribute && e.target.getAttribute('data-a');
      if (e.target === box || a === 'close') box.remove();
      else if (a === 'go') { box.remove(); Ufq.google(true).catch(function (err) { Ufq.toast(err.message); }); }
      else if (a === 'copy') {
        var done = function () { e.target.textContent = 'Copied. Paste it in your browser'; };
        var manual = function () { window.prompt('Copy this link', link); };
        if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, manual); else manual();
      }
    });
    document.body.appendChild(box);
  }

  /* the side menu must fit short screens, tablets, and mobile; standardize button text alignment & touch behavior */
  var fit = document.createElement('style');
  fit.textContent = '@media (min-width:821px){html aside.side.dk{height:100vh!important;height:100dvh!important;overflow-y:auto!important;overscroll-behavior:contain;scrollbar-width:none}html aside.side.dk::-webkit-scrollbar{display:none}html aside.side.dk>:not(.sbg){flex-shrink:0}}' +
    '@media (min-width:821px) and (max-height:1210px){html aside.side.dk{gap:4px!important;padding:14px!important}html aside.side.dk a.nv{min-height:42px!important}html aside.side.dk .sideExtra{gap:3px!important}html aside.side.dk>a.srf{padding-bottom:9px!important;font-size:32px!important}}' +
    '@media (min-width:821px) and (max-height:1000px){html aside.side.dk{gap:3px!important;padding:14px!important}html aside.side.dk a.nv{min-height:38px!important}html aside.side.dk .sideExtra{gap:3px!important}html aside.side.dk>a.srf{padding-bottom:7px!important;font-size:32px!important}}' +
    '@media (min-width:821px) and (max-height:900px){html aside.side.dk{gap:2px!important;padding:12px 14px!important}html aside.side.dk a.nv{min-height:35px!important;font-size:14px!important}html aside.side.dk .sideExtra{gap:1px!important}html aside.side.dk>a.srf{padding-bottom:5px!important;font-size:28px!important}}' +
    '@media (min-width:821px) and (max-height:820px){html aside.side.dk{gap:1px!important;padding:10px 12px!important}html aside.side.dk a.nv{min-height:32px!important;font-size:14px!important}html aside.side.dk .sideExtra{gap:1px!important}html aside.side.dk>a.srf{padding-bottom:4px!important;font-size:24px!important}}' +
    '@media (min-width:821px) and (max-height:740px){html aside.side.dk{gap:1px!important;padding:8px 12px!important}html aside.side.dk a.nv{min-height:29px!important;font-size:13.5px!important}html aside.side.dk .sideExtra{gap:1px!important}html aside.side.dk>a.srf{padding-bottom:2px!important;font-size:24px!important}}' +
    '@media (min-width:821px) and (max-height:680px){html aside.side.dk{gap:0!important;padding:6px 12px!important}html aside.side.dk a.nv{min-height:26px!important;font-size:13px!important}html aside.side.dk .sideExtra{gap:1px!important}html aside.side.dk>a.srf{padding-bottom:2px!important;font-size:24px!important}}' +
    '@media (min-width:821px) and (max-height:1000px){html aside.side.dk .sideExtra>div:has(>.cap){display:none!important}}' +
    '@media (min-width:821px) and (max-width:1060px){html .shell{grid-template-columns:212px minmax(0,1fr)!important}html aside.side.dk{padding:18px 12px!important}html aside.side a.nv{padding:0 11px;font-size:14px;gap:10px}}' +
    '@media (max-width:820px){html aside.side.dk{overflow-x:auto!important;overflow-y:hidden!important;align-items:center!important;padding:10px 14px!important;gap:6px!important;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}html aside.side.dk>.sbg{display:none!important}html aside.side>a.srf{padding:0 10px 0 4px!important;font-size:26px!important;line-height:1!important;flex:none}html aside.side .sideExtra{display:flex!important;flex-direction:row!important;align-items:center!important;margin-top:0!important;margin-left:auto!important;gap:4px!important;flex:none}html aside.side .sideExtra>div:has(>.cap){display:none!important}html aside.side .sideExtra .acct{padding:4px 8px!important;gap:8px!important;flex:none!important}html aside.side .sideExtra .acct>span:last-child>span:last-child{display:none!important}}' +
    'html .btn{padding:10px 22px;line-height:1.2;text-align:center;white-space:nowrap;max-width:100%}' +
    'html .ghost{padding:8px 18px;line-height:1.2;text-align:center;white-space:nowrap;max-width:100%}' +
    'html .gbtn,html .fbtn{padding:10px 22px;line-height:1.2;text-align:center;white-space:nowrap;max-width:100%}' +
    'html .seg,html .tab2,html .lpill,html .tool{line-height:1.2;text-align:center;white-space:nowrap}' +
    'html .btn .ar,html .btn svg,html .ghost svg,html .gbtn svg,html .fbtn svg,html .tool svg{flex:none}' +
    'html .btn,html .ghost,html .gbtn,html .fbtn,html .tool,html .seg,html .tab2,html .lpill,html .opt,html .opt2,html .navq,html .ck{touch-action:manipulation;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}' +
    '@media (hover:none){html a.tile:hover,html .tile.lk:hover,html .dom:hover,html .opt2:hover,html .gbtn:hover,html .navq:hover,html .gcard:hover{transform:none}}' +
    '@media (max-width:560px){html .btn,html .gbtn,html .fbtn{padding:10px 18px;font-size:14px;gap:8px}html .btn[style*="min-width"],html .gbtn[style*="min-width"]{min-width:min(240px,100%)!important}html .ghost{padding:8px 14px;font-size:13.5px;gap:8px}}' +
    '@media (max-width:400px){html .btn,html .ghost,html .gbtn{white-space:normal;text-wrap:balance}html header .btn,html header .ghost,html footer .btn,html footer .ghost{white-space:nowrap}}' +
  (document.head || document.documentElement).appendChild(fit);

  /* ---------------- public API ---------------- */
  var Ufq = {
    config: cfg,
    session: read,
    token: function () { var s = read(); return s && s.access_token || ''; },
    user: function () {
      var s = read(); if (!s) return null;
      if (s.user && s.user.id) return s.user;
      /* a session saved without its user object: rebuild it from the access token */
      try {
        var p = JSON.parse(decodeURIComponent(escape(atob(String(s.access_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));
        if (p && p.sub) return { id: p.sub, email: p.email || '', user_metadata: p.user_metadata || {} };
      } catch (e) { /* not a readable token */ }
      return s.user || null;
    },
    isSignedIn: function () { var s = read(); return !!(s && s.access_token); },
    displayName: function () {
      var u = Ufq.user(); if (!u) return '';
      var md = u.user_metadata || {};
      return md.display_name || md.full_name || md.name || (u.email ? u.email.split('@')[0] : '');
    },
    firstName: function () { return (Ufq.displayName() || '').split(' ')[0]; },
    email: function () { var u = Ufq.user(); return u && u.email || ''; },
    signIn: function (email, password) {
      return api('/auth/v1/token?grant_type=password', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ email: email, password: password }) })
        .then(function (j) { return save(j); });
    },
    signUp: function (email, password, name) {
      return Ufq.siteSettings().then(function (st) {
        if (st && st.signups_open === false) throw new Error('Sign-ups are closed for now.');
        return api('/auth/v1/signup', {
          method: 'POST', headers: authHeaders(),
          body: JSON.stringify({ email: email, password: password, data: { display_name: name, full_name: name } }),
        }).then(function (j) {
          if (j && j.access_token) { save(j); return { signedIn: true }; }
          return { signedIn: false, needsConfirm: true };
        });
      });
    },
    resetPassword: function (email) {
      return api('/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + '/reset-password'), {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ email: email }),
      });
    },
    updatePassword: function (password) {
      return ensureFresh().then(function (s) {
        if (!s) throw new Error('This reset link has expired. Request a new one.');
        return api('/auth/v1/user', { method: 'PUT', headers: authHeaders(s.access_token), body: JSON.stringify({ password: password }) });
      });
    },
    /* force: skip the in-app browser warning */
    google: function (force) {
      if (force !== true && inAppBrowser()) { openOutside(); return Promise.resolve(); }
      /* the panel starts at once, so the button never feels dead while the browser leaves */
      var lift = curtain();
      return authSettings().then(function (set) {
        if (set && set.external && set.external.google === false) { lift(); throw new Error(friendly('provider is not enabled')); }
        /* select_account: Google always shows its account list, so people can pick another one */
        window.top.location.assign(cfg.url + '/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=' + encodeURIComponent(location.origin + '/auth'));
      });
    },
    signOut: function (to) {
      var s = read();
      var done = function () { save(null); location.assign(typeof to === 'string' ? to : '/'); };
      if (!s) return done();
      fetch(cfg.url + '/auth/v1/logout', { method: 'POST', headers: authHeaders(s.access_token) }).then(done, done);
    },
    /* authenticated PostgREST call, e.g. Ufq.rest('/rest/v1/profiles?select=*&id=eq.' + id) */
    rest: function (path, opts) {
      /* this page is hidden under a frame (music or a call): only the call and the player may still talk to the server,
         so nothing here marks messages as read or takes invites that nobody can see */
      if (window.__ufqHosted && !/rpc\/(livechat_(?!invites)|friends_hub)|music_tracks/.test(path)) return new Promise(function () {});
      opts = opts || {};
      var method = String(opts.method || 'GET').toUpperCase();
      var key = method === 'GET' && !opts.noCache && CACHEABLE.test(path) ? 'ufq_c:' + ((Ufq.user() || {}).id || '') + ':' + path : '';
      if (key) {
        var hit = cacheGet(key);
        if (hit !== undefined) {
          if (!revalAt[key] || Date.now() - revalAt[key] > 30000) {
            revalAt[key] = Date.now();
            setTimeout(function () {
              ensureFresh().then(function (s) {
                var token = s && s.access_token;
                return api(path, Object.assign({}, opts, { headers: Object.assign(authHeaders(token), opts.headers || {}) }));
              }).then(function (fresh) { cachePut(key, fresh); }).catch(function () {});
            }, 50);
          }
          return Promise.resolve(hit);
        }
      }
      /* several widgets ask for the same row at boot (the role check, the streak, subjects):
         share one request instead of sending three identical ones */
      if (method === 'GET' && restPending[path]) return restPending[path];
      var extra = opts.headers || {};
      var send = function (token) { return api(path, Object.assign({}, opts, { headers: Object.assign(authHeaders(token), extra) })); };
      var p = ensureFresh().then(function (s) {
        var token = s && s.access_token;
        return send(token).catch(function (err) {
          if (!err || err.status !== 401 || !token) throw err;
          return recover(token).then(function (n) {
            if (!n) { sessionEnded(); throw err; }
            return send(n.access_token);
          });
        });
      }).then(function (res) {
        if (key) cachePut(key, res); else if (method !== 'GET' && !opts.keepCache) cacheClear();
        /* results changed: the remembered numbers are out of date */
        if (method !== 'GET' && /\/rest\/v1\/(practice_tests|user_scores)\b/.test(path)) { savedForget('dash2'); savedForget('history2'); }
        return res;
      });
      if (method === 'GET') {
        restPending[path] = p;
        var clear = function () { if (restPending[path] === p) delete restPending[path]; };
        p.then(clear, clear);
      }
      return p;
    },
    /* number of rows a filtered query matches, without downloading them */
    restCount: function (path) {
      return signedFetch(function (token) {
        var h = authHeaders(token); h.Prefer = 'count=exact'; h.Range = '0-0'; h['Range-Unit'] = 'items';
        return fetch(cfg.url + path, { headers: h });
      }).then(function (r) {
        if (!r.ok) throw new Error('Count failed (' + r.status + ')'); /* never pass a failed request off as "0 rows" */
        var m = /\/(\d+)$/.exec(r.headers.get('content-range') || ''); return m ? Number(m[1]) : 0;
      });
    },
    go: function (name) { location.assign(ROUTES[name] || '/'); },
    toast: function (message, kind) {
      var el = document.createElement('div');
      el.setAttribute('role', 'status');
      el.textContent = message;
      el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translate(-50%,12px);z-index:2147483000;max-width:min(92vw,460px);padding:13px 20px;border-radius:999px;font:600 14px/1.35 "Inter Tight",system-ui,sans-serif;color:#fff;background:' + (kind === 'ok' ? '#003049' : '#C1121F') + ';box-shadow:0 12px 40px rgba(0,48,73,.28);opacity:0;transition:opacity .25s,transform .25s;text-align:center';
      document.body.appendChild(el);
      requestAnimationFrame(function () { el.style.opacity = '1'; el.style.transform = 'translate(-50%,0)'; });
      setTimeout(function () { el.style.opacity = '0'; setTimeout(function () { el.remove(); }, 300); }, 4200);
    },
  };
  /* Ufq.swr(name, load, onFresh): answers from this device straight away, then calls onFresh if the server differs */
  Ufq.swr = function (name, load, onFresh) {
    var old = onFresh && savedGet(name);
    var live = load().then(function (v) { savedPut(name, v); return v; });
    if (!old) return live;
    live.then(function (v) { if (JSON.stringify(v) !== JSON.stringify(old.v)) onFresh(v); }).catch(function () { /* offline: the saved copy stays */ });
    return Promise.resolve(old.v);
  };
  window.Ufq = Ufq;

  /* the language choice that used to be in Settings is gone: forget what was saved */
  try { localStorage.removeItem('ufq_lang'); } catch (e) { /* storage blocked */ }

  /* ---------------- LaTeX -> readable text (the design renders plain text, simple fractions included) ---------------- */
  var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', 'n': 'ⁿ', 'x': 'ˣ', 'y': 'ʸ', 'k': 'ᵏ', 't': 'ᵗ' };
  var SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', 'n': 'ₙ', 'x': 'ₓ' };
  var SYM = { pi: 'π', theta: 'θ', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', lambda: 'λ', mu: 'μ', sigma: 'σ', phi: 'φ', omega: 'ω', cdot: '·', times: '×', div: '÷', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', pm: '±', mp: '∓', infty: '∞', circ: '°', degree: '°', angle: '∠', triangle: '△', approx: '≈', to: '→', rightarrow: '→', in: '∈', cup: '∪', cap: '∩', lt: '<', gt: '>', ldots: '…', dots: '…', cdots: '…', perp: '⊥', parallel: '∥', sim: '~', cong: '≅', prime: '′' };
  function mapChars(str, table) {
    var ok = str.split('').every(function (c) { return table[c]; });
    return ok ? str.split('').map(function (c) { return table[c]; }).join('') : null;
  }
  function conv(m) {
    var t = m, prev;
    t = t.replace(/\uE000/g, '$');
    t = t.replace(/\\(?:displaystyle|textstyle|scriptstyle|scriptscriptstyle)\b\s*/g, '');
    t = t.replace(/\\(?:begin|end)\s*\{[^}]*\}/g, ' ').replace(/\\hline\b/g, ' ');
    t = t.replace(/\\(?:left|right|big|Big|bigg|Bigg)\b\s*/g, '').replace(/\\[,;:! ]|\\quad|\\qquad/g, ' ');
    t = t.replace(/\\(?:text|textbf|mathrm|mathbf|mathit|operatorname|mbox)\s*\{([^{}]*)\}/g, '$1');
    t = t.replace(/\\[dt]frac/g, '\\frac');
    do { // innermost fractions first
      prev = t;
      t = t.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, function (_, a, b) {
        var simple = function (x) { return /^[A-Za-z0-9.]+$/.test(x.trim()); };
        return (simple(a) ? a.trim() : '(' + a + ')') + '/' + (simple(b) ? b.trim() : '(' + b + ')');
      });
    } while (t !== prev);
    do {
      prev = t;
      t = t.replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, function (_, n, x) { return (n === '3' ? '∛' : n === '4' ? '∜' : '^' + n + '√') + '(' + x + ')'; });
      t = t.replace(/\\sqrt\s*\{([^{}]*)\}/g, function (_, x) { return /^[A-Za-z0-9.]+$/.test(x) ? '√' + x : '√(' + x + ')'; });
    } while (t !== prev);
    t = t.replace(/\\sqrt\s*([A-Za-z0-9])/g, '√$1');
    t = t.replace(/\\overline\s*\{([^{}]*)\}/g, function (_, x) { return x.split('').join('̅') + '̅'; });
    t = t.replace(/\\(?:vec|hat|bar)\s*\{([^{}]*)\}/g, '$1');
    t = t.replace(/\^\s*\{?\\circ\}?/g, '°');
    t = t.replace(/\^\s*\{([^{}]*)\}/g, function (_, x) { return mapChars(x, SUP) || '^(' + x + ')'; });
    t = t.replace(/\^\s*([A-Za-z0-9+\-])/g, function (_, x) { return SUP[x] || '^' + x; });
    t = t.replace(/_\s*\{([^{}]*)\}/g, function (_, x) { return mapChars(x, SUB) || '_(' + x + ')'; });
    t = t.replace(/_\s*([0-9n])/g, function (_, x) { return SUB[x] || '_' + x; });
    t = t.replace(/\\%/g, '%').replace(/\\\$/g, '$').replace(/\\&/g, '&').replace(/\\#/g, '#');
    t = t.replace(/\\(sin|cos|tan|cot|sec|csc|log|ln|min|max|lim)\b/g, '$1');
    t = t.replace(/\\([A-Za-z]+)/g, function (all, name) { return Object.prototype.hasOwnProperty.call(SYM, name) ? SYM[name] : name; });
    t = t.replace(/[{}]/g, '').replace(/\\\\/g, ', ').replace(/\\/g, '');
    return t;
  }
  Ufq.tex = function (input) {
    if (input == null) return '';
    var s = String(input);
    s = s.replace(/\\\$/g, '\uE000').replace(/(^|[^$])\$([^$\n]+?)\$\$(?!\$)/gm, '$1$$$$$2$$$$');
    s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(?:p|div|li|tr)>/gi, '\n').replace(/<\/?(?:p|div|b|i|em|strong|u|span|sub|sup|table|thead|tbody|tr|td|th|ul|ol|li)[^>]*>/gi, ' ');
    s = s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, function (_, a) { return conv(a); }).replace(/\$([^$]+)\$/g, function (_, a) { return conv(a); });
    s = s.replace(/\\\(([\s\S]+?)\\\)/g, function (_, a) { return conv(a); }).replace(/\\\[([\s\S]+?)\\\]/g, function (_, a) { return conv(a); });
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, '$1').replace(/\\?displaystyle\b\s*/g, '');
    if (/\\[A-Za-z]/.test(s)) s = conv(s);
    return s.replace(/\uE000/g, '$').replace(/[ \t\f\v]+/g, ' ').replace(/ *\n+ */g, '\n').trim();
  };

  /* ---------------- questions + saving results ---------------- */
  /* the SAT in two sections; a domain may be stored under more than one subject slug */
  Ufq.CATALOG = {
    math: { name: 'Math', domains: [
      { name: 'Algebra', slugs: ['algebra'], skills: ['Linear equations', 'Systems', 'Inequalities'] },
      { name: 'Advanced Math', slugs: ['advanced-math'], skills: ['Quadratics', 'Exponentials', 'Functions'] },
      { name: 'Problem-Solving & Data', slugs: ['problem-solving', 'data-analysis'], skills: ['Percentages', 'Units', 'Statistics'] },
      { name: 'Geometry & Trig', slugs: ['geometry'], skills: ['Right triangles', 'Circles', 'Area & volume'] },
    ] },
    english: { name: 'English', domains: [
      { name: 'Information and Ideas', slugs: ['information-ideas'], skills: ['Central ideas', 'Evidence', 'Inferences'] },
      { name: 'Craft and Structure', slugs: ['craft-structure'], skills: ['Words in context', 'Text structure', 'Cross-text'] },
      { name: 'Expression of Ideas', slugs: ['expression-ideas'], skills: ['Rhetorical synthesis', 'Transitions'] },
      { name: 'Standard English Conventions', slugs: ['english-conventions'], skills: ['Boundaries', 'Form & sense'] },
    ] },
  };
  var SLUGS = {}, ENGLISH = {}, SLUG_OF_NAME = {};
  Object.keys(Ufq.CATALOG).forEach(function (k) {
    Ufq.CATALOG[k].domains.forEach(function (d) {
      SLUG_OF_NAME[d.name] = d.slugs;
      d.slugs.forEach(function (sl) { SLUGS[sl] = k; if (k === 'english') ENGLISH[sl] = true; });
    });
  });
  Ufq.slugsOf = function (section) { return [].concat.apply([], Ufq.CATALOG[section].domains.map(function (d) { return d.slugs; })); };
  /* subject ids of one section; games and mock tests are Math only */
  Ufq.subjectIds = function (section) { return Ufq.subjects().then(function (subs) { return subs.filter(function (x) { return SLUGS[x.slug] === section; }).map(function (x) { return x.id; }); }); };
  Ufq.subjects = function () {
    if (!Ufq._subjects) {
      var load = function () {
        return fetch(cfg.url + '/rest/v1/subjects?select=id,slug,title&order=order_index', { headers: { apikey: cfg.key } })
          .then(function (r) { return r.json(); }).then(function (rows) { var list = rows.filter(function (x) { return SLUGS[x.slug]; }); if (list.length) savedPut('subjects', list); return list; });
      };
      var old = savedGet('subjects');
      if (old && old.v.length) { Ufq._subjects = Promise.resolve(old.v); if (Date.now() - old.t > 600000) load().catch(function () { /* next visit */ }); }
      else Ufq._subjects = load();
    }
    return Ufq._subjects;
  };
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function steps(text) {
    var t = Ufq.tex(text || '');
    if (!t) return [];
    var parts = t.split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9])/).map(function (x) { return x.trim(); }).filter(Boolean);
    return parts.slice(0, 5);
  }
  /* Written (grid-in) answers: the stored key may list alternatives, "87/2 or 43.5" */
  function toNumber(raw) {
    var t = String(raw == null ? '' : raw).trim().replace(/[$,\s]/g, '').replace(/^\+/, '');
    if (!t) return NaN;
    var frac = t.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
    if (frac) return Number(frac[2]) === 0 ? NaN : Number(frac[1]) / Number(frac[2]);
    if (/^-?\d*\.?\d+$/.test(t)) return Number(t);
    return NaN;
  }
  Ufq.isWrittenCorrect = function (input, key) {
    var given = String(input == null ? '' : input).trim();
    if (!given) return false;
    var cands = String(key == null ? '' : key).split(/\s+or\s+/i).map(function (x) { return x.trim(); }).filter(Boolean);
    var g = toNumber(given);
    for (var i = 0; i < cands.length; i++) {
      var cand = cands[i];
      if (given.toLowerCase() === cand.toLowerCase()) return true;
      var c = toNumber(cand);
      if (isNaN(g) || isNaN(c)) continue;
      if (Math.abs(g - c) <= 1e-9 * Math.max(1, Math.abs(c))) return true;
      if (cand.indexOf('/') > -1 && /^-?\d*\.\d{2,3}$/.test(given.replace(/,/g, '')) && Math.abs(g - c) <= 0.0051) return true;
    }
    return false;
  };

  /* "Note: Figure not drawn to scale." belongs under the figure, not in the question text */
  Ufq.figNote = function (text) {
    var s = String(text == null ? '' : text);
    var re = /(<p[^>]*>\s*)?(?:<(?:b|i|em|strong)>\s*)?(?:Note\s*:\s*)?(?:<\/(?:b|i|em|strong)>\s*)?(?:(?:The\s+)?Figures?\s+)?(?:(?:is|are)\s+)?not\s+(?:necessarily\s+)?(?:drawn|draw)\s+to\s+(?:the\s+)?scale\s*\.?\s*(?:<\/(?:b|i|em|strong)>)?\s*(<\/p>)?/i;
    if (!re.test(s)) return { stem: s, note: '' };
    s = s.replace(re, function (_, open, close) { return open && close ? '' : (open || '') + (close || ''); });
    s = s.replace(/<p[^>]*>\s*<\/p>/gi, '').replace(/^(\s|<br\s*\/?>)+|(\s|<br\s*\/?>)+$/gi, '').replace(/^(<p[^>]*>)\s+/i, '$1');
    return { stem: s, note: 'Note: Figure not drawn to scale.' };
  };
  /* every column: passage, skill and is_prediction exist only once the 20261209 migration has run */
  var QCOLS = '*';
  function countOf(subjectId, hard, pred) {
    return signedFetch(function (token) {
      var h = authHeaders(token); h.Prefer = 'count=exact'; h.Range = '0-0'; h['Range-Unit'] = 'items';
      return fetch(cfg.url + '/rest/v1/questions?select=id&subject_id=eq.' + subjectId + (hard ? '&difficulty=in.(hard,elite)' : '') + (pred ? '&is_prediction=eq.true' : ''), { headers: h });
    }).then(function (r) {
      if (!r.ok) throw new Error('Count failed (' + r.status + ')'); /* a failed request is not "0 questions" */
      var m = /\/(\d+)$/.exec(r.headers.get('content-range') || ''); return m ? Number(m[1]) : 0;
    });
  }
  /* plain-text passages keep their paragraphs; "$5" in an English text is money, not math */
  function money(s) { return String(s == null ? '' : s).replace(/(^|[^\\])\$/g, '$1\\$'); }
  Ufq.paragraphs = function (text) {
    var s = String(text || '').trim();
    if (!s || /<(p|div|table|ul|ol|br)\b/i.test(s)) return s;
    if (s.indexOf('•') > -1) {
      var bParts = s.split(/\s*•\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (bParts.length >= 2) {
        return '<p>' + bParts[0] + '</p><ul>' + bParts.slice(1).map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>';
      }
    }
    return s.split(/\n\s*\n/).map(function (p) { return '<p>' + p.replace(/\n/g, '<br>') + '</p>'; }).join('');
  };
  function toQuestion(q, sub) {
    if (q.hidden === true) return null; /* an admin hid this question */
    var written = q.question_type === 'written';
    var english = !!ENGLISH[sub.slug];
    var show = english ? money : function (x) { return x; };
    var options = Array.isArray(q.options) ? q.options : [];
    if (!written && (options.length < 2 || options.length > 4)) return null;
    var key = written ? Ufq.tex(q.explanation || '') : '';
    var sp = q.image_url ? Ufq.figNote(q.question_text) : { stem: q.question_text, note: '' };
    return {
      id: q.id, subjectId: q.subject_id, slug: sub.slug || '', subject: sub.title || 'Math', note: sp.note,
      english: english, passage: Ufq.paragraphs(show(q.passage || '')),
      stem: Ufq.tex(sp.stem), written: written, key: key,
      stemRaw: show(sp.stem || ''), optsRaw: written ? null : options.map(show), explRaw: q.explanation || '',
      opts: written ? [] : options.map(function (x) { return Ufq.tex(x); }),
      c: written ? key : ('ABCD'[q.correct_index] || 'A'),
      dbSkill: q.skill || '', diff: q.difficulty || 'medium',
      fig: q.image_url || '', steps: written ? (key ? ['The correct answer is ' + key + '.'] : []) : steps(q.explanation), trap: '', skill: sub.title || 'Math',
      raw: { id: q.id, question_text: q.question_text, passage: q.passage || undefined, options: q.options, correct_index: q.correct_index, explanation: q.explanation, question_type: q.question_type, image_url: q.image_url || undefined },
    };
  }

  /* The order the real digital SAT uses, so a mixed set never jumps between topics.
     Reading & Writing: Craft & Structure -> Information & Ideas -> Conventions -> Expression of Ideas, and inside a
     domain the skills in their test order, textual evidence before graphs, then easy -> hard.
     Math: Algebra -> Advanced Math -> Problem-Solving & Data -> Geometry & Trig, then easy -> hard.
     Reading & Writing always comes before Math. Questions of equal rank keep the order they came in. */
  var SAT_DOMAIN_RANK = {
    'craft-structure': 1, 'information-ideas': 2, 'english-conventions': 3, 'expression-ideas': 4,
    'algebra': 1, 'advanced-math': 2, 'problem-solving': 3, 'data-analysis': 3, 'geometry': 4
  };
  var SAT_DIFF = { easy: 1, medium: 2, hard: 3, elite: 4 };
  var SAT_SKILLS = {
    'words in context': 1, 'text structure & purpose': 2, 'text structure and purpose': 2, 'cross-text connections': 3,
    'central ideas': 1, 'evidence': 2, 'inferences': 3,
    'boundaries': 1, 'form & sense': 2,
    'transitions': 1, 'rhetorical synthesis': 2
  };
  Ufq.satOrder = function (list) {
    var rows = (list || []).map(function (q, i) {
      var eng = !!q.english;
      return {
        q: q, i: i,
        sec: eng ? 0 : 1,
        dom: SAT_DOMAIN_RANK[q.slug] || 9,
        sk: eng ? (SAT_SKILLS[String(q.dbSkill || q._skill || '').toLowerCase()] || 9) : 0,
        fig: eng && q.fig ? 1 : 0,
        d: SAT_DIFF[q.diff || q._diff] || 2
      };
    });
    rows.sort(function (a, b) {
      return (a.sec - b.sec) || (a.dom - b.dom) || (a.sk - b.sk) || (a.fig - b.fig) || (a.d - b.d) || (a.i - b.i);
    });
    return rows.map(function (r) { return r.q; });
  };

  /* options: { slugs: ['algebra', ...] (empty = all Math), count: 10, pred: only prediction-test questions }
     Draws random questions from the whole bank (multiple choice and written). */
  Ufq.loadQuestions = function (o) {
    o = o || {};
    var all = o.count === 'all';
    var want = all ? 100000 : Math.max(1, Math.min(Number(o.count) || 10, 120));
    var slugs = [].concat.apply([], (o.slugs || []).map(function (x) { return SLUG_OF_NAME[x] || [x]; }));
    var isDesmos = slugs.indexOf('desmos') > -1;
    var isPred = slugs.indexOf('prediction') > -1; /* the Learning page's "Prediction" track: hard Math */
    var pred = o.pred ? '&is_prediction=eq.true' : '';
    if (isDesmos || isPred || !slugs.length) slugs = Ufq.slugsOf('math');
    var kw = String(o.q || '').trim().replace(/[*%(),]/g, ' ').trim();
    var kwFilter = kw ? '&question_text=ilike.*' + encodeURIComponent(kw) + '*' : '';
    /* one English skill, from the Learning Hub */
    var sk = String(o.skill || '').trim().replace(/[*%(),]/g, ' ').trim();
    if (sk) kwFilter = '&skill=ilike.' + encodeURIComponent(sk) + '*';
    return Ufq.subjects().then(function (subjects) {
      var chosen = subjects.filter(function (x) { return slugs.indexOf(x.slug) > -1; });
      return Promise.all(chosen.map(function (x) { return countOf(x.id, o.hard || isPred, o.pred).then(function (n) { return { sub: x, n: n }; }); })).then(function (pools) {
        pools = pools.filter(function (p) { return p.n > 0; });
        var total = pools.reduce(function (t, p) { return t + p.n; }, 0);
        if (!total) return [];
        if (all) {
          var hq = ((o.hard || isPred) ? '&difficulty=in.(hard,elite)' : '') + pred;
          var pageOf = function (p, from) {
            return Ufq.rest('/rest/v1/questions?select=' + QCOLS + '&subject_id=eq.' + p.sub.id + hq + '&order=id&limit=1000&offset=' + from).then(function (rows) {
              rows = rows || [];
              var mapped = rows.map(function (q) { return toQuestion(q, p.sub); }).filter(Boolean);
              return rows.length === 1000 ? pageOf(p, from + 1000).then(function (rest) { return mapped.concat(rest); }) : mapped;
            });
          };
          return Promise.all(pools.map(function (p) { return pageOf(p, 0); })).then(function (lists) { return Ufq.satOrder(shuffle([].concat.apply([], lists))); });
        }
        var got = {}, out = [], rounds = 0;
        var hardQ = ((o.hard || isPred) ? '&difficulty=in.(hard,elite)' : '') + pred;
        function round(useKw) {
          rounds++;
          var need = want - out.length + 6, jobs = [];
          pools.forEach(function (p) {
            var k = Math.min(p.n, Math.ceil(need * p.n / total) + 2);
            if (k <= 0) return;
            var start = useKw ? 0 : Math.floor(Math.random() * Math.max(1, p.n - k + 1));
            var lim = useKw ? (sk ? 200 : Math.min(40, want * 2)) : k;
            jobs.push(Ufq.rest('/rest/v1/questions?select=' + QCOLS + '&subject_id=eq.' + p.sub.id + hardQ + (useKw ? kwFilter : '') + '&order=id&limit=' + lim + '&offset=' + start)
              .then(function (rows) { return (rows || []).map(function (q) { return { q: q, sub: p.sub }; }); }));
          });
          return Promise.all(jobs).then(function (lists) {
            var all = shuffle([].concat.apply([], lists));
            all.forEach(function (it) {
              if (got[it.q.id] || out.length >= want) return;
              var q = toQuestion(it.q, it.sub); if (!q) return;
              got[it.q.id] = 1; out.push(q);
            });
            return out.length < want && rounds < 4 ? round(false) : Ufq.satOrder(out);
          });
        }
        return round(!!kwFilter);
      });
    });
  };


  /* how many questions the bank holds per subject: { algebra: 724, ... }
     Counting takes one request per subject, so the last counts are remembered: shown at once, recounted after 10 minutes.
     Without onFresh (Admin) they are always counted. */
  var counting = {}; /* one count at a time, shared by everything on the page */
  function counts(name, pred, onFresh) {
    var old = onFresh && savedGet(name);
    if (old && Date.now() - old.t < 600000) return Promise.resolve(old.v);
    var live = counting[name] || (counting[name] = Ufq.subjects().then(function (subs) {
      return Promise.all(subs.map(function (x) { return countOf(x.id, false, pred).then(function (n) { return [x.slug, n]; }); }));
    }).then(function (pairs) {
      var o = {}, any = false; pairs.forEach(function (p) { o[p[0]] = p[1]; if (p[1]) any = true; });
      if (any) savedPut(name, o);
      delete counting[name];
      return o;
    }, function (e) { delete counting[name]; throw e; }));
    if (!old) return live;
    live.then(function (v) { if (JSON.stringify(v) !== JSON.stringify(old.v)) onFresh(v); }).catch(function () { /* the saved counts stay */ });
    return Promise.resolve(old.v);
  }
  Ufq.bankCounts = function (onFresh) { return counts('bank', false, onFresh); };
  /* prediction-test questions per subject slug (all zero before the 20261209 migration) */
  Ufq.predictionCounts = function (onFresh) { return counts('prediction', true, onFresh); };

  /* No cover screen: the page animates in at once. When the numbers arrive later the charts grow again,
     otherwise they would have finished while still empty. Headings and cards are left alone: fading
     them out and in again looked like the page loading twice. */
  Ufq.cover = function () {
    var t0 = Date.now();
    return function () {
      if (Date.now() - t0 < 250 || !document.getAnimations) return;
      var sv = null; try { sv = JSON.parse(localStorage.getItem('ufq_settings') || 'null'); } catch (e) { /* ignore */ }
      if ((sv && sv.motion) || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
      setTimeout(function () {
        document.getAnimations().forEach(function (a) { if (/^(barUp|grow|ring|cnt)$/.test(a.animationName || '')) { a.currentTime = 0; a.play(); } });
      }, 40);
    };
  };
  /* the one loading screen: shown only while a question set is being prepared */
  Ufq.loader = function () {
    var id = 'ufq-loader';
    if (!document.getElementById('ufq-loader-css')) {
      var st = document.createElement('style'); st.id = 'ufq-loader-css';
      st.textContent = '@keyframes ufqLIn{from{opacity:0}}@keyframes ufqLogo{0%,100%{transform:translateY(0);opacity:.85}50%{transform:translateY(-6px);opacity:1}}@keyframes ufqBar{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}'
        + '#ufq-loader{position:fixed;inset:0;z-index:2147483000;background:#FFFFFF;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;animation:ufqLIn .2s ease both;transition:opacity .28s ease}'
        + '#ufq-loader b{font:italic 500 54px/1 "Newsreader",Georgia,serif;color:#003049;animation:ufqLogo 1.4s ease-in-out infinite}#ufq-loader b i{color:#C1121F;font-style:normal}'
        + '#ufq-loader span{display:block;width:120px;height:3px;border-radius:3px;background:#E3E9EE;overflow:hidden}#ufq-loader span::after{content:"";display:block;width:40%;height:100%;border-radius:3px;background:#C1121F;animation:ufqBar 1.1s cubic-bezier(.4,0,.2,1) infinite}';
      (document.head || document.documentElement).appendChild(st);
    }
    var old = document.getElementById(id); if (old) old.remove();
    var c = document.createElement('div'); c.id = id; c.setAttribute('aria-hidden', 'true'); c.innerHTML = '<b>Ufq<i>.</i></b><span></span>';
    (document.body || document.documentElement).appendChild(c);
    var t0 = Date.now();
    return function () { var wait = Math.max(0, 450 - (Date.now() - t0)); setTimeout(function () { c.style.opacity = '0'; setTimeout(function () { c.remove(); }, 300); }, wait); };
  };
  var DOMAIN_INDEX = { 'Algebra': 0, 'Advanced Math': 1, 'Problem Solving': 2, 'Data Analysis': 2, 'Geometry': 3 };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* real practice attempts, newest first, in the shape the History page uses */
  /* One section of the SAT on the 200-800 scale, from how many it got right in its two modules.
     The result screen and the history both use this, so a mock shows the same number everywhere.
     Practice sets are never turned into a score: they show a percentage. */
  Ufq.satSection = function (ok, len, variant) {
    var r = ok / Math.max(1, len);
    if (variant === 'easy') return Math.max(200, Math.min(630, 200 + Math.round(r * 43) * 10));
    return Math.max(200, Math.min(800, 200 + Math.round(Math.pow(r, 0.90) * 60) * 10));
  };
  /* the mock score of a history row: what was saved with it, or an estimate for mocks saved before that */
  Ufq.mockScaled = function (h) {
    if (h.mock && h.mock.s) return { score: h.mock.s, max: h.mock.max || 800, rw: h.mock.rw, math: h.mock.math };
    var single = /\((English|Math)\)\s*$/.test(h.t || '');
    var sec = Ufq.satSection(h.sc, h.max, 'hard');
    return single ? { score: sec, max: 800 } : { score: sec * 2, max: 1600 };
  };
  Ufq.history = function () {
    return Ufq.rest('/rest/v1/practice_tests?select=id,title,subject,score,total,duration,taken_at,mock:answers->0->mock&order=taken_at.desc&limit=200').then(function (rows) {
      var list = rows.map(function (r, i) {
        var d = new Date(r.taken_at);
        var acc = r.total ? Math.round(r.score / r.total * 100) : 0;
        var dom = [0, 0, 0, 0]; var di = DOMAIN_INDEX[r.subject]; if (di !== undefined) dom[di] = acc;
        var row = { id: i + 1, rid: r.id, d: MON[d.getMonth()] + ' ' + d.getDate(), t: r.title, ty: r.subject === 'SAT' ? 'mock' : 'practice', acc: acc, min: Math.max(1, Number(r.duration) || 1), sc: r.score, max: r.total, ts: d.getTime(), subject: r.subject, dom: dom, answers: null, note: 'Saved from your practice set.', mock: r.mock && typeof r.mock === 'object' ? r.mock : null };
        /* a mock has a real SAT score: scaled on its own scale (800 for one section, 1600 for both), and norm on the 200-800 scale for comparing with the target */
        if (row.ty === 'mock') { var ms = Ufq.mockScaled(row); row.scaled = ms.score; row.smax = ms.max; row.norm = Math.round(ms.score / (ms.max / 800)); }
        return row;
      });
      list.forEach(function (x, i) {
        var prev = list.slice(i + 1).find(function (y) { return y.subject === x.subject; });
        x.delta = prev ? (x.acc - prev.acc >= 0 ? '+' : '') + (x.acc - prev.acc) : 'First';
      });
      return list;
    });
  };


  var GROUPS = { 'Algebra': 'Algebra', 'Geometry': 'Geometry & Trig', 'Advanced Math': 'Advanced Math', 'Problem Solving': 'Problem-Solving & Data', 'Data Analysis': 'Problem-Solving & Data', 'Information and Ideas': 'Information and Ideas', 'Craft and Structure': 'Craft and Structure', 'Expression of Ideas': 'Expression of Ideas', 'Standard English Conventions': 'Standard English Conventions', 'English': 'Information and Ideas' };
  function ago(ts) {
    var d = Math.floor((Date.now() - ts) / 86400000);
    return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 7 ? d + ' days ago' : d < 14 ? '1 week ago' : Math.floor(d / 7) + ' weeks ago';
  }
  /* open mistakes from saved attempts, in the Mistakes page's row shape:
     [type, domain, when, stem, 'B · yours', 'C · right', why, streak, question id] */
  /* the saved answers are the heavy part of an attempt: only the latest 40 attempts are fetched, once per page */
  Ufq.recentAnswers = function (limit) {
    if (limit || !Ufq._ansP || Date.now() - Ufq._ansT > 20000) {
      Ufq._ansT = Date.now();
      Ufq._ansP = Ufq.rest('/rest/v1/practice_tests?select=id,answers&order=taken_at.desc&limit=' + (limit || 40)).then(function (rows) { var m = {}; (rows || []).forEach(function (r) { m[r.id] = r.answers; }); return m; }).catch(function () { return {}; });
    }
    return Ufq._ansP;
  };
  Ufq.mistakes = function (given, limit) {
    return Promise.all([given ? Promise.resolve(given) : Ufq.history(), Ufq.recentAnswers(limit)]).then(function (res) {
      var list = res[0]; list.forEach(function (t) { if (!t.answers && res[1][t.rid]) t.answers = res[1][t.rid]; });
      return list;
    }).then(function (list) {
      /* newest first: count the right answers since the last miss; two in a row clears it */
      var streak = {}, closed = {}, out = [], unknown = [];
      list.forEach(function (t) {
        (t.answers || []).forEach(function (a) {
          var q = a && a.question; if (!q || !q.id || closed[q.id]) return;
          if (a.correct) { streak[q.id] = (streak[q.id] || 0) + 1; if (streak[q.id] >= 2) closed[q.id] = 1; return; }
          closed[q.id] = 1;
          var opts = Array.isArray(q.options) ? q.options : [];
          var wr = q.question_type === 'written';
          var mine = (a.selected === null || a.selected === undefined || a.selected === '') ? '—' : wr ? String(a.selected) : 'ABCD'[a.selected] + ' · ' + opts[a.selected];
          var right = wr ? String(q.explanation || '') : 'ABCD'[q.correct_index] + ' · ' + opts[q.correct_index];
          var why = wr ? 'The correct answer is ' + (q.explanation || '') + '.' : (String(q.explanation || '').split(/(?<=[.!?])\s+(?=[A-Z])/)[0] || 'Open the review for this question to see the steps.');
          var shown = (q.passage ? Ufq.paragraphs(q.passage) : '') + String(q.question_text || ''); if (q.image_url) { var sp2 = Ufq.figNote(shown); shown = sp2.stem + '<div><img src="' + String(q.image_url).replace(/"/g, '') + '" alt="Figure" loading="lazy" decoding="async"></div>' + (sp2.note ? '<p style="text-align:center">' + sp2.note + '</p>' : ''); }
          var group = t.subject === 'English' ? null : GROUPS[t.subject];
          var row = [mine === '—' ? 'time' : 'concept', group || 'Algebra', ago(t.ts), shown, mine, right, why, streak[q.id] || 0, q.id];
          if (!group) unknown.push(row);
          out.push(row);
        });
      });
      /* mixed sets and mock tests do not say which domain a question is from: ask the bank */
      return domainsOf(unknown).then(function () { return out; });
    });
  };
  function domainsOf(rows) {
    if (!rows.length) return Promise.resolve();
    var ids = rows.map(function (r) { return r[8]; }), chunks = [];
    for (var i = 0; i < ids.length; i += 60) chunks.push(ids.slice(i, i + 60));
    return Ufq.subjects().then(function (subjects) {
      var title = {}; subjects.forEach(function (x) { title[x.id] = x.title; });
      return Promise.all(chunks.map(function (c) { return Ufq.rest('/rest/v1/questions?select=id,subject_id&id=in.(' + c.join(',') + ')&limit=100'); })).then(function (parts) {
        var of = {}; parts.forEach(function (list) { (list || []).forEach(function (q) { of[q.id] = GROUPS[title[q.subject_id]]; }); });
        rows.forEach(function (r) { if (of[r[8]]) r[1] = of[r[8]]; });
      });
    }).catch(function () { /* keep the default group */ });
  }


  /* ---------------- login streak + dashboard numbers ---------------- */
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  Ufq.today = function () { return ymd(new Date()); };
  Ufq.trackLogin = function () {
    var u = Ufq.user(); if (!u) return;
    var today = Ufq.today(), key = 'ufq_login_' + u.id;
    try { if (localStorage.getItem(key) === today) return; } catch (e) { /* storage blocked */ }
    Ufq.rest('/rest/v1/login_streaks?on_conflict=user_id,login_date', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ user_id: u.id, login_date: today }) })
      .then(function () { try { localStorage.setItem(key, today); } catch (e) { /* ignore */ } }).catch(function () { /* will retry next visit */ });
  };
  Ufq.goal = function () {
    var g = null; try { g = JSON.parse(localStorage.getItem('ufq_goal') || 'null'); } catch (e) { g = null; }
    return { target: g && g.target ? Number(g.target) : 750, date: g && g.date ? g.date : '' };
  };
  var STAGE_AT = [0, 400, 550, 700];
  function stageOf(score) { return score >= 700 ? 3 : score >= 550 ? 2 : score >= 400 ? 1 : 0; }
  var DOMAINS = [
    { name: 'Algebra', slugs: ['algebra'], q: 'algebra' },
    { name: 'Advanced Math', slugs: ['advanced-math'], q: 'advanced-math' },
    { name: 'Problem-Solving & Data', slugs: ['problem-solving', 'data-analysis'], q: 'problem-solving,data-analysis' },
    { name: 'Geometry & Trig', slugs: ['geometry'], q: 'geometry' },
  ];
  /* everything the Dashboard shows, from the user's real activity */
  Ufq.dashboard = function () {
    return Promise.all([
      Ufq.subjects(),
      Ufq.rest('/rest/v1/user_scores?select=subject_id,score'),
      Ufq.history(),
      Ufq.rest('/rest/v1/login_streaks?select=login_date&order=login_date.desc&limit=500'),
      Ufq.recentAnswers(),
    ]).then(function (r) {
      var subjects = r[0], scores = r[1] || [], hist = r[2] || [], logins = r[3] || [];
      var idSlug = {}; subjects.forEach(function (x) { idSlug[x.id] = x.slug; });
      var bySlug = {}; scores.forEach(function (x) { bySlug[idSlug[x.subject_id]] = x.score; });
      var domains = DOMAINS.map(function (d) {
        var vals = d.slugs.map(function (sl) { return bySlug[sl]; }).filter(function (v) { return v !== undefined; });
        var score = vals.length ? Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : 0;
        return { name: d.name, q: d.q, score: score, started: vals.length > 0, stage: stageOf(score) };
      });
      var weakest = domains.slice().sort(function (a, b) { return a.score - b.score; })[0];
      var days = {}; logins.forEach(function (x) { days[x.login_date] = 1; });
      hist.forEach(function (h) { days[ymd(new Date(h.ts))] = 1; });
      var today = Ufq.today();
      days[today] = 1;
      var keys = Object.keys(days).sort();
      var cur = Ufq.freezeStreak(days).cur;
      var longest = 0, run = 0, prev = null;
      keys.forEach(function (k) { var t = new Date(k + 'T00:00:00'); if (prev && Math.round((t - prev) / 86400000) === 1) run++; else run = 1; if (run > longest) longest = run; prev = t; });
      var join = keys[0] || today;
      var weekIn = 0; for (var i = 0; i < 7; i++) { var dd = new Date(); dd.setDate(dd.getDate() - i); if (days[ymd(dd)]) weekIn++; }
      var now = Date.now(), wk = 7 * 86400000;
      var thisW = hist.filter(function (h) { return now - h.ts < wk; }), lastW = hist.filter(function (h) { return now - h.ts >= wk && now - h.ts < 2 * wk; });
      var pct = function (list) { var t = list.reduce(function (a, h) { return a + h.max; }, 0), c = list.reduce(function (a, h) { return a + h.sc; }, 0); return t ? Math.round(c / t * 100) : null; };
      return Ufq.mistakes(hist).then(function (mis) {
        return { domains: domains, weakest: weakest, days: days, join: join, today: today, streak: cur, longest: longest, weekIn: weekIn, signedIn: keys.length, since: Math.max(1, Math.round((new Date(today + 'T00:00:00') - new Date(join + 'T00:00:00')) / 86400000) + 1), history: hist, last: hist[0] || null, accWeek: pct(thisW), accPrev: pct(lastW), mistakes: mis.length };
      });
    });
  };
  /* onFresh: show the last numbers immediately and pass the new ones when they arrive */
  (function () {
    var raw = Ufq.dashboard;
    Ufq.dashboard = function (fresh, onFresh) {
      if (fresh || !Ufq._dashP || Date.now() - Ufq._dashT >= 20000) {
        Ufq._dashT = Date.now();
        Ufq._dashP = raw().then(function (R) { savedPut('dash2', R); return R; });
        Ufq._dashP.catch(function () { Ufq._dashT = 0; });
      }
      var live = Ufq._dashP, old = !fresh && onFresh && savedGet('dash2');
      if (!old) return live;
      var shown = Object.assign({}, old.v, { today: Ufq.today() });
      live.then(function (R) { if (JSON.stringify(R) !== JSON.stringify(shown)) onFresh(R); }).catch(function () { /* offline: the saved copy stays */ });
      return Promise.resolve(shown);
    };
  })();
  /* remove the design's sample-only areas and fix role-based links */
  var hideAdmin = document.createElement('style'); hideAdmin.textContent = 'a.nv[href="/admin"],a.nv[href="/teacher"]{display:none!important}.drawer,.dlg,.dlg *{scrollbar-width:none}.drawer::-webkit-scrollbar,.dlg::-webkit-scrollbar,.dlg *::-webkit-scrollbar{display:none}'; (document.head || document.documentElement).appendChild(hideAdmin);
  /* The role is remembered, so the Admin entry is in the side menu from the first paint instead of
     popping in after the profile request on every page. The request below still has the last word. */
  var adminStyle = null;
  function setAdminLink(on) {
    if (on && !adminStyle) {
      adminStyle = document.createElement('style');
      adminStyle.textContent = 'a.nv[href="/admin"],a.nv[href="/teacher"]{display:flex!important}';
      (document.head || document.documentElement).appendChild(adminStyle);
    } else if (!on && adminStyle) { adminStyle.remove(); adminStyle = null; }
  }
  var STAFF = { admin: 1, owner: 1, teacher: 1, editor: 1 };
  function showAdminLink(role) {
    var ok = !!STAFF[role];
    try { localStorage.setItem('ufq_role', JSON.stringify({ id: (Ufq.user() || {}).id || '', role: ok ? role : '' })); } catch (e) { /* storage blocked */ }
    setAdminLink(ok);
    return ok;
  }
  try {
    var cr = JSON.parse(localStorage.getItem('ufq_role') || 'null');
    if (cr && cr.id && Ufq.user() && cr.id === Ufq.user().id && STAFF[cr.role]) setAdminLink(true);
  } catch (e) { /* no remembered role */ }
  if (Ufq.isSignedIn()) {
    /* app pages ask once, below, together with the suspended flag */
    if (!page || PUBLIC[page]) {
      Ufq.rest('/rest/v1/profiles?select=role&id=eq.' + (Ufq.user() || {}).id).then(function (rows) { showAdminLink(rows && rows[0] && rows[0].role); }).catch(function () { /* not an admin */ });
    }
    Ufq.trackLogin();
  }


  /* saved preferences (Settings page) that apply everywhere */
  Ufq.applyPrefs = function () {
    var sv = null; try { sv = JSON.parse(localStorage.getItem('ufq_settings') || 'null'); } catch (e) { sv = null; }
    var el = document.getElementById('ufq-prefs');
    if (!el) { el = document.createElement('style'); el.id = 'ufq-prefs'; (document.head || document.documentElement).appendChild(el); }
    /* once only: a looping effect cut to a thousandth of a second would flicker instead of stopping */
    el.textContent = sv && sv.motion ? '*,*::before,*::after{animation-duration:.001s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:.001s!important}#ufq-snow{display:none!important}' : '';
  };
  Ufq.applyPrefs();


  /* ---------------- plan, mock tests, notifications ---------------- */
  var MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  /* weeks between the join date and the test month chosen in the goal (14 when unknown) */
  Ufq.plan = function (R) {
    var g = Ufq.goal(), join = new Date(((R && R.join) || Ufq.today()) + 'T00:00:00'), now = new Date();
    var total = 14, test = null;
    var m = /^([A-Za-z]{3}) (\d{4})$/.exec(g.date || '');
    if (m && MONTHS[m[1]] !== undefined) { test = new Date(Number(m[2]), MONTHS[m[1]], 15); total = Math.max(4, Math.min(30, Math.ceil((test - join) / 604800000))); }
    var week = Math.max(1, Math.min(total, Math.floor((now - join) / 604800000) + 1));
    return { total: total, week: week, daysLeft: test ? Math.max(0, Math.round((test - now) / 86400000)) : null };
  };
  /* paged read of a PostgREST list (the API returns at most 1000 rows per request); the path needs a stable &order= */
  Ufq.restAll = function (path) {
    var out = [];
    function go(off) { return Ufq.rest(path + '&limit=1000&offset=' + off).then(function (rows) { out = out.concat(rows || []); return rows && rows.length === 1000 ? go(off + 1000) : out; }); }
    return go(0);
  };
  /* ---------------- adaptive mock tests: Module 1, then a harder or an easier Module 2 ---------------- */
  Ufq.satTests = function () {
    function numOf(s) { var m = /(\d+)/.exec(String(s || '')); return m ? Number(m[1]) : 99999; }
    return Promise.all([
      rpc('get_mock_tests_summary', {}).catch(function () {
        return Promise.all([
          Ufq.rest('/rest/v1/mock_tests?select=id,title,module_size,difficulty_tier,created_at&order=created_at.asc&limit=500'),
          Ufq.restAll('/rest/v1/mock_test_questions?select=test_id,module&order=id'),
        ]).then(function (x) {
          var cnt = {}; (x[1] || []).forEach(function (q) { var c = cnt[q.test_id] = cnt[q.test_id] || {}; c[q.module] = (c[q.module] || 0) + 1; });
          return (x[0] || []).filter(function (t) { var c = cnt[t.id] || {}; return c.m1 && c.m2_hard && c.m2_easy; }).map(function (t) {
            var c = cnt[t.id];
            return { id: t.id, title: t.title, module_size: t.module_size, difficulty_tier: t.difficulty_tier, m1_count: c.m1, m2_hard_count: c.m2_hard, m2_easy_count: c.m2_easy };
          });
        });
      }),
      Ufq.rest('/rest/v1/practice_tests?select=id,title,score,total,taken_at&subject=eq.SAT&order=taken_at.desc&limit=200').catch(function () { return []; }),
    ]).then(function (r) {
      var rows = r[0] || [], atts = r[1] || [];
      return rows.map(function (t) {
        var att = atts.filter(function (a) { return a.title === t.title || (a.title && a.title.indexOf(t.title + ' (') === 0); })[0] || null;
        var mathQ = Number(t.m1_count || 22) + Math.max(Number(t.m2_hard_count || 22), Number(t.m2_easy_count || 22));
        return {
          id: t.id,
          title: t.title,
          tier: t.difficulty_tier || 'Medium',
          questions: 54 + mathQ,
          mathQuestions: mathQ,
          size: t.module_size || 22,
          attempt: att
        };
      }).sort(function (a, b) { return numOf(a.title) - numOf(b.title); });
    });
  };
  /* questions by id, keeping the given order (used to resume a saved practice set) */
  Ufq.questionsByIds = function (ids) {
    return Ufq.subjects().then(function (subjects) {
      var subs = {}; subjects.forEach(function (x) { subs[x.id] = x; });
      var chunks = []; for (var i = 0; i < ids.length; i += 60) chunks.push(ids.slice(i, i + 60));
      return Promise.all(chunks.map(function (c) { return Ufq.rest('/rest/v1/questions?select=' + QCOLS + '&id=in.(' + c.join(',') + ')&limit=100'); })).then(function (parts) {
        var by = {}; parts.forEach(function (rows) { (rows || []).forEach(function (q) { by[q.id] = q; }); });
        return ids.map(function (id) { return by[id]; }).filter(Boolean).map(function (q) { return toQuestion(q, subs[q.subject_id] || { title: 'Math' }); }).filter(Boolean);
      });
    });
  };
  /* ---- saved practice progress ("Save & archive"): database first, this browser as a fallback ---- */
  function lsGet(k, d) { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  Ufq.newId = function () { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); };
  Ufq.saveProgress = function (p) {
    var uid = (Ufq.user() || {}).id; if (!uid) return Promise.reject(new Error('Not signed in'));
    var row = { id: p.id, user_id: uid, title: p.title, total: p.total, answered: p.answered, state: p.state, updated_at: new Date().toISOString() };
    var idx = lsGet('ufq_progress_idx_' + uid, []).filter(function (x) { return x.id !== p.id; });
    idx.unshift({ id: p.id, title: p.title, total: p.total, answered: p.answered, updated_at: row.updated_at });
    lsSet('ufq_progress_idx_' + uid, idx); lsSet('ufq_progress_' + p.id, p.state);
    return Ufq.rest('/rest/v1/practice_progress?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) }).catch(function () { /* table missing: saved in this browser only */ });
  };
  Ufq.progressList = function () {
    var uid = (Ufq.user() || {}).id; if (!uid) return Promise.resolve([]);
    var local = lsGet('ufq_progress_idx_' + uid, []);
    return Ufq.rest('/rest/v1/practice_progress?select=id,title,total,answered,updated_at&order=updated_at.desc&limit=20').then(function (rows) {
      var seen = {}; rows.forEach(function (r) { seen[r.id] = 1; });
      return rows.concat(local.filter(function (x) { return !seen[x.id]; }));
    }).catch(function () { return local; });
  };
  Ufq.loadProgress = function (id) {
    return Ufq.rest('/rest/v1/practice_progress?select=state&id=eq.' + id).then(function (rows) { return rows && rows[0] ? rows[0].state : lsGet('ufq_progress_' + id, null); }).catch(function () { return lsGet('ufq_progress_' + id, null); });
  };
  Ufq.deleteProgress = function (id) {
    var uid = (Ufq.user() || {}).id;
    lsSet('ufq_progress_idx_' + uid, lsGet('ufq_progress_idx_' + uid, []).filter(function (x) { return x.id !== id; }));
    try { localStorage.removeItem('ufq_progress_' + id); } catch (e) { /* ignore */ }
    return Ufq.rest('/rest/v1/practice_progress?id=eq.' + id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(function () { /* ignore */ });
  };
  Ufq.mockInfo = function (id) { return Ufq.rest('/rest/v1/mock_tests?select=id,title,module_size&id=eq.' + id).then(function (rows) { return rows && rows[0] || null; }); };
  /* mod: 'm1' | 'm2_hard' | 'm2_easy' -> questions in SAT order (domain, then easy -> hard), ready for the practice screen */
  Ufq.mockModule = function (testId, mod) {
    return Promise.all([Ufq.subjects(), Ufq.rest('/rest/v1/mock_test_questions?select=position,question_id&test_id=eq.' + testId + '&module=eq.' + mod + '&order=position&limit=1000')]).then(function (r) {
      var subs = {}; r[0].forEach(function (x) { subs[x.id] = x; });
      var ids = (r[1] || []).map(function (x) { return x.question_id; });
      if (!ids.length) return [];
      return Ufq.rest('/rest/v1/questions?select=' + QCOLS + '&id=in.(' + ids.join(',') + ')&limit=1000').then(function (rows) {
        var by = {}; rows.forEach(function (q) { by[q.id] = q; });
        return Ufq.satOrder(ids.map(function (id) { return by[id]; })
          .filter(Boolean)
          .map(function (q) { return toQuestion(q, subs[q.subject_id] || { title: 'Math' }); })
          .filter(Boolean));
      });
    });
  };
  var _engBankP = null;
  function loadEnglishBank() {
    if (_engBankP) return _engBankP;
    _engBankP = Ufq.subjects().then(function (subs) {
      var engSubs = subs.filter(function (x) { return !!ENGLISH[x.slug]; });
      var pageOf = function (sub, from) {
        return Ufq.rest('/rest/v1/questions?select=' + QCOLS + '&subject_id=eq.' + sub.id + '&order=id&limit=1000&offset=' + from).then(function (rows) {
          rows = rows || [];
          var mapped = rows.map(function (q) {
            var tq = toQuestion(q, sub);
            if (tq) { tq._diff = q.difficulty || 'medium'; tq._slug = sub.slug; tq._skill = q.skill || ''; }
            return tq;
          }).filter(Boolean);
          return rows.length === 1000 ? pageOf(sub, from + 1000).then(function (rest) { return mapped.concat(rest); }) : mapped;
        });
      };
      return Promise.all(engSubs.map(function (s) { return pageOf(s, 0); })).then(function (lists) {
        var bySlug = {}; engSubs.forEach(function (s, i) { bySlug[s.slug] = lists[i] || []; });
        return bySlug;
      });
    }).catch(function (err) { _engBankP = null; throw err; });
    return _engBankP;
  }
  function seededRng(seedStr) {
    var h = 2166136261;
    for (var i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () { h += 0x6D2B79F5; var t = Math.imul(h ^ (h >>> 15), 1 | h); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  /* mod: 'rw_m1' | 'rw_m2_hard' | 'rw_m2_easy' -> deterministic non-repeating 27-question SAT R&W module ordered by domain, skill, and easy -> medium -> hard */
  Ufq.mockEnglishModule = function (testId, mod, testTitle) {
    return Promise.all([
      loadEnglishBank(),
      testTitle ? Promise.resolve(testTitle) : Ufq.mockInfo(testId).then(function (inf) { return (inf && inf.title) || ''; }).catch(function () { return ''; })
    ]).then(function (res) {
      var bySlug = res[0];
      var mNum = /(\d+)/.exec(String(res[1] || ''));
      var testIdx = mNum ? Math.max(0, Number(mNum[1]) - 1) : Math.floor(seededRng(String(testId || 'mock'))() * 100);
      var shuffledPool = function (arr, df) {
        var sub = arr.filter(function (q) { return q._diff === df; }).slice();
        var rng = seededRng('pool:' + df);
        for (var i = sub.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var tmp = sub[i]; sub[i] = sub[j]; sub[j] = tmp; }
        return sub;
      };
      var takeFrom = function (pool, count, used, offsetSteps, out) {
        var len = pool.length;
        if (!len || count <= 0) return;
        var start = (offsetSteps * count) % len;
        var taken = 0;
        for (var k = 0; k < len && taken < count; k++) {
          var q = pool[(start + k) % len];
          if (!used[q.id]) { used[q.id] = 1; out.push(q); taken++; }
        }
      };
      var pickDomain = function (arr, total, used, step, quota, fallbackOrder) {
        if (!arr || !arr.length) return [];
        var out = [];
        ['easy', 'medium', 'hard'].forEach(function (df) {
          if (quota[df]) takeFrom(shuffledPool(arr, df), quota[df], used, step, out);
        });
        if (out.length < total) {
          fallbackOrder.forEach(function (df) {
            if (out.length < total) takeFrom(shuffledPool(arr, df), total - out.length, used, step, out);
          });
        }
        return Ufq.satOrder(out);
      };
      var buildMod = function (used, counts, step, quotas, fallbackOrder) {
        var order = ['craft-structure', 'information-ideas', 'english-conventions', 'expression-ideas'];
        var out = [];
        order.forEach(function (sl) {
          var total = counts[sl];
          out = out.concat(pickDomain(bySlug[sl] || [], total, used, step, quotas[total], fallbackOrder));
        });
        return out;
      };
      var counts = { 'craft-structure': 7, 'information-ideas': 7, 'english-conventions': 7, 'expression-ideas': 6 };
      var m1Quotas = { 7: { easy: 2, medium: 3, hard: 2 }, 6: { easy: 2, medium: 2, hard: 2 } };
      var hardQuotas = { 7: { easy: 1, medium: 2, hard: 4 }, 6: { easy: 1, medium: 2, hard: 3 } };
      var easyQuotas = { 7: { easy: 4, medium: 2, hard: 1 }, 6: { easy: 3, medium: 2, hard: 1 } };
      var used = {};
      var m1 = buildMod(used, counts, testIdx, m1Quotas, ['medium', 'easy', 'hard']);
      if (mod === 'rw_m1') return m1;
      if (mod === 'rw_m2_hard') return buildMod(used, counts, testIdx + 100, hardQuotas, ['hard', 'medium', 'easy']);
      return buildMod(used, counts, testIdx + 200, easyQuotas, ['easy', 'medium', 'hard']);
    });
  };
  function agoMin(ts) {
    var m = Math.round((Date.now() - ts) / 60000);
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : m < 2880 ? 'Yesterday' : Math.round(m / 1440) + ' days ago';
  }
  /* notifications worked out from the user's own activity */
  Ufq.notifications = function (R, tests, deadlines) {
    var out = [], id = 0, g = function (ts) { return Date.now() - ts < 86400000 ? 'Today' : 'Earlier'; };
    var wk = R.weakest, plan = Ufq.plan(R);
    var doneToday = (R.history || []).some(function (h) { return Ufq.today() === ymd(new Date(h.ts)); });
    if (!doneToday) out.push({ id: ++id, key: 'today-' + Ufq.today(), k: 'plan', t: 'Today’s session is waiting', s: (wk ? wk.name : 'Mixed practice') + ' — ten questions, about 15 minutes.', when: 'Today', g: 'Today', unread: true, href: '/practice/session?n=10' + (wk ? '&d=' + wk.q : ''), cta: 'Start session' });
    if (R.last) out.push({ id: ++id, key: 'last-' + R.last.rid, k: 'test', t: R.last.t + ': ' + R.last.sc + '/' + R.last.max, s: 'Your latest attempt was saved. Open History to see every answer.', when: agoMin(R.last.ts), g: g(R.last.ts), unread: true, href: '/history', cta: 'Open history' });
    if (R.streak >= 2) out.push({ id: ++id, key: 'streak-' + R.streak, k: 'streak', t: R.streak + '-day streak', s: 'You have studied ' + R.streak + ' days in a row. Longest so far: ' + R.longest + '.', when: 'Today', g: 'Today', unread: true, href: '/dashboard', cta: 'See progress' });
    if (R.mistakes) out.push({ id: ++id, key: 'mist-' + R.mistakes, k: 'mistake', t: R.mistakes + ' mistake' + (R.mistakes === 1 ? '' : 's') + ' ready to redo', s: 'Practice them again to clear them from your log.', when: 'Today', g: 'Today', unread: true, href: '/mistakes', cta: 'Redo mistakes' });
    var ready = (tests || []).filter(function (t) { return !t.attempt; })[0];
    if (ready) out.push({ id: ++id, key: 'mock-' + ready.id, k: 'test', t: ready.title + ' is ready', s: 'A full-length test with ' + ready.questions + ' questions.', when: 'Available', g: 'Earlier', unread: true, href: '/mock-tests', cta: 'Open mock tests' });
    (deadlines || []).forEach(function (d) {
      var due = new Date(String(d.due_date) + 'T00:00:00'), t0 = new Date(); t0.setHours(0, 0, 0, 0);
      var left = Math.round((due.getTime() - t0.getTime()) / 86400000);
      if (!(left >= 0 && left <= 14)) return;
      var bucket = left <= 1 ? 1 : left <= 3 ? 3 : left <= 7 ? 7 : 14;
      out.push({ id: ++id, key: 'dl-' + d.id + '-' + bucket, k: 'plan', t: (d.kind || 'Deadline') + ' deadline: ' + d.uni_name, s: left === 0 ? 'Due today.' : left === 1 ? 'Due tomorrow.' : 'Due in ' + left + ' days.', when: left === 0 ? 'Today' : left + ' d', g: 'Today', unread: true, href: '/universities', cta: 'Open deadlines' });
    });
    out.push({ id: ++id, key: 'week-' + plan.week, k: 'plan', t: 'Week ' + plan.week + ' of ' + plan.total, s: plan.daysLeft !== null ? plan.daysLeft + ' days to your test. Keep the pace.' : 'Set your test date in Settings to see the countdown.', when: 'This week', g: 'Earlier', unread: true, href: '/plan', cta: 'Open plan' });
    var readSet = {}; try { readSet = JSON.parse(localStorage.getItem('ufq_notif_read') || '{}'); } catch (e) { readSet = {}; }
    var dropped = {}; try { dropped = JSON.parse(localStorage.getItem('ufq_notif_gone') || '{}'); } catch (e) { dropped = {}; }
    return out.filter(function (n) { return !dropped[n.key]; }).map(function (n) { n.unread = !readSet[n.key]; return n; });
  };
  Ufq.notifState = function (items, gone) {
    var read = {}, drop = {}; try { read = JSON.parse(localStorage.getItem('ufq_notif_read') || '{}'); drop = JSON.parse(localStorage.getItem('ufq_notif_gone') || '{}'); } catch (e) { /* ignore */ }
    items.forEach(function (n) { if (!n.unread) read[n.key] = 1; else delete read[n.key]; });
    (gone || []).forEach(function (k) { drop[k] = 1; });
    try { localStorage.setItem('ufq_notif_read', JSON.stringify(read)); localStorage.setItem('ufq_notif_gone', JSON.stringify(drop)); } catch (e) { /* ignore */ }
  };
  /* streak with the weekly freeze: one missed day per calendar week (Mon-Sun) does not break the run.
     Today not being done yet never breaks it. */
  Ufq.freezeStreak = function (days) {
    var weekOf = function (d) { var m = new Date(d); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return ymd(m); };
    var d = new Date(), used = {}, cur = 0;
    if (!days[ymd(d)]) d.setDate(d.getDate() - 1);
    for (;;) {
      if (days[ymd(d)]) cur++;
      else {
        var before = new Date(d); before.setDate(before.getDate() - 1);
        if (!used[weekOf(d)] && days[ymd(before)]) used[weekOf(d)] = 1; else break;
      }
      d.setDate(d.getDate() - 1);
    }
    return { cur: cur, usedThisWeek: !!used[weekOf(new Date())] };
  };
  /* sidebar: real target line, initial, streak-freeze count, Teacher nav, XP/level */
  var decR = null, decObs = null, decXp = null;
  try {
    var uid0 = (Ufq.user() || {}).id || '';
    var xpC = uid0 ? JSON.parse(localStorage.getItem('ufq_xp_cache_' + uid0) || 'null') : null;
    if (xpC && typeof xpC.xp === 'number') decXp = xpC.xp;
  } catch (e) { /* ignore */ }
  Ufq.decorate = function (R) {
    if (R) decR = R;
    var g = Ufq.goal();
    var xpTag = decXp != null ? (' · Lvl ' + (Math.floor(decXp / 200) + 1) + ' (' + decXp + ' XP)') : '';
    var line = 'Target ' + g.target + (g.date ? ' · ' + g.date.replace(/ \d{4}$/, '') : '') + xpTag;
    var init = ((Ufq.displayName() || 'U').trim()[0] || 'U').toUpperCase();
    var apply = function () {
      document.querySelectorAll('a.nv[href="/admin"]').forEach(function (adm) {
        if (adm.parentNode && !adm.parentNode.querySelector('a.nv[href="/teacher"]')) {
          var t = document.createElement('a');
          t.className = 'nv' + (location.pathname === '/teacher' ? ' act' : '');
          t.href = '/teacher';
          t.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg><span>Teacher</span>';
          adm.parentNode.insertBefore(t, adm);
        }
      });
      document.querySelectorAll('a.acct').forEach(function (a) {
        var spans = a.querySelectorAll('span');
        if (spans[0] && spans[0].textContent !== init) spans[0].textContent = init;
        spans.forEach(function (sp) { if (/^Target \d+/.test(sp.textContent) && sp.textContent !== line) sp.textContent = line; });
      });
      if (decXp != null) {
        var badge = 'Lvl ' + (Math.floor(decXp / 200) + 1) + ' · ' + decXp + ' XP →';
        document.querySelectorAll('[data-ufq-xp]').forEach(function (el) { if (el.textContent !== badge) el.textContent = badge; });
      }
      if (decR && decR.days) {
        var left = (Ufq.freezeStreak(decR.days).usedThisWeek ? 0 : 1) + ' left';
        document.querySelectorAll('[data-ufq="freeze"]').forEach(function (fr) { if (fr.textContent !== left) fr.textContent = left; });
      }
      if (document.documentElement.getAttribute('data-theme') === 'dark' && page !== 'MockTest' && document.body) {
        var LIGHT_BG = { 'rgb(255, 255, 255)': 1, 'rgb(244, 246, 248)': 1, 'rgb(238, 242, 245)': 1, 'rgb(241, 244, 247)': 1, 'rgb(250, 251, 252)': 1 };
        var DARK_FG = { 'rgb(0, 48, 73)': 1, 'rgb(15, 23, 42)': 1, 'rgb(30, 41, 59)': 1, 'rgb(51, 65, 85)': 1 };
        document.body.querySelectorAll('[style]').forEach(function (el) {
          if (el.closest('.side.dk, .pdf-viewer, .dcg-container, [data-ufq-pdf]') || el.classList.contains('shell') || el.classList.contains('nv') || el.tagName === 'SVG' || el.tagName === 'IMG') return;
          var bg = el.style.backgroundColor || '';
          var fg = el.style.color || '';
          var wantBg = LIGHT_BG[bg] && !el.closest('[style*="246, 221, 176"]') ? '1' : '';
          var wantMiss = bg === 'rgb(252, 233, 230)' ? '1' : '';
          var wantFg = DARK_FG[fg] && bg !== 'rgb(246, 221, 176)' && !el.closest('[style*="246, 221, 176"]') ? '1' : '';
          var wantMuted = fg.indexOf('rgba(0, 48, 73,') === 0 ? '1' : '';
          var wantAcc = fg === 'rgb(120, 0, 0)' ? '1' : '';
          if (wantBg) { if (el.getAttribute('data-ufq-dk-bg') !== '1') el.setAttribute('data-ufq-dk-bg', '1'); }
          else if (el.hasAttribute('data-ufq-dk-bg')) el.removeAttribute('data-ufq-dk-bg');
          if (wantMiss) { if (el.getAttribute('data-ufq-dk-missed') !== '1') el.setAttribute('data-ufq-dk-missed', '1'); }
          else if (el.hasAttribute('data-ufq-dk-missed')) el.removeAttribute('data-ufq-dk-missed');
          if (wantFg) { if (el.getAttribute('data-ufq-dk-fg') !== '1') el.setAttribute('data-ufq-dk-fg', '1'); }
          else if (el.hasAttribute('data-ufq-dk-fg')) el.removeAttribute('data-ufq-dk-fg');
          if (wantMuted) { if (el.getAttribute('data-ufq-dk-muted') !== '1') el.setAttribute('data-ufq-dk-muted', '1'); }
          else if (el.hasAttribute('data-ufq-dk-muted')) el.removeAttribute('data-ufq-dk-muted');
          if (wantAcc) { if (el.getAttribute('data-ufq-dk-accent') !== '1') el.setAttribute('data-ufq-dk-accent', '1'); }
          else if (el.hasAttribute('data-ufq-dk-accent')) el.removeAttribute('data-ufq-dk-accent');
        });
      } else if (document.body) {
        document.body.querySelectorAll('[data-ufq-dk-bg],[data-ufq-dk-missed],[data-ufq-dk-fg],[data-ufq-dk-muted],[data-ufq-dk-accent]').forEach(function (el) {
          el.removeAttribute('data-ufq-dk-bg');
          el.removeAttribute('data-ufq-dk-missed');
          el.removeAttribute('data-ufq-dk-fg');
          el.removeAttribute('data-ufq-dk-muted');
          el.removeAttribute('data-ufq-dk-accent');
        });
      }
    };
    apply();
    if (!decObs) { decObs = new MutationObserver(apply); decObs.observe(document.documentElement, { childList: true, subtree: true, characterData: true }); }
  };
  if (Ufq.isSignedIn() && page && !PUBLIC[page]) {
    /* the initial and the target line need no request: draw them at once, the sign-in days follow */
    Ufq.decorate(null);
    /* the side menu only needs the sign-in days, not the whole dashboard */
    Ufq.rest('/rest/v1/login_streaks?select=login_date&order=login_date.desc&limit=500').then(function (rows) {
      var days = {}, join = Ufq.today(); (rows || []).forEach(function (x) { days[x.login_date] = 1; if (x.login_date < join) join = x.login_date; });
      Ufq.decorate({ days: days, join: join });
    }).catch(function () { Ufq.decorate(null); });
    Ufq.rest('/rest/v1/xp_events?select=xp&limit=500').then(function (rows) {
      if (!Array.isArray(rows)) return;
      var total = 0; rows.forEach(function (r) { total += Number(r.xp) || 0; });
      decXp = total;
      try { var uid1 = (Ufq.user() || {}).id; if (uid1) localStorage.setItem('ufq_xp_cache_' + uid1, JSON.stringify({ xp: total, t: Date.now() })); } catch (e) { /* ignore */ }
      Ufq.decorate(null);
    }).catch(function () { /* table may not be migrated yet */ });
  }
  /* every signed-in page: pick up a pending invite once, turn suspended accounts away, guard Admin */
  if (Ufq.isSignedIn() && page && !PUBLIC[page]) {
    var me0 = Ufq.user() || {};
    var claimed = ''; try { claimed = sessionStorage.getItem('ufq_claimed') || ''; } catch (e) { /* ignore */ }
    var claim = claimed === me0.id ? Promise.resolve() : Ufq.rest('/rest/v1/rpc/claim_invite', { method: 'POST', body: '{}' }).then(function () { try { sessionStorage.setItem('ufq_claimed', me0.id); } catch (e) { /* ignore */ } }).catch(function () { /* migration not applied yet */ });
    /* the role check does not wait for the invite: they run side by side, and the check repeats only when an invite was really picked up */
    var checkMe = function () {
      return Ufq.rest('/rest/v1/profiles?select=role,suspended&id=eq.' + me0.id).catch(function () { return Ufq.rest('/rest/v1/profiles?select=role&id=eq.' + me0.id); }).then(function (rows) {
        var row = rows && rows[0] || {};
        if (row.suspended) { Ufq.signOut('/auth?suspended=1'); return; }
        if (!showAdminLink(row.role) && page === 'Admin') location.replace('/dashboard');
      }).catch(function () { if (page === 'Admin') location.replace('/dashboard'); });
    };
    if (claimed === me0.id) checkMe();
    else if (page === 'Admin') claim.then(checkMe); /* Admin must know the role after the invite */
    else { checkMe(); claim.then(function () { return Ufq.rest('/rest/v1/profiles?select=role&id=eq.' + me0.id + '&_=1'); }).then(function (rows) { if (rows && rows[0]) showAdminLink(rows[0].role); }).catch(function () { /* ignore */ }); }
  }
  /* study reminders as browser notifications, shown while Ufq is open (no email service is connected) */
  Ufq.reminders = function () {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var st = {}; try { st = JSON.parse(localStorage.getItem('ufq_settings') || '{}'); } catch (e) { st = {}; }
    var today = Ufq.today();
    var sent = function (k) { try { return !!localStorage.getItem('ufq_sent_' + k); } catch (e) { return true; } };
    var notify = function (k, title, body, href) {
      if (sent(k)) return; try { localStorage.setItem('ufq_sent_' + k, '1'); } catch (e) { /* ignore */ }
      var n = new Notification(title, { body: body, tag: 'ufq-' + k, icon: '/favicon-64.png' });
      n.onclick = function () { window.focus(); location.assign(href); };
    };
    var wantDaily = st.remind !== false && !sent('d' + today), wantWeek = st.weekly !== false && new Date().getDay() === 0 && !sent('w' + today);
    if (wantDaily || wantWeek) {
      Ufq.history().then(function (hist) {
        var studied = hist.some(function (h) { return ymd(new Date(h.ts)) === today; });
        if (wantDaily && !studied) {
          var at = ['07:00', '18:00', '21:00'][st.time === undefined ? 1 : st.time] || '18:00';
          var when = new Date(); when.setHours(Number(at.slice(0, 2)), Number(at.slice(3)), 0, 0);
          setTimeout(function () { notify('d' + today, 'Time to study', 'Ten questions take about 15 minutes.', '/practice'); }, Math.max(0, when - new Date()));
        }
        if (wantWeek) { var n = hist.filter(function (h) { return Date.now() - h.ts < 7 * 86400000; }).length; notify('w' + today, 'Your week on Ufq', n + ' practice attempt' + (n === 1 ? '' : 's') + ' in the last 7 days. See your report.', '/report'); }
      }).catch(function () { /* try next visit */ });
    }
    if (st.mock !== false) Ufq.satTests().then(function (t) { var r = t.filter(function (x) { return !x.attempt; })[0]; if (r) notify('m' + r.id, r.title + ' is waiting', 'A mock test you have not taken yet.', '/mock-tests'); }).catch(function () { /* ignore */ });
  };
  if (Ufq.isSignedIn() && page && !PUBLIC[page] && page !== 'Practice') setTimeout(function () { Ufq.reminders(); }, 1500);
  /* ---------------- friends: online status, requests and duel invites on every page ---------------- */
  var fListeners = [], fSeen = {}, fOff = false, fTimer = null, fLast = null;
  var ACTIVITY = { Practice: 'Practising', Duel: 'In a duel', SpeedRound: 'Playing Speed Round', Survival: 'Playing Survival', Games: 'In Games', Friends: 'In Games', Community: 'In Community', Leaderboard: 'In Games', Lesson: 'In a lesson' };
  function frpc(name, args) { return Ufq.rest('/rest/v1/rpc/' + name, { method: 'POST', body: JSON.stringify(args || {}), keepCache: true }); }
  function invitePopup(inv) {
    popupCard('Duel invite from ' + inv.from, inv.from + ' invites you to a duel', [
      { label: 'Accept', primary: true, run: function (close, buttons) {
        buttons.forEach(function (x) { x.disabled = true; });
        frpc('invite_answer', { p_id: inv.id, p_accept: true }).then(function (r) {
          close();
          if (r && r.matchId) location.assign('/games/duel?match=' + r.matchId);
          else Ufq.toast(r && r.error === 'full' ? 'That match is full.' : 'That match is no longer open.');
        }).catch(function () { close(); Ufq.toast('Could not accept the invite.'); });
      } },
      { label: 'Decline', run: function (close) { close(); frpc('invite_answer', { p_id: inv.id, p_accept: false }).catch(function () { /* nothing to undo */ }); } },
    ], Math.max(5, 60 - (inv.age || 0)), String(inv.match || '').replace(/^· /, ''));
  }
  var NUDGE_TEXT = { play: 'Let’s play a duel!', study: 'Time to practise together?', gg: 'Good game!' }, nOff = false;
  function takeNudges() {
    if (nOff || page === 'Practice') return;
    frpc('friend_nudges_take').then(function (list) { (list || []).forEach(nudgePopup); }).catch(function () { nOff = true; /* older database */ });
  }
  function nudgePopup(n) {
    popupCard('Message from ' + n.from, n.from + ': ' + (NUDGE_TEXT[n.kind] || ''), [
      { label: 'Reply', primary: true, run: function (close) { close(); location.assign('/games/friends'); } },
      { label: 'Close', run: function (close) { close(); } },
    ], 20);
  }
  /* the corner card shared by invites and friends' messages */
  function popupCard(aria, heading, actions, seconds, subText) {
    var box = document.getElementById('ufq-invites');
    if (!box) { box = document.createElement('div'); box.id = 'ufq-invites'; box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483100;display:flex;flex-direction:column;gap:10px;width:min(340px,calc(100vw - 32px));font-family:"Inter Tight",system-ui,sans-serif'; document.body.appendChild(box); }
    if (!document.getElementById('ufq-inv-css')) { var st = document.createElement('style'); st.id = 'ufq-inv-css'; st.textContent = '@keyframes ufqInv{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}'; document.head.appendChild(st); }
    var card = document.createElement('div');
    card.setAttribute('role', 'alertdialog'); card.setAttribute('aria-label', aria);
    card.style.cssText = 'background:#003049;color:#fff;border-radius:18px;padding:16px;box-shadow:0 24px 50px -20px rgba(0,48,73,.7);display:flex;flex-direction:column;gap:10px;animation:ufqInv .35s cubic-bezier(.16,1,.3,1) both';
    var title = document.createElement('b'); title.textContent = heading; card.appendChild(title);
    if (subText) { var sub = document.createElement('span'); sub.textContent = subText; sub.style.cssText = 'font-size:13px;opacity:.75'; card.appendChild(sub); }
    var row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px'; card.appendChild(row);
    var timer = null, buttons = [], close = function () { clearTimeout(timer); card.remove(); };
    actions.forEach(function (a) {
      var x = document.createElement('button'); x.type = 'button'; x.textContent = a.label;
      x.style.cssText = 'flex:1;min-height:42px;border-radius:999px;border:0;cursor:pointer;font:600 14px "Inter Tight",sans-serif;color:#fff;background:' + (a.primary ? '#C1121F' : 'rgba(255,255,255,.14)');
      x.onclick = function () { a.run(close, buttons); }; buttons.push(x); row.appendChild(x);
    });
    timer = setTimeout(close, seconds * 1000);
    box.appendChild(card);
  }
  function fPing() {
    if (fOff) return Promise.resolve(null);
    return frpc('friends_ping', { p_activity: ACTIVITY[page] || 'On the site' }).then(function (r) {
      fLast = r;
      takeNudges();
      var quiet = page === 'Practice'; /* never interrupt a running question set or mock test */
      (r.invites || []).forEach(function (inv) { if (!quiet && !fSeen['i' + inv.id]) { fSeen['i' + inv.id] = 1; invitePopup(inv); } });
      (r.incoming || []).forEach(function (nick) {
        var k = 'ufq_req_' + nick, told = true; try { told = !!sessionStorage.getItem(k); sessionStorage.setItem(k, '1'); } catch (e) { /* ignore */ }
        if (!told && !quiet && page !== 'Friends') Ufq.toast(nick + ' sent you a friend request — see Games → Friends.', 'ok');
      });
      (r.declined || []).forEach(function (nick) { Ufq.toast(nick + ' declined your invite.'); });
      fListeners.forEach(function (fn) { try { fn(r); } catch (e) { /* ignore */ } });
      return r;
    }).catch(function (e) {
      if (/friends_ping|schema cache|PGRST202/i.test(String(e && e.message))) { fOff = true; if (page === 'Friends') Ufq.toast('Friends need one more setup step: run supabase/migrations/20261201_friends.sql.'); }
      return null;
    });
  }
  /* friend & live chat invite polling */
  var lcOff = false;
  function takeLiveChatInvites() {
    if (lcOff || page === 'Practice') return;
    frpc('livechat_invites_take').then(function (list) {
      (list || []).forEach(function (i) {
        popupCard('Live Chat invite from ' + i.from, i.from + ' invited you to join a call', [
          { label: 'Join', primary: true, run: function (close) { close(); location.assign('/meet/' + encodeURIComponent(i.roomCode)); } },
          { label: 'Not now', run: function (close) { close(); } },
        ], 90, i.title);
      });
    }).catch(function (e) { if (/livechat_|schema cache|PGRST202/i.test(String(e && e.message))) lcOff = true; });
  }
  Ufq.friends = {
    ping: fPing,
    last: function () { return fLast; },
    onUpdate: function (fn) { fListeners.push(fn); if (fLast) fn(fLast); return function () { fListeners = fListeners.filter(function (x) { return x !== fn; }); }; },
    send: function (name) { return frpc('friend_send', { p_username: name }); },
    respond: function (name, accept) { return frpc('friend_respond', { p_username: name, p_accept: accept }).then(fPing); },
    remove: function (name) { return frpc('friend_remove', { p_username: name }).then(fPing); },
    hub: function () { return frpc('friends_hub'); },
    people: function (q, offset) { return frpc('people_list', { p_q: q || '', p_offset: offset || 0 }); },
    dmOpen: function (name) { return frpc('dm_open', { p_username: name }); },
    dmList: function () { return frpc('dm_list'); },
    nudge: function (name, kind) { return frpc('friend_nudge', { p_username: name, p_kind: kind }); },
    invite: function (name, matchId) { return frpc('invite_send', { p_username: name, p_match: matchId }); },
    setUsername: function (name) {
      return Ufq.rest('/rest/v1/game_profiles?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: (Ufq.user() || {}).id, nick: name }) }).then(fPing);
    },
  };
  /* one name everywhere: the games nickname follows the profile name */
  function syncNickByHand(uid, name) {
    /* before 20261210_profile_names.sql is run the database only takes simple handles */
    var base = name.normalize('NFKD').replace(/\s+/g, '.').replace(/[^A-Za-z0-9._]/g, '').slice(0, 20);
    if (base.length < 3) return Promise.resolve('');
    return Ufq.rest('/rest/v1/game_profiles?select=nick&user_id=eq.' + uid).then(function (rows) {
      var cur = (rows && rows[0] && rows[0].nick) || '';
      if (cur === base || (cur.slice(0, 17) === base.slice(0, 17) && /\d\d$/.test(cur))) return cur;
      var put = function (nick) { return Ufq.rest('/rest/v1/game_profiles?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: uid, nick: nick }) }).then(function () { return nick; }); };
      return put(base).catch(function (e) { if (!/duplicate|unique/i.test(String(e && e.message))) throw e; return put(base.slice(0, 17) + (10 + Math.floor(Math.random() * 90))); });
    });
  }
  Ufq.syncNick = function () {
    var u = Ufq.user(); if (!u) return Promise.resolve('');
    return frpc('sync_my_nick').catch(function (e) {
      if (!/sync_my_nick|schema cache|PGRST202/i.test(String(e && e.message))) throw e;
      return syncNickByHand(u.id, Ufq.displayName() || '');
    });
  };
  if (Ufq.isSignedIn() && page && !PUBLIC[page]) {
    var nickKey = 'ufq_nick_' + (Ufq.user() || {}).id + '_' + Ufq.displayName(), nickDone = false;
    try { nickDone = !!sessionStorage.getItem(nickKey); } catch (e) { /* ignore */ }
    if (!nickDone) Ufq.syncNick().then(function () { try { sessionStorage.setItem(nickKey, '1'); } catch (e) { /* ignore */ } if (!fOff && page === 'Friends') fPing(); }).catch(function () { /* games are not set up yet: try again next page */ });
  }
  /* unread messages from friends are mentioned inside Games only */
  if (Ufq.isSignedIn() && page === 'Games') {
    setTimeout(function () {
      Ufq.friends.dmList().then(function (list) {
        var from = (list || []).filter(function (x) { return x.unread && !x.silenced; });
        if (from.length) Ufq.toast('New message from ' + from.map(function (x) { return x.nick; }).slice(0, 3).join(', ') + '. Open Friends to read it.', 'ok');
      }).catch(function () { /* the chat setup step has not been run */ });
    }, 1500);
  }
  if (Ufq.isSignedIn() && page && !PUBLIC[page]) {
    var loop = function () { clearTimeout(fTimer); takeLiveChatInvites(); fPing().then(function () { if (!fOff) fTimer = setTimeout(loop, document.hidden ? 60000 : 12000); }); };
    setTimeout(loop, 2500);
    function goOffline() {
      var s = read();
      if (!s || !s.access_token || !cfg.url || fOff) return;
      try {
        fetch(cfg.url + '/rest/v1/rpc/presence_offline', {
          method: 'POST', keepalive: true,
          headers: { apikey: cfg.key, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
          body: '{}'
        }).catch(function () {});
      } catch (e) {}
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !fOff) loop(); else if (document.hidden) goOffline(); });
    window.addEventListener('pagehide', goOffline);
  }
  /* "Back" buttons: return to the previous page of this site, or the given parent page when opened directly */
  var backCss = document.createElement('style');
  backCss.textContent = '.ufqback{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 16px;border-radius:999px;box-shadow:inset 0 0 0 1.5px rgba(0,48,73,.2);font:600 14px "Inter Tight",system-ui,sans-serif;color:#003049;text-decoration:none;background:#fff;width:max-content}.ufqback:hover{background:#F4F6F8}';
  (document.head || document.documentElement).appendChild(backCss);
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('[data-ufq-back]');
    if (!a) return;
    var sameSite = document.referrer && document.referrer.indexOf(location.origin) === 0 && document.referrer !== location.href;
    if (sameSite && history.length > 1) { e.preventDefault(); history.back(); }
  });

  if (page === 'Auth' && /[?&]suspended=1/.test(location.search)) setTimeout(function () { Ufq.toast('This account has been suspended. Contact your administrator.'); }, 400);

  /* everything this user has saved, as a downloadable file */
  Ufq.exportData = function () {
    return Promise.all([Ufq.rest('/rest/v1/practice_tests?select=*&order=taken_at.desc&limit=1000'), Ufq.rest('/rest/v1/login_streaks?select=login_date&order=login_date'), Ufq.rest('/rest/v1/user_scores?select=*')]).then(function (r) {
      var data = { account: { email: Ufq.email(), name: Ufq.displayName() }, goal: Ufq.goal(), attempts: r[0], login_days: (r[1] || []).map(function (x) { return x.login_date; }), scores: r[2] };
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ufq-my-data.json';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    });
  };
  /* removes the user's saved results (their sign-in itself can only be removed by an admin) and signs out */
  Ufq.deleteMyData = function () {
    var uid = (Ufq.user() || {}).id; if (!uid) return Promise.reject(new Error('Not signed in'));
    var del = function (t) { return Ufq.rest('/rest/v1/' + t + '?user_id=eq.' + uid, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); };
    return Promise.all(['practice_tests', 'user_scores', 'user_activity', 'login_streaks', 'user_total_scores', 'practice_progress'].map(del)).then(function () {
      ['ufq_goal', 'ufq_settings', 'ufq_notif_read', 'ufq_notif_gone', 'ufq_notif_prefs', 'ufq_login_' + uid].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } });
    });
  };


  /* ---------------- admin: everything the Admin page shows comes from the database ---------------- */
  var DOM_BY_SLUG = {}, SLUG_BY_DOM = {};
  Object.keys(Ufq.CATALOG).forEach(function (k) { Ufq.CATALOG[k].domains.forEach(function (d) { SLUG_BY_DOM[d.name] = d.slugs[0]; d.slugs.forEach(function (sl) { DOM_BY_SLUG[sl] = d.name; }); }); });
  var DOM_BY_TITLE = { 'Algebra': 'Algebra', 'Advanced Math': 'Advanced Math', 'Problem Solving': 'Problem-Solving & Data', 'Data Analysis': 'Problem-Solving & Data', 'Geometry': 'Geometry & Trig', 'Information and Ideas': 'Information and Ideas', 'Craft and Structure': 'Craft and Structure', 'Expression of Ideas': 'Expression of Ideas', 'Standard English Conventions': 'Standard English Conventions' };
  var DIFF_NUM = { easy: 1, medium: 2, hard: 3, elite: 3, mixing: 2 };
  var QSEL = '*';
  function adminQ(row, slugById, stats) {
    var mc = row.question_type !== 'written';
    var opts = Array.isArray(row.options) ? row.options : [];
    var st = stats && stats[row.id];
    var dom = DOM_BY_SLUG[slugById[row.subject_id]] || 'Algebra';
    return { id: row.id, stem: row.question_text, dom: dom, sec: ENGLISH[slugById[row.subject_id]] ? 'english' : 'math', sk: row.skill || dom, passage: row.passage || '', pred: !!row.is_prediction, slug: slugById[row.subject_id] || '', d: DIFF_NUM[row.difficulty] || 2, t: mc ? 'MC' : 'Grid',
      cr: st && st.attempts >= 3 ? Math.round(st.correct / st.attempts * 100) : 0, st: 'Live',
      ch: mc ? opts.concat(['', '', '', '']).slice(0, Math.max(4, opts.length)) : ['', '', '', ''], c: mc ? Math.max(0, row.correct_index) : 0, ans: mc ? '' : (row.explanation || ''), ex: mc ? (row.explanation || '') : '',
      img: row.image_url || '', lay: 'auto', iw: 0, ih: 0 };
  }
  var MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function rpc(name, args) { return Ufq.rest('/rest/v1/rpc/' + name, { method: 'POST', body: JSON.stringify(args || {}) }); }
  Ufq.adminRpc = rpc;

  /* o: { term, sec ('math'|'english'), dom, diff ('Easy'|'Medium'|'Hard'), pred } -> newest 400 matching questions */
  Ufq.adminQuestions = function (o, slugById, stats) {
    o = o || {};
    var q = '/rest/v1/questions?select=' + QSEL + '&order=created_at.desc&limit=400';
    if (o.term && o.term.trim().length >= 2) q += '&question_text=ilike.*' + encodeURIComponent(o.term.trim().replace(/[*%,()]/g, ' ')) + '*';
    if ((o.dom && o.dom !== 'All') || o.sec) {
      var ids = Object.keys(slugById).filter(function (id) { var sl = slugById[id]; return o.dom && o.dom !== 'All' ? DOM_BY_SLUG[sl] === o.dom : SLUGS[sl] === o.sec; });
      if (!ids.length) return Promise.resolve([]);
      q += '&subject_id=in.(' + ids.join(',') + ')';
    }
    if (o.pred) q += '&is_prediction=eq.true';
    if (o.diff && o.diff !== 'All') q += '&difficulty=in.(' + (o.diff === 'Easy' ? 'easy' : o.diff === 'Hard' ? 'hard,elite' : 'medium,mixing') + ')';
    return Ufq.rest(q).then(function (rows) { return rows.map(function (r) { return adminQ(r, slugById, stats); }); });
  };

  Ufq.adminLoad = function () {
    return Ufq.subjects().then(function (subs) {
      var slugById = {}, idBySlug = {}; subs.forEach(function (x) { slugById[x.id] = x.slug; idBySlug[x.slug] = x.id; });
      var me = Ufq.user() || {};
      var soft = function (p, d) { return p.catch(function () { return d; }); };
      return Promise.all([
        soft(rpc('get_all_profiles'), []),
        soft(rpc('get_all_practice_tests'), []),
        soft(rpc('get_all_logins'), []),
        soft(rpc('get_question_stats'), []),
        Ufq.bankCounts(),
        soft(Ufq.adminMocks(), { tests: [], rows: [] }),
        soft(Ufq.rest('/rest/v1/admin_audit?select=*&order=created_at.desc&limit=300'), []),
        soft(Ufq.rest('/rest/v1/invites?select=*&order=created_at.desc'), []),
        soft(rpc('get_all_presence'), []),
        soft(me.id ? Ufq.rest('/rest/v1/profiles?select=role,display_name,email&id=eq.' + encodeURIComponent(me.id)) : Promise.resolve([]), []),
      ]).then(function (r) {
        var profiles = r[0] || [], attempts = r[1] || [], logins = r[2] || [], statRows = r[3] || [], bank = r[4], sats = r[5] || [], audit = r[6] || [], invites = r[7] || [], presRows = r[8] || [], myProf = (r[9] && r[9][0]) || null;
        var presBy = {}; presRows.forEach(function (x) { if (x.user_id && x.last_seen) presBy[x.user_id] = new Date(x.last_seen).getTime(); });
        var stats = {}; statRows.forEach(function (x) { stats[x.question_id] = { attempts: Number(x.attempts), correct: Number(x.correct) }; });
        var total = Object.keys(bank).reduce(function (t, k) { return t + bank[k]; }, 0);
        var today = new Date(); var dayKey = function (d) { return ymd(d); };
        var loginsBy = {}; logins.forEach(function (l) { (loginsBy[l.user_id] = loginsBy[l.user_id] || {})[l.login_date] = 1; });
        var attBy = {}; attempts.forEach(function (a) { (attBy[a.user_id] = attBy[a.user_id] || []).push(a); });
        var streakOf = function (days) { var c = 0, d = new Date(); if (!days[dayKey(d)]) d.setDate(d.getDate() - 1); while (days[dayKey(d)]) { c++; d.setDate(d.getDate() - 1); } return c; };
        var users = profiles.map(function (p) {
          var mine = p.id === me.id, d = new Date(p.created_at), A = attBy[p.id] || [], days = loginsBy[p.id] || {};
          var presTs = presBy[p.id] || 0;
          var lastTs = Math.max.apply(null, [0, presTs].concat(A.map(function (a) { return new Date(a.taken_at).getTime(); }), Object.keys(days).map(function (k) { return new Date(k + 'T00:00:00').getTime(); })));
          var sumT = A.reduce(function (t, a) { return t + a.total; }, 0), sumC = A.reduce(function (t, a) { return t + a.score; }, 0);
          var best = A.reduce(function (m, a) { return Math.max(m, a.total ? Math.round(a.score / a.total * 800) : 0); }, 0);
          var isOnline = mine || (presTs && (Date.now() - presTs) <= 90000);
          var statusText = p.suspended ? 'Suspended' : isOnline ? 'Online' : lastTs ? ((Date.now() - lastTs) < 300000 ? 'Last seen recently' : 'Last seen ' + agoMin(lastTs)) : 'Never active';
          return { id: mine ? 1 : p.id, rid: p.id, n: mine ? 'You' : (p.display_name || (p.email || 'Student').split('@')[0]), e: p.email || '—',
            r: p.role === 'owner' ? 'Owner' : p.role === 'admin' ? 'Admin' : p.role === 'teacher' ? 'Teacher' : p.role === 'editor' ? 'Editor' : 'Student', s: statusText,
            j: MON3[d.getMonth()] + ' ' + d.getFullYear(), la: isOnline ? 'Now' : lastTs ? agoMin(lastTs) : 'Never', m: best || '—', k: Object.keys(days).length ? streakOf(days) : '—', qd: sumT || '—', ac: sumT ? Math.round(sumC / sumT * 100) + '%' : '—' };
        });
        invites.filter(function (i) { return !i.accepted; }).forEach(function (i) {
          users.push({ id: 'inv:' + i.email, rid: null, n: i.email.split('@')[0], e: i.email, r: i.role === 'admin' ? 'Admin' : i.role === 'teacher' ? 'Teacher' : i.role === 'editor' ? 'Editor' : 'Student', s: 'Invited', j: MON3[new Date(i.created_at).getMonth()] + ' ' + new Date(i.created_at).getFullYear(), la: 'Not yet', m: '—', k: '—', qd: '—', ac: '—' });
        });
        if (!users.some(function (u) { return u.id === 1; })) {
          var myRole = myProf && myProf.role ? (myProf.role === 'owner' ? 'Owner' : myProf.role === 'admin' ? 'Admin' : myProf.role === 'teacher' ? 'Teacher' : myProf.role === 'editor' ? 'Editor' : 'Student') : 'Admin';
          users.unshift({ id: 1, rid: me.id, n: 'You', e: (myProf && myProf.email) || me.email || '', r: myRole, s: 'Online', j: '—', la: 'Now', m: '—', k: '—', qd: '—', ac: '—' });
        }
        // charts
        var daysBack = function (n) { var d = new Date(); d.setDate(d.getDate() - n); return d; };
        var signSeries = []; for (var i = 29; i >= 0; i--) { var key = dayKey(daysBack(i)); signSeries.push(logins.filter(function (l) { return l.login_date === key; }).length); }
        var wau = []; for (var w = 7; w >= 0; w--) { var from = daysBack(w * 7 + 6), to = daysBack(w * 7), set = {}; logins.forEach(function (l) { var t = new Date(l.login_date + 'T00:00:00'); if (t >= new Date(ymd(from) + 'T00:00:00') && t <= new Date(ymd(to) + 'T23:59:59')) set[l.user_id] = 1; }); wau.push(Object.keys(set).length); }
        var wkAgo = Date.now() - 7 * 86400000, moAgo = Date.now() - 30 * 86400000;
        var week = attempts.filter(function (a) { return new Date(a.taken_at).getTime() > wkAgo; });
        /* the 200-800 distribution is the Math one, so Reading & Writing sets stay out of it */
        var engTitle = {}; Ufq.CATALOG.english.domains.forEach(function (d) { engTitle[d.name] = 1; }); engTitle.English = 1;
        var mathAtt = attempts.filter(function (a) { return !engTitle[a.subject]; });
        var scaled = mathAtt.filter(function (a) { return a.total && new Date(a.taken_at).getTime() > moAgo; }).map(function (a) { return Math.round(a.score / a.total * 800); });
        var avgScore = scaled.length ? Math.round(scaled.reduce(function (t, x) { return t + x; }, 0) / scaled.length) : 0;
        var activeWeek = {}; logins.forEach(function (l) { if (new Date(l.login_date + 'T00:00:00').getTime() > wkAgo) activeWeek[l.user_id] = 1; });
        var hist = []; for (var b = 200; b <= 750; b += 50) hist.push([String(b), mathAtt.filter(function (a) { if (!a.total) return false; var sc = Math.round(a.score / a.total * 800); return sc >= b && sc < b + 50 + (b === 750 ? 51 : 0); }).length]);
        var domAcc = Object.keys(SLUG_BY_DOM).map(function (name) {
          var A = attempts.filter(function (a) { return DOM_BY_TITLE[a.subject] === name; }), t = A.reduce(function (x, a) { return x + a.total; }, 0), c = A.reduce(function (x, a) { return x + a.score; }, 0);
          return [name, t ? Math.round(c / t * 100) : 0];
        });
        var hardIds = statRows.filter(function (x) { return Number(x.attempts) >= 3; }).sort(function (a, b2) { return a.correct / a.attempts - b2.correct / b2.attempts; }).slice(0, 5).map(function (x) { return x.question_id; });
        var hardP = hardIds.length ? soft(Ufq.rest('/rest/v1/questions?select=' + QSEL + '&id=in.(' + hardIds.join(',') + ')'), []) : Promise.resolve([]);
        var predP = soft(Ufq.predictionCounts(), {}), schemaP = Ufq.hasEnglishSchema();
        return Promise.all([Ufq.adminQuestions({ sec: 'math' }, slugById, stats), hardP, bank, predP, schemaP]).then(function (qr) {
          var questions = qr[0];
          var hardestQs = qr[1].map(function (r) { return adminQ(r, slugById, stats); }).sort(function (a, b2) { return a.cr - b2.cr; });
          var perTest = {}, used = {};
          (sats.rows || []).forEach(function (x) { var c = perTest[x.test_id] = perTest[x.test_id] || { m1: 0, m2_hard: 0, m2_easy: 0 }; c[x.module]++; used[x.question_id] = x.test_id; });
          var tests = (sats.tests || []).map(function (t) {
            var A = attempts.filter(function (a) { return a.subject === 'SAT' && a.title === t.title; });
            var avg = A.length ? Math.round(A.reduce(function (x, a) { return x + (a.total ? a.score / a.total : 0); }, 0) / A.length * 100) + '%' : '—';
            var c = perTest[t.id] || { m1: 0, m2_hard: 0, m2_easy: 0 };
            return { id: t.id, n: t.title, ty: 'Adaptive mock', st: c.m1 && c.m2_hard && c.m2_easy ? 'Published' : 'Incomplete', at: A.length, avg: avg, q: c.m1 + c.m2_hard + c.m2_easy, size: t.module_size, counts: c, mods: [] };
          });
          var aud = audit.map(function (a) { return { who: a.who_name || 'Admin', a: a.action, k: a.kind || 'Content', t: agoMin(new Date(a.created_at).getTime()) }; });
          return { questions: questions, bankBySlug: qr[2], predBySlug: qr[3], schema: qr[4], total: total, users: users, tests: tests, used: used, slugByIdX: slugById, idBySlug: idBySlug, slugById: slugById, stats: stats, aud: aud,
            kpi: { students: profiles.filter(function (p) { return p.role === 'user'; }).length, active: Object.keys(activeWeek).length, tests7: week.length, avgScore: avgScore },
            sig: signSeries, wau: wau, hist: hist, domAcc: domAcc, hardest: hardestQs };
        });
      });
    });
  };
  Ufq.adminLog = function (action, kind) {
    var me = Ufq.user() || {};
    return Ufq.rest('/rest/v1/admin_audit', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ who: me.id, who_name: Ufq.displayName() || me.email || 'Admin', action: action, kind: kind || 'Content' }) }).catch(function () { /* log is best effort */ });
  };
  Ufq.announcements = function (force) {
    var CK = 'ufq_ann_cache';
    if (!force) {
      try {
        var raw = localStorage.getItem(CK);
        if (raw) {
          var c = JSON.parse(raw);
          if (c && c.t && (Date.now() - c.t) < 300000 && Array.isArray(c.v)) return Promise.resolve(c.v);
        }
      } catch (e) {}
    }
    return Ufq.rest('/rest/v1/announcements?select=*&active=eq.true&order=created_at.desc')
      .then(function (rows) {
        var now = Date.now();
        var list = (rows || []).filter(function (a) {
          if (a.starts_at && new Date(a.starts_at).getTime() > now) return false;
          if (a.ends_at && new Date(a.ends_at).getTime() < now) return false;
          return true;
        });
        try { localStorage.setItem(CK, JSON.stringify({ t: now, v: list })); } catch (e) {}
        return list;
      })
      .catch(function () { return []; });
  };
  (function () {
    var DK = 'ufq_ann_dismissed';
    var SK = 'ufq_ann_seen_sent';
    function getList(k) {
      try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; }
    }
    function pushList(k, id) {
      var list = getList(k);
      if (list.indexOf(id) < 0) list.push(id);
      try { localStorage.setItem(k, JSON.stringify(list.slice(-100))); } catch (e) {}
    }
    function markSeen(id, dismissed) {
      if (!id) return;
      rpc('announcement_seen', { p_id: id, p_dismissed: !!dismissed }).catch(function () {});
    }
    function renderBanners() {
      var host = document.getElementById('ufq-announcements');
      if (!host || !Ufq.isSignedIn()) return;
      var uid = (Ufq.user() || {}).id;
      Promise.all([
        Ufq.announcements(),
        uid ? Ufq.rest('/rest/v1/profiles?select=role&id=eq.' + uid, { keepCache: true }).catch(function () { return []; }) : Promise.resolve([])
      ]).then(function (res) {
        var list = res[0] || [], prof = res[1] && res[1][0];
        var role = (prof && prof.role) || 'user';
        var dismissed = getList(DK);
        var seenSent = getList(SK);
        var visible = list.filter(function (a) {
          if (dismissed.indexOf(a.id) >= 0) return false;
          if (!a.audience || a.audience === 'all') return true;
          if (a.audience === 'students') return role === 'user';
          if (a.audience === 'teachers') return role === 'teacher' || role === 'admin' || role === 'owner';
          return true;
        });
        host.textContent = '';
        if (!visible.length) return;
        var wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;width:100%';
        visible.forEach(function (a) {
          var tone = a.level === 'warning' || a.level === 'warn'
            ? { bg: '#F6DDB0', fg: '#780000', bd: '#780000' }
            : a.level === 'success'
            ? { bg: '#003049', fg: '#F1F4F7', bd: '#003049' }
            : { bg: '#669BBC', fg: '#003049', bd: '#003049' };
          var bar = document.createElement('div');
          bar.setAttribute('role', 'status');
          bar.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:12px 16px;border-radius:14px;background:' + tone.bg + ';color:' + tone.fg + ';border:1px solid ' + tone.bd + '33;font-size:14px;line-height:1.4';
          var txt = document.createElement('div');
          txt.style.cssText = 'display:flex;flex-direction:column;gap:2px;min-width:0;flex:1';
          if (a.title) {
            var b = document.createElement('b');
            b.textContent = a.title;
            txt.appendChild(b);
          }
          if (a.body) {
            var sp = document.createElement('span');
            sp.textContent = a.body;
            txt.appendChild(sp);
          }
          var close = document.createElement('button');
          close.type = 'button';
          close.setAttribute('aria-label', 'Dismiss announcement');
          close.textContent = '×';
          close.style.cssText = 'background:transparent;border:none;color:inherit;font-size:20px;line-height:1;cursor:pointer;padding:0 4px;opacity:.75;flex:none';
          close.onclick = function () {
            pushList(DK, a.id);
            markSeen(a.id, true);
            bar.remove();
            if (!wrap.children.length) host.textContent = '';
          };
          bar.appendChild(txt);
          bar.appendChild(close);
          wrap.appendChild(bar);
          if (seenSent.indexOf(a.id) < 0) {
            pushList(SK, a.id);
            markSeen(a.id, false);
          }
        });
        host.appendChild(wrap);
      }).catch(function () {});
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderBanners);
    else setTimeout(renderBanners, 0);
  })();
  function classifyRpcErr(err) {
    var msg = String((err && err.message) || err || 'Request failed');
    var missing = /PGRST202|404|Could not find the function/i.test(msg);
    var authErr = /Not authorized|403|401/i.test(msg);
    return { ok: false, rows: [], missing: missing, authErr: authErr, err: msg };
  }
  Ufq.adminAnalyticsV2 = function () {
    return Promise.all([
      rpc('admin_retention').then(function (r) { return { ok: true, rows: Array.isArray(r) ? r : [], missing: false, authErr: false, err: '' }; }).catch(classifyRpcErr),
      rpc('admin_funnel').then(function (r) { return { ok: true, rows: r && Array.isArray(r.steps) ? r.steps : [], missing: false, authErr: false, err: '' }; }).catch(classifyRpcErr),
    ]).then(function (res) {
      return { ok: res[0].ok || res[1].ok, retentionState: res[0], funnelState: res[1], retention: res[0].rows, funnel: res[1].rows };
    });
  };
  Ufq.adminUserDetail = function (userId) {
    if (!userId) return Promise.resolve(null);
    return rpc('admin_user_detail', { target: userId });
  };
  Ufq.adminAiUsage = function (days) {
    return rpc('admin_ai_usage', { p_days: days || 30 });
  };
  Ufq.adminBadgeCounts = function () {
    return Promise.all([
      rpc('feedback_counts').catch(function () { return null; }),
      rpc('chat_reports_list').catch(function () { return null; }),
    ]).then(function (res) {
      var fb = res[0], rep = res[1];
      var fbNew = fb && typeof fb.new === 'number' ? fb.new : (Array.isArray(fb) && fb[0] && typeof fb[0].new === 'number' ? fb[0].new : 0);
      var repList = rep && Array.isArray(rep.reports) ? rep.reports : (Array.isArray(rep) ? rep : []);
      return { feedbackNew: fbNew, reports: repList.length };
    });
  };
  /* true once supabase/migrations/20261209_english_prediction.sql has run */
  Ufq.hasEnglishSchema = function () {
    return Ufq.rest('/rest/v1/questions?select=passage,skill,is_prediction&limit=1').then(function () { return true; }, function () { return false; });
  };
  var NEEDS_SQL = 'Run supabase/migrations/20261209_english_prediction.sql in Supabase first.';
  function questionBody(e, idBySlug, schema) {
    var mc = e.t === 'MC';
    /* keep "data-analysis" questions where they are when the domain did not change */
    var slug = e.slug && DOM_BY_SLUG[e.slug] === e.dom ? e.slug : SLUG_BY_DOM[e.dom];
    if (!slug || !idBySlug[slug] || (!schema && (ENGLISH[slug] || e.pred))) throw new Error(NEEDS_SQL);
    var body = { question_text: e.stem, options: mc ? e.ch.filter(function (x) { return String(x).trim() !== ''; }) : [], correct_index: mc ? e.c : -1, question_type: mc ? 'multiple_choice' : 'written', explanation: mc ? (e.ex || '') : (e.ans || ''), image_url: e.img || '', difficulty: e.d === 1 ? 'easy' : e.d === 3 ? 'hard' : 'medium', subject_id: idBySlug[slug] };
    if (schema) { body.passage = String(e.passage || '').trim() || null; var sk = String(e.sk || '').trim(); body.skill = sk && sk !== e.dom ? sk : null; body.is_prediction = !!e.pred; }
    return body;
  }
  function clearBank() { counting = {}; savedForget('bank'); savedForget('prediction'); }
  Ufq.adminSaveQuestion = function (e, idBySlug) {
    var isNew = !e.id;
    return Ufq.hasEnglishSchema().then(function (schema) {
      var body = questionBody(e, idBySlug, schema);
      clearBank();
    var isNew = !e.id || /^Q-/.test(String(e.id));
      if (isNew) return Ufq.rest('/rest/v1/questions', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(body) }).then(function (rows) { return rows[0]; });
      return Ufq.rest('/rest/v1/questions?id=eq.' + e.id, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(body) }).then(function (rows) { if (!rows || !rows[0]) throw new Error('Nothing was saved — check that your account is still an admin.'); return rows[0]; });
    });
  };
  Ufq.adminSetPrediction = function (id, on) {
    return Ufq.rest('/rest/v1/questions?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ is_prediction: !!on }) })
      .then(function (rows) { if (!rows || !rows[0]) throw new Error('Nothing was saved — check that your account is still an admin.'); return rows[0]; }, function (err) { throw /is_prediction|PGRST20|schema cache|42703/i.test(err.message) ? new Error(NEEDS_SQL) : err; });
  };
  /* bulk import. Reads the format in content/ufq/*.json; extra fields: domain, passage, explanation, skill, prediction.
     Returns { rows (ready to insert), errors (one line per rejected item) }; nothing is written here. */
  Ufq.adminParseImport = function (list, defaults, idBySlug, schema) {
    var rows = [], errors = [];
    var domOf = function (v) { var k = String(v || '').trim().toLowerCase(); return Object.keys(SLUG_BY_DOM).filter(function (n) { return n.toLowerCase() === k || SLUG_BY_DOM[n] === k; })[0] || (DOM_BY_SLUG[k] || ''); };
    (Array.isArray(list) ? list : []).forEach(function (x, i) {
      var tag = 'Item ' + ((x && x.qno) || i + 1) + ': ';
      if (!x || typeof x !== 'object') { errors.push(tag + 'not a question.'); return; }
      var stem = String(x.question_text || '').trim();
      var written = x.type === 'written' || x.question_type === 'written';
      var opts = Array.isArray(x.options) ? x.options.map(function (o) { return String(o).trim(); }) : [];
      var c = typeof x.correct === 'number' ? x.correct : 'ABCD'.indexOf(String(x.correct || '').trim().toUpperCase().charAt(0) || '?');
      var ans = String(x.correct_answer || '').trim();
      var dom = x.domain ? domOf(x.domain) : defaults.dom;
      if (!stem) { errors.push(tag + 'question_text is empty.'); return; }
      if (!dom) { errors.push(tag + 'unknown domain "' + x.domain + '".'); return; }
      if (x.image_file || x.image) { errors.push(tag + 'needs a picture — add it by hand with “New question”.'); return; }
      if (written && !ans) { errors.push(tag + 'written answer without correct_answer.'); return; }
      if (!written && (opts.length !== 4 || opts.some(function (o) { return !o; }) || c < 0 || c > 3)) { errors.push(tag + 'needs 4 options and a correct letter A–D.'); return; }
      var diff = String(x.difficulty || 'medium').toLowerCase();
      try {
        rows.push(questionBody({ stem: stem, t: written ? 'Grid' : 'MC', ch: opts, c: c, ans: ans, ex: String(x.explanation || ''), img: x.image_url || '', d: diff === 'easy' ? 1 : diff === 'hard' ? 3 : 2, dom: dom, passage: x.passage, sk: x.skill, pred: x.prediction === undefined ? defaults.pred : !!x.prediction }, idBySlug, schema));
      } catch (err) { errors.push(tag + err.message); }
    });
    return { rows: rows, errors: errors };
  };
  Ufq.adminImport = function (rows) {
    clearBank();
    var done = 0;
    var next = function (from) {
      if (from >= rows.length) return Promise.resolve(done);
      var part = rows.slice(from, from + 100);
      return Ufq.rest('/rest/v1/questions', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(part) })
        .then(function () { done += part.length; return next(from + 100); }, function (err) { err.done = done; throw err; });
    };
    return next(0);
  };
  Ufq.adminDeleteQuestion = function (id) { clearBank(); return Ufq.rest('/rest/v1/questions?id=eq.' + id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); };
  Ufq.setRole = function (profileId, role) { return rpc('set_user_role', { target_user_id: profileId, new_role: role === 'Admin' ? 'admin' : role === 'Owner' ? 'owner' : role === 'Teacher' ? 'teacher' : role === 'Editor' ? 'editor' : 'user' }); };
  Ufq.adminSuspend = function (profileId, flag) { return rpc('admin_set_suspended', { target: profileId, flag: flag }); };
  Ufq.adminRemove = function (profileId) { return rpc('admin_remove_user', { target: profileId }); };
  Ufq.adminTransfer = function (profileId) { return rpc('transfer_ownership', { new_owner: profileId }); };
  Ufq.adminInvite = function (email, role) {
    var me = Ufq.user() || {};
    return Ufq.rest('/rest/v1/invites?on_conflict=email', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ email: email.toLowerCase(), role: role === 'Admin' ? 'admin' : role === 'Teacher' ? 'teacher' : role === 'Editor' ? 'editor' : 'user', invited_by: me.id, accepted: false }) }).then(function () {
      var link = location.origin + '/auth';
      location.href = 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent('You are invited to Ufq') + '&body=' + encodeURIComponent('Hi!\n\nI invited you to Ufq as ' + (role === 'Admin' ? 'an Admin' : role === 'Teacher' ? 'a Teacher' : role === 'Editor' ? 'an Editor' : 'a Student') + '. Sign up with this email address here:\n' + link + '\n');
    });
  };
  /* the whole bank, light, for the mock-test builder */
  /* the mock-test builder: mock tests are Math, so only Math questions can be picked */
  Ufq.adminBank = function (slugById, stats) { return Ufq.restAll('/rest/v1/questions?select=' + QSEL + '&order=id').then(function (rows) { return rows.map(function (r) { return adminQ(r, slugById, stats); }).filter(function (q) { return q.sec === 'math'; }); }); };
  /* video lessons: shown on the Lesson page, managed in Admin */
  Ufq.videos = function () { return Ufq.rest('/rest/v1/videos?select=id,title,description,video_url,video_type,thumbnail_url,subject_id,track,topic_tag,order_index&order=order_index.asc,created_at.asc&limit=500'); };
  Ufq.addVideo = function (v) { return Ufq.rest('/rest/v1/videos', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(v) }).then(function (rows) { return rows[0]; }); };
  Ufq.deleteVideo = function (id) { return Ufq.rest('/rest/v1/videos?id=eq.' + id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); };
  Ufq.ytId = function (url) { var m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/.exec(String(url || '')); return m ? m[1] : ''; };
  Ufq.ytThumb = function (url) { var id = Ufq.ytId(url); return id ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : ''; };
  /* a YouTube watch/short/share link -> embeddable address; other https links are kept as video files */
  Ufq.ytEmbed = function (url) { var id = Ufq.ytId(url); return id ? 'https://www.youtube-nocookie.com/embed/' + id : ''; };
  Ufq.adminMocks = function () {
    return Promise.all([Ufq.rest('/rest/v1/mock_tests?select=*&order=created_at.asc'), Ufq.restAll('/rest/v1/mock_test_questions?select=test_id,module,position,question_id&order=id')]).then(function (r) { return { tests: r[0] || [], rows: r[1] || [] }; });
  };
  /* t: { id?, title, size }; mods: { m1: [qid], m2_hard: [qid], m2_easy: [qid] } */
  Ufq.adminSaveMock = function (t, mods) {
    var me = Ufq.user() || {}, isNew = !t.id;
    var head = isNew
      ? Ufq.rest('/rest/v1/mock_tests', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ title: t.title, module_size: t.size, created_by: me.id }) })
      : Ufq.rest('/rest/v1/mock_tests?id=eq.' + t.id, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ title: t.title, module_size: t.size }) });
    return head.then(function (rows) {
      var id = rows[0].id, ins = [];
      ['m1', 'm2_hard', 'm2_easy'].forEach(function (k) { (mods[k] || []).forEach(function (qid, i) { ins.push({ test_id: id, module: k, position: i, question_id: qid }); }); });
      return Ufq.rest('/rest/v1/mock_test_questions?test_id=eq.' + id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
        .then(function () { return ins.length ? Ufq.rest('/rest/v1/mock_test_questions', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(ins) }) : null; })
        .then(function () { return rows[0]; })
        .catch(function (err) { if (isNew) Ufq.rest('/rest/v1/mock_tests?id=eq.' + id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(function () { /* ignore */ }); throw err; });
    });
  };
  /* the server asks the AI to choose the best `need` of the shortlisted candidates; resolves to indices into `cands` */
  Ufq.ai = function (systemPrompt, prompt, maxTokens, imageUrl) {
    return ensureFresh().then(function (sess) {
      var body = { systemPrompt: systemPrompt, prompt: prompt, maxTokens: maxTokens || 600 };
      if (imageUrl) body.imageUrl = imageUrl;
      return fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (sess && sess.access_token) }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'AI error'); return j.content || ''; }); });
    });
  };
  Ufq.aiCall = function (body) {
    return ensureFresh().then(function (sess) {
      return fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (sess && sess.access_token) }, body: JSON.stringify(body || {}) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'AI error'); return j; }); });
    });
  };
  Ufq.aiPick = function (mod, need, cands) {
    return ensureFresh().then(function (sess) {
      return fetch('/api/mock-pick', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (sess && sess.access_token) }, body: JSON.stringify({ module: mod, need: need, candidates: cands }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'AI error'); return j.picked || []; }); });
    });
  };
  Ufq.adminMockQuestions = function (id) { return Ufq.rest('/rest/v1/mock_test_questions?select=module,position,question_id&test_id=eq.' + id + '&order=position&limit=1000'); };
  Ufq.adminDeleteMock = function (id) { return Ufq.rest('/rest/v1/mock_tests?id=eq.' + id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); };
  Ufq.adminRemoveInvite = function (email) { return Ufq.rest('/rest/v1/invites?email=eq.' + encodeURIComponent(email), { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); };


  /* name edits from the Profile page */
  Ufq.saveName = function (name) {
    var u = Ufq.user(); if (!u || !name.trim()) return Promise.resolve();
    return ensureFresh().then(function (s) {
      return Promise.all([
        api('/auth/v1/user', { method: 'PUT', headers: authHeaders(s.access_token), body: JSON.stringify({ data: { display_name: name.trim(), full_name: name.trim() } }) }).then(function (nu) { s.user = nu; save(s); }),
        Ufq.rest('/rest/v1/profiles?id=eq.' + u.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ display_name: name.trim() }) }),
      ]).then(function () { return Ufq.syncNick().catch(function () { return ''; }); });
    });
  };
  /* email reminder choices live on the account, so the server that sends them can see them */
  Ufq.setEmailPrefs = function (data) {
    return ensureFresh().then(function (s) {
      return api('/auth/v1/user', { method: 'PUT', headers: authHeaders(s.access_token), body: JSON.stringify({ data: data }) }).then(function (u) { s.user = u; save(s); });
    });
  };
  Ufq.saveGoal = function (target, date) { try { localStorage.setItem('ufq_goal', JSON.stringify({ target: target, date: date })); } catch (e) { /* ignore */ } };

  /* result: { title, subjectId (or null), subjectTitle, score, total, minutes, answers:[{qIdx, selected, correct, question}] } */
  Ufq.savePractice = function (r) {
    var u = Ufq.user(); if (!u) return Promise.reject(new Error('Not signed in'));
    var uid = u.id;
    var row = { user_id: uid, subject_id: r.subjectId || null, title: r.title, subject: r.subjectTitle || 'Mixed', score: r.score, total: r.total, duration: String(r.minutes || 0), answers: r.answers };
    return Ufq.rest('/rest/v1/practice_tests', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) }).then(function (saved) {
      var pct = r.total ? r.score / r.total : 0;
      var jobs = [Ufq.rest('/rest/v1/user_activity', { method: 'POST', body: JSON.stringify({ user_id: uid, action: 'Test completed', detail: r.title + ' — ' + r.score + '/' + r.total + ' (' + Math.round(pct * 100) + '%)' }) })];
      if (r.subjectId) {
        var scaled = Math.round(pct * 800);
        jobs.push(Ufq.rest('/rest/v1/user_scores?select=score&user_id=eq.' + uid + '&subject_id=eq.' + r.subjectId).then(function (ex) {
          if (ex && ex.length && ex[0].score >= scaled) return null;
          return Ufq.rest('/rest/v1/user_scores?on_conflict=user_id,subject_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: uid, subject_id: r.subjectId, score: scaled, max_score: 800, last_updated: new Date().toISOString() }) });
        }));
      }
      return Promise.all(jobs).then(function () { return saved; });
    });
  };

  /* ---------------- OAuth / recovery return (#access_token=...) ---------------- */
  /* asked once, ahead of the press, so "Continue with Google" leaves without waiting */
  var settingsAsked = null;
  function authSettings() {
    if (!settingsAsked) {
      settingsAsked = fetch(cfg.url + '/auth/v1/settings', { headers: { apikey: cfg.key } }).then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; }).then(function (set) { if (!set) settingsAsked = null; return set; });
    }
    return settingsAsked;
  }
  if (page === 'Auth' && cfg.url && !Ufq.isSignedIn()) {
    authSettings();
    var warm = document.createElement('link'); warm.rel = 'preconnect'; warm.href = 'https://accounts.google.com';
    document.documentElement.appendChild(warm);
  }

  /* the navy panel that slides across, left to right, around a Google sign-in; returns a way to take it down */
  function curtain() {
    var el = document.createElement('div');
    el.id = 'ufq-curtain';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;color:#fff;font:italic 500 54px/1 Newsreader,Georgia,serif;'
      + 'background:linear-gradient(180deg,rgba(0,48,73,.55),rgba(0,48,73,.92)),url(/dc/assets/d30958deea0f2c30d185036d50b38dc8.webp) 25% 50%/cover,#003049';
    el.textContent = 'Ufq.';
    document.documentElement.appendChild(el);
    if (el.animate && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      el.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 620, easing: 'cubic-bezier(.76,0,.24,1)', fill: 'backwards' });
    }
    var lift = function () { el.remove(); };
    /* Back from Google restores this page from memory: it must not stay covered */
    window.addEventListener('pageshow', function (e) { if (e.persisted) lift(); });
    return lift;
  }

  var hash = location.hash && location.hash.indexOf('access_token=') > -1 ? new URLSearchParams(location.hash.slice(1)) : null;
  if (hash && hash.get('access_token')) {
    var type = hash.get('type');
    var sess = {
      access_token: hash.get('access_token'), refresh_token: hash.get('refresh_token'),
      expires_in: Number(hash.get('expires_in') || 3600), token_type: 'bearer',
    };
    sess.expires_at = hash.get('expires_at') ? Number(hash.get('expires_at')) : undefined;
    save(sess);
    var covered = Date.now();
    if (type !== 'recovery') curtain();
    // fetch the user object, then continue to the right page
    fetch(cfg.url + '/auth/v1/user', { headers: authHeaders(sess.access_token) }).then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; }).then(function (u) {
        if (u) { sess.user = u; save(sess); }
        history.replaceState(null, '', location.pathname);
        if (type === 'recovery') { if (page !== 'ResetPassword') location.replace('/reset-password'); else location.reload(); }
        else {
          /* let the panel finish crossing; Today then opens from under it */
          setTimeout(function () {
            try { sessionStorage.setItem('ufqWipe', 'wipeA'); } catch (e) { /* storage blocked */ }
            location.replace('/dashboard');
          }, Math.max(0, 640 - (Date.now() - covered)));
        }
      });
    window.__ufqHold = true;
    return;
  }

  /* while music plays, pages open in a frame over the player; sign-in and landing pages leave it */
  try {
    if (window.parent !== window && window.parent.UfqMusicCore && (page === 'Main' || page === 'Auth' || page === 'ResetPassword' || page === 'Welcome')) {
      var onCall = window.parent.__ufqCall && window.parent.__ufqCall.active();
      if (onCall && page === 'Main' && Ufq.isSignedIn()) { location.replace('/dashboard'); return; }
      window.parent.location.replace(location.href); return;
    }
  } catch (e) { /* framed by another site */ }

  /* ---------------- background sound steps back for voice messages ----------------
     Ufq.duck('rec', 0.08) turns music and films down; Ufq.duck('rec', null) brings them back.
     Each reason is remembered by name, so pressing twice can never lower the sound twice. */
  var ducks = {}, duckSubs = [];
  function duckFactor() { return Object.keys(ducks).reduce(function (f, k) { return Math.min(f, ducks[k]); }, 1); }
  function musicCore() { try { return window.UfqMusicCore || window.parent.UfqMusicCore || null; } catch (e) { return null; } }
  Ufq.duck = function (key, level) {
    if (level === null || level === undefined) delete ducks[key]; else ducks[key] = level;
    var f = duckFactor();
    duckSubs.forEach(function (fn) { fn(f); });
    var c = musicCore(); if (c && c.duck) c.duck(key, level);
  };
  Ufq.onDuck = function (fn) { duckSubs.push(fn); fn(duckFactor()); return function () { duckSubs = duckSubs.filter(function (x) { return x !== fn; }); }; };
  /* volume for a player: iPhone and iPad ignore .volume, so there it is muted while something else speaks */
  Ufq.setVolume = function (media, volume, factor) {
    var want = volume * factor;
    media.volume = want;
    var locked = Math.abs(media.volume - want) > 0.01;
    media.muted = locked && factor < 1;
  };
  window.addEventListener('pagehide', function () { Object.keys(ducks).forEach(function (k) { Ufq.duck(k, null); }); });

  /* ---------------- "a new version is here" ----------------
     A page left open keeps running the old code after a deploy: tell the person, let them refresh. */
  (function () {
    var mine = cfg.version, shown = false, dismissed = '', last = 0;
    if (!mine) return;
    /* never in the middle of a test or a game: a refresh there would lose the answers */
    var busy = function () { return page === 'Practice' || page === 'SpeedRound' || page === 'Survival' || page === 'Duel' || !!document.querySelector('.mstage'); };
    function show(version) {
      shown = true;
      var box = document.createElement('div'); box.id = 'ufq-update'; box.setAttribute('role', 'status');
      box.setAttribute('style', 'position:fixed;left:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:9400;width:min(330px,calc(100vw - 32px));box-sizing:border-box;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:18px 18px 18px 6px;background:#fff;color:#003049;box-shadow:0 0 0 1px rgba(0,48,73,.12),0 24px 50px -22px rgba(0,30,46,.55);font:14px/1.45 "Inter Tight",sans-serif;transform:translateY(16px);opacity:0;transition:transform .45s cubic-bezier(.16,1,.3,1),opacity .45s');
      box.innerHTML = '<div style="display:flex;gap:10px;align-items:flex-start"><span aria-hidden="true" style="flex:none;width:10px;height:10px;margin-top:6px;border-radius:50%;background:#C1121F"></span>' +
        '<span style="flex:1"><b style="display:block;font-size:15px">New version of Ufq</b>An update has just arrived. Refresh the page to get it.</span></div>' +
        '<div style="display:flex;gap:8px"><button type="button" data-a="go" style="flex:1;min-height:40px;border:0;border-radius:999px;background:#C1121F;color:#fff;font:600 14px \'Inter Tight\',sans-serif;cursor:pointer">Refresh</button>' +
        '<button type="button" data-a="later" style="min-height:40px;padding:0 16px;border:0;border-radius:999px;background:#EEF2F5;color:#003049;font:600 14px \'Inter Tight\',sans-serif;cursor:pointer">Later</button></div>';
      box.addEventListener('click', function (e) {
        var a = e.target.getAttribute && e.target.getAttribute('data-a');
        if (a === 'go') { try { window.top.location.reload(); } catch (err) { location.reload(); } }
        else if (a === 'later') { dismissed = version; shown = false; box.remove(); }
      });
      /* on phones the music player sits along the bottom: stay above it */
      try { if (window.innerWidth < 700 && localStorage.getItem('ufq_music')) box.style.bottom = 'calc(84px + env(safe-area-inset-bottom))'; } catch (e) { /* storage blocked */ }
      document.body.appendChild(box);
      requestAnimationFrame(function () { requestAnimationFrame(function () { box.style.transform = 'none'; box.style.opacity = '1'; }); });
    }
    function check() {
      if (shown || document.hidden || Date.now() - last < 20000) return;
      last = Date.now();
      fetch('/dc/version.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
        if (v && v.version && v.version !== mine && v.version !== dismissed && !shown && !busy() && document.body) show(v.version);
      }).catch(function () { /* offline: ask again later */ });
    }
    setInterval(check, 60000);
    setTimeout(check, 15000);
    document.addEventListener('visibilitychange', check);
    /* the service worker saw a new deploy: say so now, not at the next poll */
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.type === 'ufq-new-version') { last = 0; check(); } });
  })();

  /* ---------------- guard + clean URL ---------------- */
  if (page && !PUBLIC[page] && !Ufq.isSignedIn()) {
    location.replace('/auth');
    return;
  }
  if (page && ROUTES[page] && page !== 'NotFound' && page !== 'Meet' && location.pathname !== ROUTES[page]) {
    try { history.replaceState(null, '', ROUTES[page] + location.search + location.hash); } catch (e) { /* ignore */ }
  }

  if (page === 'Auth' && Ufq.isSignedIn()) { location.replace('/dashboard'); return; }
  if (page === 'Auth') { try { if (sessionStorage.getItem('ufq_expired')) { sessionStorage.removeItem('ufq_expired'); window.addEventListener('load', function () { Ufq.toast('Your session expired. Please sign in again.'); }); } } catch (e) { /* storage blocked */ } }

  // refresh an almost-expired token in the background
  ensureFresh();

  // winter snowfall & frost decorations across all pages (see snow.js)
  (function () {
    var snow = document.createElement('script'); snow.src = '/dc/snow.js'; snow.defer = true;
    (document.head || document.documentElement).appendChild(snow);
  })();

  // the music player (see music.js)
  if (page && !PUBLIC[page] && Ufq.isSignedIn()) {
    var music = document.createElement('script'); music.src = '/dc/music.js';
    (document.head || document.documentElement).appendChild(music);

    // entrance motion for the script-drawn pages (see motion.js)
    if (/^(Friends|Meet|LiveChat|Music|Community)$/.test(page)) {
      var motion = document.createElement('script'); motion.src = '/dc/motion.js';
      (document.head || document.documentElement).appendChild(motion);
    }

    // persistent floating Mini-Meet card across all pages while in an active call
    try {
      if (page !== 'Meet' && sessionStorage.getItem('ufq_meet_session')) {
        var mCss = document.createElement('link'); mCss.rel = 'stylesheet'; mCss.href = '/dc/meet.css';
        var mJs = document.createElement('script'); mJs.src = '/dc/meet.js'; mJs.defer = true;
        (document.head || document.documentElement).appendChild(mCss);
        (document.head || document.documentElement).appendChild(mJs);
      }
    } catch (e) { /* ignore */ }
  }

  /* save the menu pages in the service worker while the browser is idle: the first click on each is then instant too */
  if (page && !PUBLIC[page] && Ufq.isSignedIn() && navigator.serviceWorker) {
    var warmMenu = function () {
      try {
        var urls = [].slice.call(document.querySelectorAll('aside.side a[href^="/"], .mnav a[href^="/"], nav a[href^="/"]')).map(function (a) { return a.pathname; }).filter(function (p, i, all) { return p !== '/' && all.indexOf(p) === i; });
        navigator.serviceWorker.ready.then(function (reg) { if (reg.active) reg.active.postMessage({ type: 'ufq-warm', urls: urls }); }).catch(function () { /* no service worker */ });
      } catch (e) { /* ignore */ }
    };
    window.addEventListener('load', function () { (window.requestIdleCallback || function (f) { setTimeout(f, 2500); })(warmMenu, { timeout: 6000 }); });
  }

  // fetch the next page as soon as a link is hovered or touched, so the press itself waits for little
  if (page && Ufq.isSignedIn()) (function () {
    if (window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
      var rules = document.createElement('script'); rules.type = 'speculationrules';
      rules.textContent = JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: '/*' }, { not: { href_matches: ['/', '/auth*', '/api/*', '/dc/*', '/assets/*'] } }] }, eagerness: 'moderate' }] });
      (document.head || document.documentElement).appendChild(rules);
      return;
    }
    var seen = {};
    var warm = function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a || a.origin !== location.origin || a.pathname === location.pathname || a.pathname === '/' || /^\/(api|auth|dc|assets)(\/|$)/.test(a.pathname)) return;
      var url = a.pathname + a.search;
      if (seen[url] && Date.now() - seen[url] < 60000) return;
      seen[url] = Date.now();
      fetch(url, { credentials: 'same-origin' }).catch(function () {});
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('touchstart', warm, { passive: true });
  })();

  /* a thin red line along the top while the next page is on its way */
  Ufq.progress = function () {
    var bar = document.createElement('div');
    bar.setAttribute('aria-hidden', 'true');
    bar.style.cssText = 'position:fixed;left:0;top:0;height:3px;width:100%;z-index:2147483600;background:#C1121F;pointer-events:none;transform-origin:left;transform:scaleX(.85)';
    document.documentElement.appendChild(bar);
    if (bar.animate) bar.animate([{ transform: 'scaleX(0)', opacity: 0 }, { transform: 'scaleX(.08)', opacity: 0, offset: .04 }, { transform: 'scaleX(.85)', opacity: 1 }], { duration: 4000, easing: 'cubic-bezier(.1,.7,.2,1)', fill: 'backwards' });
    return function () { bar.remove(); };
  };
  (function () {
    var lift = null;
    var drop = function () { if (lift) lift(); lift = null; };
    window.addEventListener('click', function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.origin !== location.origin || (a.pathname === location.pathname && a.search === location.search)) return;
      drop(); lift = Ufq.progress();
      /* a press that turns out not to leave the page must not leave the line behind */
      setTimeout(drop, 8000);
    });
    window.addEventListener('pageshow', drop);
    window.addEventListener('ufq-hosted', drop);
  })();

  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest && e.target.closest('a,button');
    if (!el || !/^(sign out|log out)$/i.test((el.textContent || '').replace(/\s+/g, ' ').trim())) return;
    e.preventDefault(); e.stopPropagation(); Ufq.signOut();
  }, true);

  // full mock tests run on the site's real SAT test engine (questions, modules, timer, scoring)
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || !/^(\/mock-test|[^?#]*MockTest\.dc\.html)(\?|#|$)/.test(a.getAttribute('href') || '')) return;
    e.preventDefault(); e.stopPropagation(); if (window.__ufqMock) location.assign('/practice/session?mock=' + window.__ufqMock + (window.__ufqMockSec ? '&sec=' + encodeURIComponent(window.__ufqMockSec) : '') + (window.__ufqMockTimed === false ? '&timed=0' : '&timed=1')); else Ufq.toast('No mock test has been published yet.');
  }, true);

  // keep the browser's relative links working when the page is shown at a clean URL
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    var id = a.getAttribute('href').slice(1);
    if (!id) return;
    var t = document.getElementById(id);
    if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); }
  });

  /* F60: Site settings (ai_daily_limit, signups_open, maintenance) */
  Ufq.siteSettings = function (force) {
    var CK = 'ufq_site_settings';
    var DEF = { ai_daily_limit: 200, signups_open: true, maintenance: { on: false, message: 'Ufq is undergoing scheduled maintenance. Please check back shortly.' } };
    if (!force) {
      try {
        var raw = localStorage.getItem(CK);
        if (raw) {
          var c = JSON.parse(raw);
          if (c && c.t && (Date.now() - c.t) < 60000 && c.v) return Promise.resolve(c.v);
        }
      } catch (e) {}
    }
    if (!cfg || !cfg.url || !cfg.key) return Promise.resolve(DEF);
    return fetch(cfg.url + '/rest/v1/site_settings?select=key,value', {
      headers: { apikey: cfg.key, Accept: 'application/json' }
    }).then(function (r) {
      if (!r.ok) return DEF;
      return r.json().then(function (rows) {
        var out = { ai_daily_limit: 200, signups_open: true, maintenance: { on: false, message: DEF.maintenance.message } };
        (rows || []).forEach(function (row) {
          var v = row.value || {};
          if (row.key === 'ai_daily_limit' && v.limit != null) out.ai_daily_limit = Number(v.limit) || 200;
          if (row.key === 'signups_open' && typeof v.open === 'boolean') out.signups_open = v.open;
          if (row.key === 'maintenance') out.maintenance = { on: !!v.on, message: String(v.message || DEF.maintenance.message) };
        });
        try { localStorage.setItem(CK, JSON.stringify({ t: Date.now(), v: out })); } catch (e) {}
        return out;
      });
    }).catch(function () { return DEF; });
  };

  (function () {
    function checkMaint() {
      if (window.self !== window.top) return;
      if (/^\/(auth|reset-password)/.test(location.pathname)) return;
      Ufq.siteSettings().then(function (st) {
        if (!st || !st.maintenance || !st.maintenance.on) return;
        var uid = (Ufq.user() || {}).id;
        var roleP = uid && Ufq.isSignedIn()
          ? Ufq.rest('/rest/v1/profiles?select=role&id=eq.' + uid, { keepCache: true }).then(function (rows) { return rows && rows[0] && rows[0].role; }).catch(function () { return 'user'; })
          : Promise.resolve('anon');
        roleP.then(function (role) {
          if (role === 'admin' || role === 'owner') {
            if (document.getElementById('ufq-maint-banner')) return;
            var bar = document.createElement('div');
            bar.id = 'ufq-maint-banner';
            bar.setAttribute('role', 'status');
            bar.textContent = 'Maintenance mode is on — only admins and the owner can use the site.';
            bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483500;background:#C1121F;color:#FFFFFF;text-align:center;padding:6px 12px;font:600 12px/1.3 Inter Tight,sans-serif';
            document.body.appendChild(bar);
            return;
          }
          if (document.getElementById('ufq-maint-overlay')) return;
          var ov = document.createElement('div');
          ov.id = 'ufq-maint-overlay';
          ov.style.cssText = 'position:fixed;inset:0;z-index:2147483640;background:#F1F4F7;color:#003049;display:grid;place-items:center;padding:24px;text-align:center;font-family:Inter Tight,sans-serif';
          var box = document.createElement('div');
          box.style.cssText = 'max-width:460px;background:#FFFFFF;border-radius:22px;padding:32px;box-shadow:inset 0 0 0 1px rgba(0,48,73,.12);display:flex;flex-direction:column;gap:12px';
          var h = document.createElement('h1');
          h.className = 'srf';
          h.textContent = 'We’ll be right back.';
          h.style.cssText = 'margin:0;font-size:36px;line-height:1.05;color:#003049';
          var p = document.createElement('p');
          p.textContent = st.maintenance.message || 'Ufq is undergoing scheduled maintenance.';
          p.style.cssText = 'margin:0;font-size:15px;line-height:1.5;color:rgba(0,48,73,.75)';
          var a = document.createElement('a');
          a.href = '/auth';
          a.textContent = 'Admin sign in →';
          a.style.cssText = 'margin-top:6px;font-size:13px;font-weight:600;color:#669BBC;text-decoration:none';
          box.appendChild(h); box.appendChild(p); box.appendChild(a);
          ov.appendChild(box);
          document.body.appendChild(ov);
        });
      }).catch(function () {});
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', checkMaint);
    else setTimeout(checkMaint, 0);
  })();

  /* F65: Client-side error tracking (once per message per page load, max 20/session) */
  (function () {
    var sentThisPage = {};
    var SK = 'ufq_err_cnt';
    function sendErr(message, stack) {
      if (!cfg || !cfg.url || !cfg.key) return;
      var msg = String(message || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
      if (!msg || sentThisPage[msg]) return;
      var cnt = 0;
      try { cnt = Number(sessionStorage.getItem(SK) || '0') || 0; } catch (e) {}
      if (cnt >= 20) return;
      sentThisPage[msg] = 1;
      try { sessionStorage.setItem(SK, String(cnt + 1)); } catch (e) {}
      var u = Ufq.user ? Ufq.user() : null;
      var s = read ? read() : null;
      var headers = { apikey: cfg.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
      if (s && s.access_token) headers.Authorization = 'Bearer ' + s.access_token;
      var payload = {
        user_id: (u && u.id) || null,
        page: String(location.pathname || '/').slice(0, 300),
        message: msg,
        stack: String(stack || '').slice(0, 8000),
        ua: String(navigator.userAgent || '').slice(0, 500)
      };
      try {
        fetch(cfg.url + '/rest/v1/client_errors', {
          method: 'POST', headers: headers, body: JSON.stringify(payload), keepalive: true
        }).catch(function () {});
      } catch (e) {}
    }
    window.addEventListener('error', function (ev) {
      var err = ev && ev.error;
      sendErr((ev && ev.message) || (err && err.message), err && err.stack);
    });
    window.addEventListener('unhandledrejection', function (ev) {
      var r = ev && ev.reason;
      sendErr((r && (r.message || String(r))) || 'Unhandled promise rejection', r && r.stack);
    });
  })();

  /* F66: Staging / Preview pill when not on production satap.vercel.app */
  (function () {
    function mountPill() {
      if (window.self !== window.top) return;
      if (location.host === 'satap.vercel.app') return;
      if (!document.body || document.getElementById('ufq-preview-pill')) return;
      var pill = document.createElement('span');
      pill.id = 'ufq-preview-pill';
      pill.textContent = 'Preview';
      pill.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:2147483000;padding:4px 10px;border-radius:999px;background:#F6DDB0;color:#780000;font:600 11px/1 Inter Tight,sans-serif;letter-spacing:.06em;text-transform:uppercase;box-shadow:inset 0 0 0 1px rgba(120,0,0,.25);pointer-events:none';
      document.body.appendChild(pill);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountPill);
    else setTimeout(mountPill, 0);
  })();
})();
