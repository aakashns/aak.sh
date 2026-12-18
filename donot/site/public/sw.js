const cacheName = "donot-0.2.0";
const shell = [
  "/", "/style.css", "/app.js", "/checklist.js", "/install.js", "/checklist.svg",
  "/app.webmanifest", "/apple-touch-icon.png", "/favicon.png", "/icon-192.png", "/icon-512.png",
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("donot-") && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  const path = url.pathname === "/index.html" ? "/" : url.pathname;
  if (!shell.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(path)) || fetch(event.request);
  })());
});
