/* Service worker: web push + notification clicks. Kept small on purpose. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Push arrives from Firebase Cloud Messaging as a data-only message:
// { data: { title, body, url, tag, vibrate: "[200,100,200]" }, from, fcmMessageId, ... }
self.addEventListener("push", (event) => {
  let raw = {};
  try {
    raw = event.data ? event.data.json() : {};
  } catch {
    raw = { title: "Wing", body: event.data ? event.data.text() : "" };
  }
  const d = raw.data && typeof raw.data === "object" ? raw.data : raw.notification && typeof raw.notification === "object" ? raw.notification : raw;
  let vibrate = d.vibrate;
  if (typeof vibrate === "string") {
    try { vibrate = JSON.parse(vibrate); } catch { vibrate = undefined; }
  }
  const options = {
    body: d.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: d.tag || undefined,
    renotify: Boolean(d.tag),
    data: { url: d.url || (raw.fcmOptions && raw.fcmOptions.link) || "/app/notifications" },
    // Android honours this; iOS uses the phone's own sound/vibration settings. Empty = no vibration (user turned it off).
    vibrate: Array.isArray(vibrate) ? vibrate : [200, 100, 200],
    silent: Array.isArray(vibrate) && vibrate.length === 0 ? false : undefined,
  };
  event.waitUntil(self.registration.showNotification(d.title || "Wing", options));
});

self.addEventListener("notificationclick", (event) => {
  // Live run card: Pause/Resume buttons are handled by the open run screen.
  if (event.notification.data?.live) {
    const action = event.action;
    event.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        if (action === "live-pause" || action === "live-resume") {
          for (const c of clients) c.postMessage({ type: "wing-live", action });
          return;
        }
        event.notification.close();
        for (const c of clients) if (new URL(c.url).pathname.startsWith("/app/run") && "focus" in c) return c.focus();
        return self.clients.openWindow("/app/run");
      }),
    );
    return;
  }
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/app/notifications", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if (c.url === url && "focus" in c) return c.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
