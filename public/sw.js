// Service worker: offline app shell + reminder notification actions.
const CACHE = "body-care-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "./index.html", "./manifest.webmanifest", "./icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// Network first, falling back to cache, so updates show up as soon as you are online.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match("./index.html"))),
  );
});

// "Done" / "Skip" buttons on a reminder, or a tap on the reminder itself.
self.addEventListener("notificationclick", (event) => {
  const { itemId, date } = event.notification.data || {};
  const action = event.action === "done" || event.action === "skip" ? event.action : "open";
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const msg = { type: "reminder-action", action, itemId, date };
      if (clients.length > 0) {
        clients[0].postMessage(msg);
        return clients[0].focus();
      }
      const url = new URL("./", self.registration.scope);
      url.searchParams.set("action", action);
      if (itemId) url.searchParams.set("item", itemId);
      if (date) url.searchParams.set("date", date);
      return self.clients.openWindow(url.href);
    }),
  );
});
