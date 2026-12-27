// Newest version first; saved copy when offline.
// Raise VERSION with every release so old files are thrown away.
const VERSION = 6;
const PREFIX = "singing-bowls-v2-";
const CACHE = PREFIX + VERSION;
const FILES = ["./", "index.html", "style.css", "manifest.webmanifest", "about.html", "privacy.html",
  ...["main", "ui", "stage", "draw", "melody", "audio", "store", "presets", "physics", "engine", "random", "settings", "sets", "water"]
    .map(n => `src/${n}.js`)];
// nice to have: a missing one must not stop offline support
const EXTRAS = ["icon-192.png", "icon-512.png",
  ...["newsreader", "figtree"].flatMap(f => [`fonts/${f}-latin.woff2`, `fonts/${f}-latin-ext.woff2`])];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(FILES);
    await Promise.all(EXTRAS.map(i => c.add(i).catch(() => {})));
  }));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })))
  );
});
