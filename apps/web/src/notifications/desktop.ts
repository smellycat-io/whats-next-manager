import { api } from "../api";

/**
 * Desktop notifications (CHAT.md, Notifications): the browser's Web Push,
 * through public/sw.js. The browser asks for permission only when the
 * person presses "Turn on desktop notifications", never on page load.
 */

const DEVICE_KEY = "whats-next-push-device";

export const desktopNotificationsSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Starts the service worker, and opens a chat when a notification for it is clicked. */
export function startServiceWorker(): void {
  if (!desktopNotificationsSupported()) return;
  void navigator.serviceWorker.register("/sw.js").catch((error) => console.error("The service worker didn't start", error));
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent<{ type?: string; hash?: string }>) => {
    if (event.data?.type === "open" && event.data.hash) window.location.hash = event.data.hash;
  });
}

/** Whether this browser notifies the signed-in person. */
export const desktopNotificationsOn = () => desktopNotificationsSupported() && Notification.permission === "granted" && localStorage.getItem(DEVICE_KEY) !== null;

/** The key as the Push API takes it: base64url text to bytes. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

export async function turnOnDesktopNotifications(): Promise<void> {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked for this site in the browser's settings");
  const { publicKey } = await api.pushKey();
  const registration = await navigator.serviceWorker.ready;
  const subscription = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  const { id } = await api.addPushDevice(subscription.toJSON());
  localStorage.setItem(DEVICE_KEY, id);
}

/** Stops this browser notifying; at sign-out too, so the next person here doesn't get them. */
export async function turnOffDesktopNotifications(): Promise<void> {
  const id = localStorage.getItem(DEVICE_KEY);
  localStorage.removeItem(DEVICE_KEY);
  if (!desktopNotificationsSupported()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  await (await registration?.pushManager.getSubscription())?.unsubscribe();
  if (id) await api.removePushDevice(id);
}
