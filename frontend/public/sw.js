/* Service worker for Web Push order-ready notifications */

self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = {
      title: 'Order Ready!',
      body: event.data ? event.data.text() : 'Your order is ready for pickup.',
    }
  }

  const title = payload.title || 'Order Ready!'
  const options = {
    body: payload.body || 'Your order is ready at the counter.',
    icon: '/vite.svg',
    badge: '/vite.svg',
    vibrate: [300, 150, 300, 150, 500],
    requireInteraction: true,
    tag: payload.order_id ? `order-ready-${payload.order_id}` : 'order-ready',
    data: {
      url: payload.url || '/',
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = event.notification?.data?.url || '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          client.focus()
          if ('navigate' in client && targetUrl) {
            return client.navigate(targetUrl)
          }
          return client
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return undefined
    }),
  )
})
