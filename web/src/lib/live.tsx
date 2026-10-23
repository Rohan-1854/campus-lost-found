"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useSession } from "./session";

export type LiveArea = "items" | "claims" | "lost" | "campus";

export interface AppNotification {
  _id: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  readAt: string | null;
  createdAt: string;
}

type Listener = (areas: LiveArea[]) => void;

interface LiveValue {
  connected: boolean;
  notifications: AppNotification[];
  unread: number;
  toasts: AppNotification[];
  dismissToast: (id: string) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  subscribe: (fn: Listener) => () => void;
}

const LiveContext = createContext<LiveValue | null>(null);

/**
 * One live connection per tab (Server-Sent Events). When anyone changes something, every open
 * page that shows that kind of data reloads it, so the finder, the desk, the owner and the admin
 * always see the same state. Personal notifications fill the bell and pop up as toasts.
 */
export function LiveProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [toasts, setToasts] = useState<AppNotification[]>([]);
  const listeners = useRef(new Set<Listener>());

  const loadNotifications = useCallback(() => {
    api<{ notifications: AppNotification[]; unread: number }>("/notifications")
      .then((r) => {
        setNotifications(r.notifications);
        setUnread(r.unread);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnread(0);
      setConnected(false);
      return;
    }
    loadNotifications();
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    let wasConnected = false;

    const open = () => {
      es = new EventSource("/api/events", { withCredentials: true });
      es.addEventListener("hello", () => {
        setConnected(true);
        // After a reconnect, catch up on anything missed while offline.
        if (wasConnected) {
          loadNotifications();
          listeners.current.forEach((fn) => fn(["items", "claims", "lost", "campus"]));
        }
        wasConnected = true;
      });
      es.addEventListener("changed", (e) => {
        const { areas } = JSON.parse((e as MessageEvent).data) as { areas: LiveArea[] };
        listeners.current.forEach((fn) => fn(areas));
      });
      es.addEventListener("notification", (e) => {
        const n = JSON.parse((e as MessageEvent).data) as AppNotification;
        setNotifications((list) => [n, ...list.filter((x) => x._id !== n._id)].slice(0, 30));
        setUnread((u) => u + 1);
        setToasts((t) => [...t.slice(-2), n]);
        setTimeout(() => setToasts((t) => t.filter((x) => x._id !== n._id)), 7000);
      });
      es.onerror = () => {
        setConnected(false);
        es?.close();
        if (!closed && document.visibilityState !== "hidden") retry = setTimeout(open, 3000);
      };
    };
    // Browsers allow only ~6 open connections per site, so background tabs let go of theirs
    // and catch up when they come back into view.
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hideTimer = setTimeout(() => {
          if (retry) clearTimeout(retry);
          es?.close();
          es = null;
          setConnected(false);
        }, 15000);
      } else {
        if (hideTimer) clearTimeout(hideTimer);
        if (!es || es.readyState === EventSource.CLOSED) open();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (document.visibilityState !== "hidden") open();
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (hideTimer) clearTimeout(hideTimer);
      if (retry) clearTimeout(retry);
      es?.close();
    };
  }, [user, loadNotifications]);

  const subscribe = useCallback((fn: Listener) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const markRead = useCallback((id: string) => {
    setNotifications((list) =>
      list.map((n) => {
        if (n._id === id && !n.readAt) {
          setUnread((u) => Math.max(0, u - 1));
          return { ...n, readAt: new Date().toISOString() };
        }
        return n;
      })
    );
    api(`/notifications/${id}/read`, { method: "POST" }).catch(() => {});
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((list) => list.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() })));
    setUnread(0);
    api("/notifications/read-all", { method: "POST" }).catch(() => {});
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x._id !== id)), []);

  return (
    <LiveContext.Provider value={{ connected, notifications, unread, toasts, dismissToast, markRead, markAllRead, subscribe }}>
      {children}
    </LiveContext.Provider>
  );
}

export function useLive() {
  const ctx = useContext(LiveContext);
  if (!ctx) throw new Error("useLive must be used inside LiveProvider");
  return ctx;
}

/**
 * Reloads a page's data whenever something in the given areas changes anywhere on campus.
 * Bursts of changes are merged so the page reloads once.
 */
export function useLiveRefresh(areas: LiveArea[], reload: () => void) {
  const { subscribe } = useLive();
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);
  const key = areas.join(",");
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const wanted = key.split(",");
    const off = subscribe((changed) => {
      if (!changed.some((a) => wanted.includes(a))) return;
      if (t) clearTimeout(t);
      t = setTimeout(() => reloadRef.current(), 250);
    });
    return () => {
      if (t) clearTimeout(t);
      off();
    };
  }, [key, subscribe]);
}
