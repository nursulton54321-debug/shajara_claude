// Push ishlovchilari alohida faylda: build paytida workbox o'z sw.js ini yaratib,
// public/sw.js ustiga yozadi. Ikkalasi ham shu faylni importScripts bilan ulaydi.

// ── Push Notifications (4.4) ─────────────────────────────────
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data.json() } catch {}
  const title   = data.title || '🌳 Shajara'
  const options = {
    body:    data.body  || '',
    icon:    data.icon  || '/icon-192.png',
    badge:   '/icon-192.png',
    data:    { url: data.url || '/' },
    vibrate: [200, 100, 200],
    actions: [
      { action: 'open',    title: "Ko'rish" },
      { action: 'dismiss', title: 'Yopish' },
    ],
  }
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    // Ochiq turgan sahifa ham xabarni ko'rsatsin va belgisini yangilasin
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients)
        client.postMessage({ type: 'push', title, body: options.body, url: options.data.url })
    }),
  ]))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  if (event.action === 'dismiss') return
  const url = event.notification.data?.url || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(url)
          return client.focus()
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url)
    })
  )
})
