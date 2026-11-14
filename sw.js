/* Service worker: menyimpan file aplikasi di HP supaya tetap bisa dibuka TANPA internet.
   Cara kerja: ambil dari simpanan dulu (cepat & offline), lalu diam-diam perbarui dari internet
   kalau ada sinyal. Versi baru terpakai saat aplikasi dibuka berikutnya.
   Naikkan VERSI setiap kali file aplikasi diubah. */
const VERSI = 'pencatat-v1.0';
const BERKAS = ['./', './index.html', './app.js', './gaya.css', './manifest.webmanifest',
  './ikon-192.png', './ikon-512.png'];

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(VERSI).then(c => c.addAll(BERKAS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys()
    .then(kunci => Promise.all(kunci.filter(k => k !== VERSI).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  ev.respondWith(caches.open(VERSI).then(async cache => {
    const simpanan = await cache.match(req, { ignoreSearch: true });
    const dariInternet = fetch(req).then(res => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (simpanan) {
      ev.waitUntil(dariInternet);
      return simpanan;
    }
    return (await dariInternet) || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
  }));
});
