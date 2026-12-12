const CACHE_NAME = 'ufq-shell-v3'
const OFFLINE_URL = '/offline.html'

const APP_SHELL = [
  OFFLINE_URL,
  '/dc/bridge.js',
  '/dc/fonts.css',
  '/dc/dark-mode.css',
  '/dc/app-extras.js',
  '/dc/_runtime/react.js',
  '/dc/_runtime/react-dom.js',
  '/dc/_runtime/support.js',
  '/favicon-64.png',
  '/ufq-logo.png',
  '/manifest.webmanifest',
]

function isNeverCached(url) {
  if (url.pathname.startsWith('/api/')) return true
  if (url.hostname.includes('supabase')) return true
  if (
    url.pathname.startsWith('/rest/v1/') ||
    url.pathname.startsWith('/auth/v1/') ||
    url.pathname.startsWith('/storage/v1/') ||
    url.pathname.startsWith('/functions/v1/')
  ) {
    return true
  }
  return false
}

const APP_ROUTE = /^\/(dashboard|practice(\/session)?|saved|grid-in|mock-tests|mock-test|plan|mistakes|report|history|profile|settings|notifications|help|learning|lesson|universities|community|movies|music|theater|live-chat|games(\/(friends|speed|survival|leaderboard|duel|review))?)\/?$/

/* own scripts, styles, fonts, pictures and page files; version.json must always be asked fresh */
function isSavedAsset(url) {
  if (url.origin !== self.location.origin) return false
  if (url.pathname === '/dc/version.json') return false
  if (url.pathname.startsWith('/dc/') || url.pathname.startsWith('/assets/') || url.pathname.startsWith('/images/')) return true
  return isShellAsset(url)
}

function isShellAsset(url) {
  if (url.origin !== self.location.origin) return false
  if (
    url.pathname === '/dc/bridge.js' ||
    url.pathname === '/dc/fonts.css' ||
    url.pathname === '/dc/dark-mode.css' ||
    url.pathname === '/dc/app-extras.js' ||
    url.pathname === '/offline.html' ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/favicon-64.png' ||
    url.pathname === '/ufq-logo.png' ||
    url.pathname === '/icon-192.png' ||
    url.pathname === '/icon-512.png'
  ) {
    return true
  }
  return (
    url.pathname.startsWith('/dc/_runtime/') ||
    url.pathname.startsWith('/dc/fonts/')
  )
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(function (cache) {
        return Promise.all(
          APP_SHELL.map(function (asset) {
            return cache.add(asset).catch(function () {
              return null
            })
          })
        )
      })
      .then(function () {
        return self.skipWaiting()
      })
  )
})

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (k) {
              return k.startsWith('ufq-shell-') && k !== CACHE_NAME
            })
            .map(function (k) {
              return caches.delete(k)
            })
        )
      })
      .then(function () {
        return self.clients.claim()
      })
  )
})

self.addEventListener('fetch', function (event) {
  const req = event.request
  if (req.method !== 'GET') return

  let url
  try {
    url = new URL(req.url)
  } catch {
    return
  }

  // Never cache /api/* or Supabase REST/Auth/Storage calls
  if (isNeverCached(url)) return

  if (url.origin !== self.location.origin) return

  if (req.headers.has('range')) return

  // Pages and scripts open from the saved copy at once and are renewed in the background (stale-while-revalidate):
  // a click costs no network round trip. A new deploy is noticed through version.json, which empties the saved copies
  // and tells the open pages, so the next opening is fresh.
  const isPage = req.mode === 'navigate' && APP_ROUTE.test(url.pathname)
  const isAsset = !isPage && req.mode !== 'navigate' && isSavedAsset(url)
  if (isPage || isAsset) {
    const key = isPage ? new Request(url.origin + url.pathname) : req
    event.respondWith(
      caches.open(CACHE_NAME).then(function (cache) {
        return cache.match(key).then(function (hit) {
          const fresh = fetch(req)
            .then(function (res) {
              if (res && res.ok && res.type === 'basic' && !res.redirected) cache.put(key, res.clone()).catch(function () {})
              return res
            })
            .catch(function () { return null })
          event.waitUntil(fresh.then(function () { if (isPage) return checkVersion() }))
          if (hit) return hit
          return fresh.then(function (res) {
            return res || caches.match(OFFLINE_URL).then(function (off) { return off || Response.error() })
          })
        })
      })
    )
    return
  }

  // Other navigations (sign-in, landing, calls): network first, the saved page only when offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(function () {
        return caches.match(req).then(function (cached) {
          return cached || caches.match(OFFLINE_URL)
        })
      })
    )
  }
})

let versionAt = 0
function checkVersion() {
  if (Date.now() - versionAt < 20000) return Promise.resolve()
  versionAt = Date.now()
  return fetch('/dc/version.json', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null })
    .then(function (v) {
      if (!v || !v.version) return
      return caches.open(CACHE_NAME).then(function (cache) {
        const metaKey = new Request('/__ufq_version')
        return cache.match(metaKey).then(function (m) { return m ? m.text() : '' }).then(function (known) {
          if (known === v.version) return
          const keep = known === ''
          return (keep ? Promise.resolve() : caches.delete(CACHE_NAME)).then(function () {
            return caches.open(CACHE_NAME).then(function (c2) { return c2.put(metaKey, new Response(v.version)) })
          }).then(function () {
            if (keep) return
            return self.clients.matchAll({ type: 'window' }).then(function (list) {
              list.forEach(function (c) { c.postMessage({ type: 'ufq-new-version', version: v.version }) })
            })
          })
        })
      })
    })
    .catch(function () {})
}

self.addEventListener('push', function (event) {
  if (!event.data) return
  try {
    const data = event.data.json()
    event.waitUntil(
      self.registration.showNotification(data.title || 'Ufq', {
        body: data.body || '',
        icon: '/icon-192.png',
        badge: '/favicon-64.png',
        image: data.image || undefined,
        data: data.data || { url: '/dashboard' },
        actions: data.actions || [{ action: 'open', title: 'Open App' }],
        vibrate: [200, 100, 200],
        requireInteraction: !!data.requireInteraction,
      })
    )
  } catch (e) {
    console.error('SW push error:', e)
  }
})

self.addEventListener('notificationclick', function (event) {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/dashboard'
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        const targetUrl = new URL(url, self.location.origin).href
        for (const client of clientList) {
          if (client.url === targetUrl && 'focus' in client) return client.focus()
        }
        if (self.clients.openWindow) return self.clients.openWindow(targetUrl)
      })
  )
})

// the open page asks for its menu pages to be saved ahead of time, so even the first click is instant
self.addEventListener('message', function (event) {
  const d = event.data
  if (!d || d.type !== 'ufq-warm' || !Array.isArray(d.urls)) return
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        d.urls.slice(0, 24).map(function (u) {
          let url
          try { url = new URL(u, self.location.origin) } catch (e) { return null }
          if (url.origin !== self.location.origin || !APP_ROUTE.test(url.pathname)) return null
          const key = new Request(url.origin + url.pathname)
          return cache.match(key).then(function (hit) {
            if (hit) return null
            return fetch(url.origin + url.pathname)
              .then(function (res) { if (res && res.ok && res.type === 'basic' && !res.redirected) return cache.put(key, res) })
              .catch(function () {})
          })
        })
      )
    })
  )
})
