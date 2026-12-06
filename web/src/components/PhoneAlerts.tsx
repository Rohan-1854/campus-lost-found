"use client";

import { useEffect, useState } from "react";
import { disablePush, enablePush, isStandalone, pushState, registerServiceWorker, syncPush, testPush, type PushState } from "@/lib/push";
import { useSession } from "@/lib/session";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferredInstall: InstallEvent | null = null;
const installListeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e as InstallEvent;
    installListeners.forEach((fn) => fn());
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    installListeners.forEach((fn) => fn());
  });
}

/** Registers the service worker on every page, and keeps this browser's alerts tied to whoever is signed in. */
export function ServiceWorkerSetup() {
  const { user } = useSession();
  useEffect(() => {
    registerServiceWorker();
  }, []);
  useEffect(() => {
    if (user) syncPush();
  }, [user]);
  return null;
}

function usePushState() {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    let live = true;
    pushState().then((s) => live && setState(s)).catch(() => live && setState("unsupported"));
    return () => {
      live = false;
    };
  }, []);
  return [state, setState] as const;
}

function useInstallAvailable() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    installListeners.add(fn);
    return () => {
      installListeners.delete(fn);
    };
  }, []);
  return Boolean(deferredInstall) && !isStandalone();
}

async function install() {
  if (!deferredInstall) return;
  await deferredInstall.prompt();
  await deferredInstall.userChoice.catch(() => null);
  deferredInstall = null;
  installListeners.forEach((fn) => fn());
}

const HELP: Record<PushState, string> = {
  on: "Alerts are on for this device. You’ll be told when your item is found, a visit changes or a code arrives.",
  off: "Get an alert on this device when your item is found, a visit changes or a code arrives, even when the site is closed.",
  denied: "Alerts are blocked for this site. Allow notifications in your browser’s site settings, then reload.",
  "ios-needs-install": "On an iPhone: tap Share, then Add to Home Screen. Open Lost & Found from the Home Screen and turn alerts on there.",
  unsupported: "This browser can’t show alerts. Use Chrome, Edge, Firefox or Samsung Internet, or add the site to your iPhone’s Home Screen.",
};

/** A card with the alerts switch and the install button. */
export function PhoneAlertsCard({ compact = false }: { compact?: boolean }) {
  const [state, setState] = usePushState();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const canInstall = useInstallAvailable();

  if (!state) return null;

  const toggle = async () => {
    setBusy(true);
    setMessage("");
    try {
      setState(state === "on" ? await disablePush() : await enablePush());
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setMessage("");
    try {
      await testPush();
      setMessage("Test alert sent. It should appear in a few seconds.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not send a test alert.");
    } finally {
      setBusy(false);
    }
  };

  const canToggle = state === "on" || state === "off";

  return (
    <div className={compact ? "px-3 py-2" : "panel p-5"}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={compact ? "text-sm font-semibold" : "font-display text-lg font-bold"}>Alerts on this phone</p>
          <p className="mt-0.5 text-sm text-muted">{HELP[state]}</p>
        </div>
        {canToggle && (
          <button
            type="button"
            role="switch"
            aria-checked={state === "on"}
            aria-label="Alerts on this device"
            disabled={busy}
            onClick={toggle}
            className={`relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${state === "on" ? "bg-[#1baf7a]" : "bg-line"}`}
          >
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${state === "on" ? "left-6" : "left-1"}`} />
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {state === "on" && (
          <button type="button" onClick={test} disabled={busy} className="font-semibold underline disabled:opacity-60">
            Send a test alert
          </button>
        )}
        {canInstall && (
          <button type="button" onClick={install} className="font-semibold underline">
            Install the app
          </button>
        )}
      </div>
      {message && (
        <p className="mt-2 text-sm text-muted" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
