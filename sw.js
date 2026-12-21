const CACHE_NAME = "simply-pay-v106";
const APP_SHELL = [
  "./",
  "./styles.css",
  "./styles.css?v=83",
  "./lib/allocate-payment.js?v=1",
  "./app.js?v=40",
  "./manifest.webmanifest",
  "./icons/controls.svg?v=1",
  "./icons/money-owed-logo.png?v=2",
  "./icons/work-billing-logo.png?v=2",
  "./icons/plexpoint-pay-logo.png?v=2",
  "./icons/owed-lines.svg",
  "./icons/simply-pay-logo.svg",
  "./icons/plexpoint-logo.png",
  "./icons/plexpoint-pay-logo.png",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && /^\/(api|oauth|mcp|\.well-known)(\/|$)/.test(url.pathname)) return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          // Pages redirects index.html to the root. Offline navigations need a direct response.
          if (response.ok && !response.redirected && response.url === self.registration.scope) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./", copy));
          }
          return response;
        })
        .catch(() => caches.match("./"))
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() =>
        caches.match(event.request).then((cached) => {
          if (cached) return cached;
          return new Response("", { status: 504, statusText: "Offline" });
        })
      )
  );
});
