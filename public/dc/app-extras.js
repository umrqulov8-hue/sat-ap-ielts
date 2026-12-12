/* UFQ App Extras: PWA/SW (F49), Web Push (F50), Theme (F52), Offline Pack (F53), Onboarding Tour (F54) */
(function () {
  'use strict';

  /* ---------------- F49: Service Worker & Install Prompt ---------------- */
  window.__ufqInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    window.__ufqInstallPrompt = e;
    try { window.dispatchEvent(new CustomEvent('ufq-installable')); } catch (err) { /* ignore */ }
  });
  window.addEventListener('appinstalled', function () {
    window.__ufqInstallPrompt = null;
    try { window.dispatchEvent(new CustomEvent('ufq-installed')); } catch (err) { /* ignore */ }
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () { /* ignore */ });
    });
  }

  window.UfqPWA = {
    canInstall: function () { return !!window.__ufqInstallPrompt; },
    promptInstall: function () {
      var p = window.__ufqInstallPrompt;
      if (!p) return Promise.resolve({ outcome: 'unavailable' });
      p.prompt();
      return p.userChoice.then(function (res) {
        if (res && res.outcome === 'accepted') window.__ufqInstallPrompt = null;
        return res || { outcome: 'dismissed' };
      });
    }
  };

  /* ---------------- F52: Dark Mode / Theme ---------------- */
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function getStoredTheme() {
    try {
      var sv = JSON.parse(localStorage.getItem('ufq_settings') || 'null');
      if (sv && (sv.theme === 'light' || sv.theme === 'dark' || sv.theme === 'system')) return sv.theme;
    } catch (e) { /* ignore */ }
    return 'light';
  }
  function resolveTheme(mode) {
    if (mode === 'dark') return 'dark';
    if (mode === 'system') return (mq && mq.matches) ? 'dark' : 'light';
    return 'light';
  }
  function applyTheme(mode) {
    var m = mode || getStoredTheme();
    var resolved = resolveTheme(m);
    document.documentElement.setAttribute('data-theme', resolved);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#081820' : '#FFFFFF');
    var boot = document.getElementById('ufq-dark-boot');
    if (resolved !== 'dark' && boot) boot.remove();
    if (window.Ufq && window.Ufq.decorate) window.Ufq.decorate(null);
    return resolved;
  }
  applyTheme();
  if (mq && mq.addEventListener) {
    mq.addEventListener('change', function () {
      if (getStoredTheme() === 'system') applyTheme('system');
    });
  }

  window.UfqTheme = {
    get: getStoredTheme,
    resolved: function () { return resolveTheme(getStoredTheme()); },
    set: function (mode) {
      var next = (mode === 'dark' || mode === 'system') ? mode : 'light';
      try {
        var sv = JSON.parse(localStorage.getItem('ufq_settings') || '{}') || {};
        sv.theme = next;
        localStorage.setItem('ufq_settings', JSON.stringify(sv));
      } catch (e) { /* ignore */ }
      return applyTheme(next);
    },
    apply: applyTheme
  };

  /* ---------------- F50: Web Push Subscription ---------------- */
  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function getVapidKey() {
    var cfg = window.UFQ_CONFIG || {};
    if (cfg.vapidPublicKey) return Promise.resolve(cfg.vapidPublicKey);
    return fetch('/api/reminders?op=vapid-key')
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) { return (j && j.publicKey) || ''; })
      .catch(function () { return ''; });
  }

  window.UfqPush = {
    isSubscribed: function () {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) return Promise.resolve(false);
      return navigator.serviceWorker.ready
        .then(function (reg) { return reg.pushManager.getSubscription(); })
        .then(function (sub) { return !!sub; })
        .catch(function () { return false; });
    },
    subscribe: function () {
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        return Promise.reject(new Error('Push notifications are not supported in this browser.'));
      }
      var U = window.Ufq;
      var u = U && U.user ? U.user() : null;
      if (!U || !u || !u.id) return Promise.reject(new Error('Please sign in first.'));
      return Notification.requestPermission().then(function (perm) {
        if (perm !== 'granted') throw new Error('Notification permission was not granted.');
        return Promise.all([navigator.serviceWorker.ready, getVapidKey()]);
      }).then(function (res) {
        var reg = res[0], vapid = res[1];
        if (!vapid) throw new Error('Push notifications are not configured on the server yet.');
        return reg.pushManager.getSubscription().then(function (existing) {
          if (existing) return existing;
          return reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapid)
          });
        });
      }).then(function (sub) {
        var json = sub.toJSON ? sub.toJSON() : { endpoint: sub.endpoint, keys: {} };
        return U.rest('/rest/v1/push_subscriptions?on_conflict=endpoint', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({
            user_id: u.id,
            endpoint: json.endpoint,
            keys: json.keys || {}
          })
        }).then(function () { return json; });
      });
    }
  };

  /* ---------------- F53: Offline Practice Pack (IndexedDB) ---------------- */
  var DB_NAME = 'ufq_offline_pack';
  var DB_VER = 1;
  var IMG_CACHE = 'ufq-offline-pack-images';
  var SYNCED_KEY = 'ufq_offline_synced_uuids';

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains('packs')) db.createObjectStore('packs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('questions')) db.createObjectStore('questions', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('attempts')) db.createObjectStore('attempts', { keyPath: 'client_uuid' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open error')); };
    });
  }

  function idbTx(storeName, mode, fn) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, mode);
        var store = tx.objectStore(storeName);
        var out;
        try { out = fn(store); } catch (err) { reject(err); return; }
        tx.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
        tx.onerror = function () { reject(tx.error || new Error('IndexedDB tx error')); };
      });
    });
  }

  function genUuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'ufq-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function getSyncedMap() {
    try { return JSON.parse(localStorage.getItem(SYNCED_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function markSyncedUuid(uuid) {
    try {
      var m = getSyncedMap();
      m[uuid] = Date.now();
      var keys = Object.keys(m);
      if (keys.length > 200) {
        keys.sort(function (a, b) { return m[a] - m[b]; });
        keys.slice(0, keys.length - 200).forEach(function (k) { delete m[k]; });
      }
      localStorage.setItem(SYNCED_KEY, JSON.stringify(m));
    } catch (e) { /* ignore */ }
  }

  function cacheQuestionImages(questions) {
    if (!('caches' in window)) return Promise.resolve();
    var urls = [];
    (questions || []).forEach(function (q) {
      [q.fig, q.image, q.img].forEach(function (u) {
        if (typeof u === 'string' && /^https?:|^\/[^/]/.test(u) && urls.indexOf(u) === -1) urls.push(u);
      });
    });
    if (!urls.length) return Promise.resolve();
    return caches.open(IMG_CACHE).then(function (cache) {
      return Promise.all(urls.map(function (u) { return cache.add(u).catch(function () { return null; }); }));
    }).catch(function () { /* ignore */ });
  }

  var syncing = false;
  window.UfqOfflinePack = {
    download: function (opts) {
      opts = opts || {};
      var count = Math.max(5, Math.min(Number(opts.count) || 20, 100));
      var slugs = Array.isArray(opts.slugs) ? opts.slugs : [];
      var U = window.Ufq;
      if (!U || !U.loadQuestions) return Promise.reject(new Error('Question loader unavailable.'));
      return U.loadQuestions({ count: count, slugs: slugs, hard: !!opts.hard }).then(function (questions) {
        var list = Array.isArray(questions) ? questions : [];
        return cacheQuestionImages(list).then(function () {
          return openDB().then(function (db) {
            return new Promise(function (resolve, reject) {
              var tx = db.transaction(['packs', 'questions'], 'readwrite');
              var pStore = tx.objectStore('packs');
              var qStore = tx.objectStore('questions');
              qStore.clear();
              list.forEach(function (q) { if (q && q.id !== undefined) qStore.put(q); });
              var meta = { id: 'default', count: list.length, slugs: slugs, downloadedAt: Date.now() };
              pStore.put(meta);
              tx.oncomplete = function () { resolve(meta); };
              tx.onerror = function () { reject(tx.error || new Error('Failed to save pack')); };
            });
          });
        });
      });
    },
    getQuestions: function (opts) {
      opts = opts || {};
      return idbTx('questions', 'readonly', function (s) { return s.getAll(); }).then(function (all) {
        var list = Array.isArray(all) ? all : [];
        if (opts.slugs && opts.slugs.length) {
          list = list.filter(function (q) { return opts.slugs.indexOf(q.slug) > -1; });
        }
        if (opts.count && Number(opts.count) > 0) list = list.slice(0, Number(opts.count));
        return list;
      }).catch(function () { return []; });
    },
    status: function () {
      return Promise.all([
        idbTx('packs', 'readonly', function (s) { return s.get('default'); }).catch(function () { return null; }),
        idbTx('attempts', 'readonly', function (s) { return s.getAll(); }).catch(function () { return []; })
      ]).then(function (res) {
        var pack = res[0];
        var attempts = Array.isArray(res[1]) ? res[1] : [];
        return {
          count: pack ? pack.count : 0,
          downloadedAt: pack ? pack.downloadedAt : null,
          slugs: pack ? pack.slugs : [],
          pendingAttempts: attempts.length
        };
      });
    },
    clear: function () {
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(['packs', 'questions'], 'readwrite');
          tx.objectStore('packs').clear();
          tx.objectStore('questions').clear();
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { reject(tx.error); };
        });
      });
    },
    queueAttempt: function (payload) {
      var uuid = (payload && payload.client_uuid) || genUuid();
      var entry = {
        client_uuid: uuid,
        payload: Object.assign({}, payload, { client_uuid: uuid }),
        created_at: new Date().toISOString()
      };
      return idbTx('attempts', 'readwrite', function (s) { s.put(entry); }).then(function () { return entry; });
    },
    sync: function () {
      if (syncing || navigator.onLine === false) return Promise.resolve({ synced: 0 });
      var U = window.Ufq;
      if (!U || !U.savePractice || !U.user || !U.user()) return Promise.resolve({ synced: 0 });
      syncing = true;
      return idbTx('attempts', 'readonly', function (s) { return s.getAll(); }).then(function (rows) {
        var list = Array.isArray(rows) ? rows : [];
        if (!list.length) return { synced: 0 };
        var syncedMap = getSyncedMap();
        var count = 0;
        return list.reduce(function (chain, item) {
          return chain.then(function () {
            if (syncedMap[item.client_uuid]) {
              return idbTx('attempts', 'readwrite', function (s) { s.delete(item.client_uuid); });
            }
            var p = Object.assign({}, item.payload);
            if (Array.isArray(p.answers)) {
              p.answers = p.answers.map(function (a, idx) {
                return idx === 0 ? Object.assign({}, a, { client_uuid: item.client_uuid }) : a;
              });
            }
            return U.savePractice(p).then(function () {
              markSyncedUuid(item.client_uuid);
              count++;
              return idbTx('attempts', 'readwrite', function (s) { s.delete(item.client_uuid); });
            }).catch(function () { /* keep in queue for retry */ });
          });
        }, Promise.resolve()).then(function () { return { synced: count }; });
      }).finally(function () { syncing = false; });
    }
  };

  window.addEventListener('online', function () {
    if (window.UfqOfflinePack) window.UfqOfflinePack.sync();
  });
  window.addEventListener('load', function () {
    if (navigator.onLine !== false && window.UfqOfflinePack) {
      setTimeout(function () { window.UfqOfflinePack.sync(); }, 1500);
    }
  });

  /* ---------------- F54: 5-Step Onboarding Tour ---------------- */
  var TOUR_STEPS = [
    { sel: 'a[href="/dashboard"]', title: 'Your Dashboard', body: 'See your daily study plan, target score progress, and streak at a glance.' },
    { sel: 'a[href="/practice"]', title: 'Focused Practice', body: 'Drill specific SAT & AP skills or start a quick 10-question set.' },
    { sel: 'a[href="/mistakes"]', title: 'Mistake Log', body: 'Missed questions stay here until you answer them right twice in a row.' },
    { sel: 'a[href="/mock-tests"]', title: 'Mock Tests', body: 'Take full-length timed mocks and get a real SAT score: 200–800 for one section, 400–1600 for the full test.' },
    { sel: 'a[href="/learning"]', title: 'Learning Hub', body: 'Explore concise lessons, vocabulary decks, and exam strategy guides.' }
  ];

  var tourActive = false;
  var tourStep = 0;

  function cleanupTourDom() {
    var bd = document.getElementById('ufq-tour-backdrop');
    var pop = document.getElementById('ufq-tour-pop');
    if (bd) bd.remove();
    if (pop) pop.remove();
    document.querySelectorAll('.ufq-tour-highlight').forEach(function (el) {
      el.classList.remove('ufq-tour-highlight');
    });
  }

  function markTourDone() {
    var U = window.Ufq;
    var u = U && U.user ? U.user() : null;
    if (u && u.id) {
      try { localStorage.setItem('ufq_tour_done_' + u.id, '1'); } catch (e) { /* ignore */ }
      if (U.rest) {
        U.rest('/rest/v1/profiles?id=eq.' + encodeURIComponent(u.id), {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ tour_done: true })
        }).catch(function () { /* ignore */ });
      }
    }
  }

  function renderTourStep() {
    cleanupTourDom();
    if (!tourActive) return;
    if (tourStep >= TOUR_STEPS.length) {
      tourActive = false;
      markTourDone();
      return;
    }
    var step = TOUR_STEPS[tourStep];
    var target = document.querySelector(step.sel);

    var bd = document.createElement('div');
    bd.id = 'ufq-tour-backdrop';
    bd.addEventListener('click', function () {
      tourActive = false;
      cleanupTourDom();
      markTourDone();
    });
    document.body.appendChild(bd);

    var pop = document.createElement('div');
    pop.id = 'ufq-tour-pop';
    pop.className = 'ufq-tour-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', step.title);
    pop.innerHTML =
      '<span class="ufq-tour-step">Step ' + (tourStep + 1) + ' of ' + TOUR_STEPS.length + '</span>' +
      '<h3 class="ufq-tour-title">' + step.title + '</h3>' +
      '<p class="ufq-tour-body">' + step.body + '</p>' +
      '<div class="ufq-tour-actions">' +
      '<button type="button" class="ufq-tour-skip">Skip tour</button>' +
      '<button type="button" class="ufq-tour-btn">' + (tourStep === TOUR_STEPS.length - 1 ? 'Done' : 'Next →') + '</button>' +
      '</div>';

    document.body.appendChild(pop);

    if (target) {
      target.classList.add('ufq-tour-highlight');
      if (target.scrollIntoView) target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      var r = target.getBoundingClientRect();
      var left = Math.min(window.innerWidth - 356, Math.max(12, r.right + 14));
      if (r.right + 360 > window.innerWidth) left = Math.max(12, r.left);
      var top = Math.min(window.innerHeight - 230, Math.max(12, r.top));
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
    } else {
      pop.style.left = '50%';
      pop.style.top = '50%';
      pop.style.transform = 'translate(-50%, -50%)';
    }

    pop.querySelector('.ufq-tour-skip').addEventListener('click', function () {
      tourActive = false;
      cleanupTourDom();
      markTourDone();
    });
    pop.querySelector('.ufq-tour-btn').addEventListener('click', function () {
      tourStep++;
      renderTourStep();
    });
  }

  window.UfqTour = {
    start: function () {
      tourStep = 0;
      tourActive = true;
      renderTourStep();
    },
    replay: function () {
      var path = location.pathname.replace(/\/+$/, '');
      if (path !== '/dashboard' && path !== '/dc/Dashboard.dc.html') {
        location.href = '/dashboard?tour=1';
        return;
      }
      window.UfqTour.start();
    },
    stop: function () {
      tourActive = false;
      cleanupTourDom();
    }
  };

  function maybeAutoStartTour() {
    var path = location.pathname.replace(/\/+$/, '');
    if (path !== '/dashboard' && path !== '/dc/Dashboard.dc.html') return;
    if (/[?&]tour=1\b/.test(location.search)) {
      setTimeout(function () { window.UfqTour.start(); }, 500);
      return;
    }
    var U = window.Ufq;
    var u = U && U.user ? U.user() : null;
    if (!U || !u || !u.id || !U.rest) return;
    try {
      if (localStorage.getItem('ufq_tour_done_' + u.id) === '1') return;
    } catch (e) { /* ignore */ }
    U.rest('/rest/v1/profiles?select=tour_done&id=eq.' + encodeURIComponent(u.id))
      .then(function (rows) {
        var row = Array.isArray(rows) ? rows[0] : null;
        if (row && row.tour_done === false) {
          setTimeout(function () { window.UfqTour.start(); }, 700);
        } else if (row && row.tour_done === true) {
          try { localStorage.setItem('ufq_tour_done_' + u.id, '1'); } catch (e) { /* ignore */ }
        }
      })
      .catch(function () { /* ignore */ });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', maybeAutoStartTour);
  } else {
    setTimeout(maybeAutoStartTour, 300);
  }
})();
