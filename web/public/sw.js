const cacheName = "krikbuzz-scorecard-v2";
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(["/offline.html", "/offline.js"]))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", (event) => {
  if (new URL(event.request.url).pathname === "/offline.js")
    event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
  if (event.request.mode === "navigate" && new URL(event.request.url).pathname === "/") {
    event.respondWith(
      fetch(event.request, { cache: "no-store" }).catch(async () => {
        const cache = await caches.open(cacheName);
        return (await cache.match("/offline.html")) || Response.error();
      }),
    );
  }
});
