const CACHE_NAME = 'ufq-shell-v2'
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

  // Navigation requests: network-first, fallback to cached page or offline.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(function (res) {
          if (res && res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(req, copy).catch(function () {})
            })
          }
          return res
        })
        .catch(function () {
          return caches.match(req).then(function (cached) {
            return cached || caches.match(OFFLINE_URL)
          })
        })
    )
    return
  }

  // App shell static assets: network first, so a new deploy reaches people at once;
  // the saved copy is used only when the network is down (offline use).
  if (isShellAsset(url)) {
    event.respondWith(
      fetch(req)
        .then(function (res) {
          if (res && res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(req, copy).catch(function () {})
            })
          }
          return res
        })
        .catch(function () {
          return caches.match(req).then(function (cached) {
            return cached || Response.error()
          })
        })
    )
  }
})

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
