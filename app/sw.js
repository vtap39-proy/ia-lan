// IA_lan · service worker: la app abre siempre desde el teléfono, con o sin señal.
// Los datos NO pasan por aquí (se guardan en el teléfono y se sincronizan con el Sheet).
// IMPORTANTE: cada vez que cambie app/index.html o comun/plan.js hay que subir este número;
// así el teléfono descarga la versión nueva.
const CACHE = 'ialan-app-v3';
const ARCHIVOS = [
  './', './index.html', './manifest.webmanifest', '../comun/plan.js',
  '../assets/icons/icon-192.png', '../assets/icons/logo-512.png',
  '../assets/icons/maskable-512.png', '../assets/icons/apple-touch-icon.png', '../assets/icons/favicon-32.png'
];

// Baja todos los archivos juntos; si falla uno, se queda la versión anterior completa.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('ialan-app-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API de Google: directo
  // Primero lo guardado: no espera a la red, que con mala señal puede tardar minutos.
  e.respondWith(caches.open(CACHE).then(async c =>
    (await c.match(e.request, { ignoreSearch: true }))
    || (e.request.mode === 'navigate' && await c.match('./index.html'))
    || fetch(e.request)));
});
