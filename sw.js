// SportTrack service worker — uygulama dosyalarını önbellekte tutar, internetsiz açılışı sağlar.
// Yeni sürüm yayınlarken CACHE adını değiştir: telefon "Yeni sürüm hazır" bildirimi gösterir.
const CACHE = "sporttrack-v42";
const SHELL = ["./", "index.html", "style.css", "app.js", "gym.js", "stopwatch.js", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "vendor/leaflet.css", "vendor/leaflet.js",
  "tex/dust.webp", "tex/cloud.webp", "tex/rise.webp", "tex/halftone.webp", "tex/spray.webp"];

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && !k.endsWith("-tiles")).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", e => { if (e.data === "skip") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // Harita karoları: önce ağ, olmazsa önbellek (gezilen bölgeler internetsiz de görünür)
  if (url.hostname.endsWith("tile.openstreetmap.org")) {
    e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE + "-tiles").then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request)));
    return;
  }
  // Uygulama dosyaları: önce ağ (güncellemeler her açılışta gelir), internet yoksa önbellek
  if (url.origin === self.location.origin) {
    e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
