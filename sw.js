// Recebe os avisos com o site fechado e abre a tela certa no toque
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let n = {};
  try { n = e.data.json(); } catch (_) {}
  e.waitUntil(self.registration.showNotification(n.title || 'Cápsula do Tempo', {
    body: n.body || 'Você tem uma novidade',
    icon: 'icon-192.png', badge: 'icon-badge.png',
    tag: n.tag, renotify: !!n.tag, data: { hash: n.hash || 'feed' }
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const hash = e.notification.data?.hash || 'feed';
  e.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open  = pages.find(p => new URL(p.url).pathname.startsWith('/app'));
    if (open) { await open.focus(); open.postMessage({ openHash: hash }); }
    else await self.clients.openWindow(`app.html#${hash}`);
  })());
});
