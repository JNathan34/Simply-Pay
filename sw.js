const CACHE_NAME = "simply-pay-v122";
const HOME = self.registration.scope;
const APP_SHELL = [
  "./",
  "./styles.css?v=94",
  "./lib/allocate-payment.js?v=1",
  "./app.js?v=54",
  "./manifest.webmanifest?v=3",
  "./icons/controls.svg?v=1",
  "./icons/money-owed-logo.png?v=3",
  "./icons/work-billing-logo.png?v=5",
  "./icons/plexpoint-pay-logo.png?v=5",
  "./icons/owed-lines.svg",
  "./icons/simply-pay-logo.svg?v=5",
  "./icons/launcher-512.png",
  "./icons/launcher-192.png",
  "./icons/launcher-384.png",
  "./icons/launcher-1024.png",
  "./icons/launcher-maskable-512.png",
  "./icons/launcher-maskable-192.png",
  "./icons/launcher-maskable-384.png",
  "./icons/launcher-maskable-1024.png"
].map(path => new URL(path, HOME).href);

self.addEventListener("install", event => {
  // Only promote complete releases, so a failed update leaves offline launch intact.
  event.waitUntil(caches.open(CACHE_NAME)
    .then(cache => cache.addAll(APP_SHELL.map(url => new Request(url, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => /^simply-pay-v\d+$/.test(key) && key !== CACHE_NAME)
      .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

async function openApp(request) {
  const saved = await caches.match(HOME, { cacheName: CACHE_NAME });
  if (!saved) return fetch(request);

  // Check for a new release on each launch. On a stalled or failed connection
  // use the last complete installation, including its matching CSS and JS.
  const controller = new AbortController();
  let timeout;
  try {
    const network = fetch(request, { signal: controller.signal, cache: "no-cache" });
    const fallback = new Promise(resolve => {
      timeout = setTimeout(() => {
        resolve(saved);
        controller.abort();
      }, 800);
    });
    const response = await Promise.race([network, fallback]);
    return response.ok ? response : saved;
  } catch {
    return saved;
  } finally {
    clearTimeout(timeout);
  }
}

async function invoiceTool(request) {
  const cache = await caches.open(CACHE_NAME);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === "https://cdn.jsdelivr.net" && request.destination === "script" &&
      /^\/npm\/(jspdf|jszip)@/.test(url.pathname)) {
    event.respondWith(invoiceTool(request));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (url.pathname === new URL(HOME).pathname || url.pathname === new URL("index.html", HOME).pathname) {
      event.respondWith(openApp(request));
    }
    return;
  }

  // Only serve the exact assets of this build. Never cache sync, OAuth or MCP responses.
  // SVG symbol fragments all use the same underlying file.
  url.hash = "";
  if (url.href !== HOME && APP_SHELL.includes(url.href)) {
    event.respondWith(caches.match(url.href, { cacheName: CACHE_NAME }).then(saved => saved || fetch(request)));
  }
});
