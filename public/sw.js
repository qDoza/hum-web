// The page itself comes from the network first (so a new version shows up on the very next launch), falling back
// to the cache after 2.5 s or offline. Versioned files (app.js?v=N …) come from the cache. API calls always go to the network.
const CACHE = "hum-v47";
const SHELL = ["/", "/app.css?v=47", "/app.js?v=47", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/") || e.request.method !== "GET") return;
  const nav = e.request.mode === "navigate";
  const key = nav ? "/" : e.request;
  const fresh = fetch(e.request, { cache: "no-store" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return r;
  });
  e.waitUntil(fresh.catch(() => {}));
  if (nav) {
    const late = new Promise(res => setTimeout(res, 2500)).then(() => caches.match(key));
    e.respondWith(Promise.race([fresh.catch(() => caches.match(key)), late.then(hit => hit || fresh)]).then(r => r || fresh));
    return;
  }
  e.respondWith(caches.match(key).then(hit => hit || fresh).catch(() => fresh));
});
