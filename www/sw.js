// Prima la rete, così gli aggiornamenti arrivano subito; senza rete si usa l'ultima copia.
const CACHE = 'intona';
const FILES = [
  './', 'css/style.css', 'icon.svg', 'manifest.json',
  ...['acoustics', 'app', 'audio', 'capture-worklet', 'drawings', 'fingerings', 'instruments', 'pitch', 'results', 'ruler',
    'screens', 'session', 'simulator', 'storage', 'texts', 'tracker', 'tuner'].map((name) => `js/${name}.js`),
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.ok) event.waitUntil(cache.put(request, response.clone()));
      return response;
    } catch (error) {
      const copy = await cache.match(request, { ignoreSearch: true });
      if (copy) return copy;
      throw error;
    }
  })());
});
