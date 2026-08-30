const CACHE = 'varlik-takip-v12';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// Capacitor Android sarmalayıcısı içeriği "https://localhost" origin'inden sunar.
// Orada APK zaten tüm dosyaları paketinde taşıdığı için önbelleğe hiç gerek yok —
// üstelik cache-first stratejisi, uygulama güncellendiğinde (uygulama verisi silinmediği
// için) eski sürümü sonsuza kadar önbellekten sunmaya devam eder. Bu yüzden native
// sarmalayıcıda servis çalışıcısını devre dışı bırakıp kendini kaldırıyoruz; gerçek
// web/PWA sürümünde (asıl hedeflenen çevrimdışı kullanım) normal şekilde çalışmaya devam eder.
const IS_NATIVE_WRAPPER = self.location.hostname === 'localhost';

self.addEventListener('install', (e) => {
  if (IS_NATIVE_WRAPPER) { self.skipWaiting(); return; }
  e.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => IS_NATIVE_WRAPPER || k !== CACHE).map((k) => caches.delete(k))))
      .then(() => (IS_NATIVE_WRAPPER ? self.registration.unregister() : null))
      .then(() => self.clients.claim())
  );
});

// Uygulama kabuğu için cache-first; dış kur servisleri ağa düşer ve
// başarısız olursa sessizce reddedilir (uygulama elle girilen kurla çalışır).
self.addEventListener('fetch', (e) => {
  if (IS_NATIVE_WRAPPER) return; // native sarmalayıcıda araya hiç girme
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // dış servislere dokunma
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request).catch(() => cached))
  );
});
