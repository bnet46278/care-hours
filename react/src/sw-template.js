// Lets Care Hours (React version) open without an internet connection. The build fills in VERSION and FILES
// (see vite.config.js), so each new build replaces the saved copy on phones.
const VERSION = "__VERSION__";
const FILES = __FILES__;
// Outside files worth keeping for offline use (fonts).
const CACHE_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("care-hours-react-") && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameSite = url.origin === self.location.origin;
  // Leave everything else alone, including the online database, which must never be cached.
  if (!sameSite && !CACHE_HOSTS.includes(url.hostname)) return;
  // Network first, so updates show up; fall back to the saved copy when offline.
  event.respondWith(
    fetch(sameSite ? new Request(req, { cache: "no-cache" }) : req)
      .then(res => {
        if (res.ok || res.type === "opaque") {
          const copy = res.clone();
          caches.open(VERSION).then(cache => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => hit || (req.mode === "navigate" ? caches.match("index.html") : Response.error())))
  );
});
