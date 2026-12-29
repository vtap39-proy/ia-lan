// IA_lan · service worker: permite abrir la app sin señal.
// Los datos NO pasan por aquí (se guardan en el teléfono y se sincronizan con el Sheet).
const CACHE = 'ialan-app-v2';
const ARCHIVOS = [
  './', './index.html', './manifest.webmanifest', '../comun/plan.js',
  '../assets/icons/icon-192.png', '../assets/icons/logo-512.png',
  '../assets/icons/maskable-512.png', '../assets/icons/apple-touch-icon.png', '../assets/icons/favicon-32.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API de Google: directo
  // Primero la red (para recibir actualizaciones); si no hay señal, lo guardado.
  e.respondWith(
    fetch(e.request).then(r => {
      const copia = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
