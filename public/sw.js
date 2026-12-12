// SAFF service worker (decision D-26): shows the "your turn" web push, and opens the ticket on tap.
// No caching and no fetch handler: the app always loads from the network.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  event.waitUntil(self.registration.showNotification(data.title || 'SAFF', {
    body: data.body || '',
    tag: data.tag || 'saff-turn',
    renotify: true,
    requireInteraction: true,
    lang: data.lang || 'fr',
    dir: data.lang === 'ar' ? 'rtl' : 'auto',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [300, 120, 300, 120, 300],
    data: { url: data.url },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // Only ever open this site's ticket page.
  let target = new URL('/t', self.location.origin)
  try {
    const url = new URL(event.notification.data && event.notification.data.url, self.location.origin)
    if (url.origin === self.location.origin && url.pathname === '/t') target = url
  } catch {
    /* keep /t */
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const open = windows.find((w) => new URL(w.url).pathname === '/t')
    if (open) {
      await open.focus()
      return
    }
    await self.clients.openWindow(target.href)
  })())
})
