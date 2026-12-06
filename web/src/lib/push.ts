"use client";

/**
 * Phone alerts (Web Push) and installing the site as an app.
 *
 * Browsers: Chrome, Edge, Firefox and Samsung Internet on Android and computers. On an iPhone,
 * alerts work only after the site is added to the Home Screen (iOS 16.4 or newer).
 */

export type PushState = "unsupported" | "ios-needs-install" | "denied" | "off" | "on";

const isBrowser = () => typeof window !== "undefined";

export function isStandalone() {
  if (!isBrowser()) return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIos() {
  if (!isBrowser()) return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function pushSupported() {
  return isBrowser() && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** Registers the service worker once per page load. */
let registering: Promise<ServiceWorkerRegistration | null> | null = null;
export function registerServiceWorker() {
  if (!isBrowser() || !("serviceWorker" in navigator)) return Promise.resolve(null);
  registering ??= navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => null);
  return registering;
}

async function registration() {
  await registerServiceWorker();
  return navigator.serviceWorker.ready;
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return isIos() && !isStandalone() ? "ios-needs-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registration();
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

function keyToBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function post(path: string, body: unknown) {
  const res = await fetch(`/api/push${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Could not turn on alerts. Try again.");
  return data;
}

/** Asks for permission and turns alerts on for this browser. */
export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return pushState();
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = await registration();
  const { publicKey } = await (await fetch("/api/push/key")).json();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
  await post("/subscribe", { subscription: sub.toJSON() });
  return "on";
}

/** Turns alerts off for this browser (also used when signing out). */
export async function disablePush(): Promise<PushState> {
  if (!pushSupported()) return pushState();
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await post("/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  return "off";
}

/** Sends a test alert to every device this person turned on. */
export async function testPush() {
  return post("/test", {});
}

/** Re-sends this browser's address after sign-in, so alerts follow whoever is signed in. */
export async function syncPush() {
  if (!pushSupported() || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) await post("/subscribe", { subscription: sub.toJSON() }).catch(() => {});
}
