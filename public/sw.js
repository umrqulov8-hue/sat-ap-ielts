self.addEventListener('push', function (event) {
  if (!event.data) return
  try {
    const data = event.data.json()
    self.registration.showNotification(data.title || 'UFQ', {
      body: data.body || '',
      icon: '/favicon-64.png',
      badge: '/favicon-64.png',
      image: data.image || undefined,
      data: data.data || { url: '/' },
      actions: data.actions || [{ action: 'open', title: 'Open App' }],
      vibrate: [200, 100, 200],
      requireInteraction: true,
    })
  } catch (e) {
    console.error('SW push error:', e)
  }
})

self.addEventListener('notificationclick', function (event) {
  event.notification.close()
  const url = event.notification.data?.url || '/dashboard'
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      const targetUrl = new URL(url, self.location.origin).href
      for (const client of clientList) {
        if (client.url === targetUrl && 'focus' in client) return client.focus()
      }
      if (clients.openWindow) return clients.openWindow(url)
    })
  )
})
