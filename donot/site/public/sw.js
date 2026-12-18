const version = "0.3.1";
const cacheName = "donot-" + version;
const asset = path => path + "?v=" + version;
const shell = [
  "/style.css", "/app.js", "/checklist.js", "/install.js", "/checklist.svg",
  "/mark.svg", "/vault.js", "/reminders.js",
  "/app.webmanifest", "/apple-touch-icon.png", "/favicon.png", "/icon-192.png", "/icon-512.png",
].map(asset);
shell.push("/");

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(shell.map(path => new Request(path, { cache: "reload" })));
    const html = await (await cache.match("/")).text();
    if (!html.includes('name="donot-version" content="' + version + '"')) {
      throw new Error("Incomplete release");
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("donot-") && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data === "version") event.source.postMessage({ version });
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  const path = ["/", "/index.html"].includes(url.pathname) ? "/" : url.pathname + url.search;
  if (!shell.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(path)) || fetch(event.request);
  })());
});

self.addEventListener("push", event => {
  event.waitUntil(self.registration.showNotification("Do Not", {
    body: "Time for your daily check-in.",
    icon: asset("/icon-192.png"),
    tag: "daily-check-in",
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const [window] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    return window ? window.focus() : self.clients.openWindow("/");
  })());
});
