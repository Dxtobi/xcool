/* xcool service worker — offline shell + resilient content updates. */
const VERSION = "xcool-v1";
const SHELL = [
  "./",
  "index.html",
  "css/style.css",
  "js/config.js",
  "js/data/content.generated.js",
  "js/storage.js",
  "js/content.js",
  "js/data/index.js",
  "js/importer.js",
  "js/ai_generate.js",
  "js/sfx.js",
  "js/tts.js",
  "js/piper.bundle.js",
  "js/piper-tts.js",
  "js/icons.js",
  "js/components.js",
  "js/views.js",
  "js/player.js",
  "js/app.js",
  "fonts/Inter.woff2",
  "fonts/SpaceGrotesk.woff2",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) =>
      Promise.allSettled(SHELL.map((url) => cache.add(new Request(url, { cache: "reload" }))))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isContent(url) {
  return /\/content\/(manifest\.json|pack\.json|courses\/[^/]+\.json)$/.test(url.pathname);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Content: always try the network so published updates land, fall back to cache.
  if (isContent(url)) {
    event.respondWith(
      fetch(req, { cache: "no-store" })
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error()))
    );
    return;
  }

  // Navigations: network first, then the cached shell.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match("index.html").then((hit) => hit || caches.match("./")))
    );
    return;
  }

  // Everything else: cache first, refresh quietly in the background.
  event.respondWith(
    caches.match(req).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});
