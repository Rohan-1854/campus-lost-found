/*
 * Service worker: makes the site installable as a phone app, shows push alerts on the lock screen,
 * and shows a friendly page when the phone is offline.
 *
 * It never stores item data, photos or anything personal: only the offline page and the icons.
 */
const CACHE = "lf-shell-v1";
const OFFLINE_URL = "/offline.html";
const SHELL = [OFFLINE_URL, "/icons/icon-192.png", "/icons/badge-96.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Page loads go to the network as usual; only when that fails (no signal) is the offline page shown.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Campus Lost & Found";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { link: data.link || "/dashboard" },
      tag: data.kind ? `lf-${data.kind}-${data.link || ""}` : undefined,
      renotify: Boolean(data.kind),
    })
  );
});

// Tapping the alert opens the right page, reusing an open tab when there is one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.link) || "/dashboard";
  // Only pages on this site (never an outside address).
  const target = new URL(raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          return c.focus().then((w) => (w && "navigate" in w ? w.navigate(target) : undefined));
        }
      }
      return self.clients.openWindow(target);
    })
  );
});

// The browser renewed the push address: tell the server the new one.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    fetch("/api/push/key")
      .then((r) => r.json())
      .then(({ publicKey }) =>
        self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
      )
      .then((sub) =>
        fetch("/api/push/subscribe", {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ subscription: sub.toJSON() }),
        })
      )
      .catch(() => {})
  );
});
