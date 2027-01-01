// ============================================
// SERVICE WORKER
// 1) Guarda uma cópia do site: o app abre mesmo com internet ruim ou sem internet
// 2) Recebe os avisos com o site fechado e abre a tela certa no toque
// ============================================

const CACHE = 'capsula-v1';
const SHELL = [
  'app.html', 'index.html', 'tutorial.html', 'style.css', 'social.css', 'visual.css', 'schibsted-grotesk.woff2',
  'icons.js', 'config.js', 'supabase-js.js', 'supabase-client.js', 'auth.js', 'theme.js', 'social.js', 'diary.js',
  'feed.js', 'chat.js', 'push.js', 'app.js', 'manifest.json', 'icon-192.png', 'apple-touch-icon.png'
];
const WAIT_MS = 3000; // sem resposta nesse tempo, usa a cópia guardada

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(cache =>
    Promise.allSettled(SHELL.map(async (path) => {
      const res = await fetch(path, { cache: 'reload' });
      if (res.ok && !res.redirected) await cache.put(path, res);
    }))));
});

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

// Sempre tenta a versão nova primeiro. Dados do Supabase e fotos não passam por aqui.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache  = await caches.open(CACHE);
    const cached = await cache.match(e.request, { ignoreSearch: true });
    const fresh  = fetch(e.request).then((res) => {
      if (res.ok && res.type === 'basic' && !res.redirected) cache.put(url.origin + url.pathname, res.clone());
      return res;
    });
    if (!cached) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return Promise.race([
      fresh.then(res => res.ok ? res : cached).catch(() => cached),
      new Promise(r => setTimeout(r, WAIT_MS, cached))
    ]);
  })());
});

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
    const pages = await self.clients.matchAll({ type: 'window' });
    // Só reaproveita uma janela que está na tela. Uma aba antiga em segundo plano pode voltar em branco.
    const open = pages.find(p => p.visibilityState === 'visible' && new URL(p.url).pathname.endsWith('/app.html'));
    if (open) { open.postMessage({ openHash: hash }); return open.focus(); }
    return self.clients.openWindow(new URL(`app.html#${hash}`, self.registration.scope).href);
  })());
});
