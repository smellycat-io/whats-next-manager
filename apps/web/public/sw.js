// What's Next's service worker: desktop notifications for team chat
// (docs/CHAT.md, Notifications). It caches nothing.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const windows = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });
const hashOf = (url) => new URL(url, self.location.origin).hash;

self.addEventListener("push", (event) => {
  const message = event.data ? event.data.json() : null;
  if (!message) return;
  event.waitUntil(
    (async () => {
      // Nothing to show for the chat someone already has in front of them.
      const looking = (await windows()).some((client) => client.focused && client.visibilityState === "visible" && hashOf(client.url) === hashOf(message.url));
      if (looking) return;
      await self.registration.showNotification(message.title, { body: message.body, tag: message.tag, renotify: true, icon: "/icon-192.png", badge: "/icon-192.png", data: { url: message.url } });
    })(),
  );
});

// Clicking a notification opens its chat: in a window that's already open if there is one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? "/";
  event.waitUntil(
    (async () => {
      const open = (await windows())[0];
      if (!open) return self.clients.openWindow(url);
      open.postMessage({ type: "open", hash: hashOf(url) });
      return open.focus();
    })(),
  );
});
