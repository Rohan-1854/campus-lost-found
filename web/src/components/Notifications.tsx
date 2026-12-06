"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLive, type AppNotification } from "@/lib/live";
import { PhoneAlertsCard } from "./PhoneAlerts";

const KIND_DOT: Record<string, string> = {
  match: "bg-[#2a78d6]",
  received: "bg-[#1baf7a]",
  returned: "bg-[#1baf7a]",
  verified: "bg-[#1baf7a]",
  code: "bg-[#e0a100]",
  visit: "bg-[#2a78d6]",
  incoming: "bg-[#e0a100]",
  cancelled: "bg-[#c2410c]",
  unclaimed: "bg-[#c2410c]",
  tag: "bg-[#7c3aed]",
};

export function timeAgo(iso: string) {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}

function Row({ n, onOpen }: { n: AppNotification; onOpen: () => void }) {
  const inner = (
    <>
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-line" : KIND_DOT[n.kind] ?? "bg-ink"}`} aria-hidden />
      <span className="min-w-0">
        <span className={`block text-sm ${n.readAt ? "text-muted" : "font-semibold text-ink"}`}>{n.title}</span>
        {n.body && <span className="block text-sm text-muted">{n.body}</span>}
        <span className="mt-0.5 block text-xs text-muted">{timeAgo(n.createdAt)}</span>
      </span>
    </>
  );
  const cls = "flex gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-[var(--hover)]";
  return n.link ? (
    <Link href={n.link} onClick={onOpen} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onOpen} className={`${cls} w-full`}>
      {inner}
    </button>
  );
}

/** Bell with unread count and a dropdown of recent notifications. */
export function NotificationBell() {
  const { notifications, unread, markRead, markAllRead, connected } = useLive();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-[var(--hover)]"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="tabular absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#c2410c] px-1 text-[11px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="panel absolute right-0 top-12 z-40 w-[min(92vw,380px)] p-2">
          <div className="flex items-center justify-between px-3 py-2">
            <p className="font-display font-bold">Notifications</p>
            <span className="flex items-center gap-2 text-xs text-muted">
              <span className={`h-2 w-2 rounded-full ${connected ? "bg-[#1baf7a]" : "bg-line"}`} aria-hidden />
              {connected ? "Live" : "Reconnecting"}
            </span>
          </div>
          {notifications.length === 0 ? (
            <p className="px-3 pb-4 pt-1 text-sm text-muted">Nothing yet. You&rsquo;ll see matches, visits and handovers here as they happen.</p>
          ) : (
            <div className="max-h-[60vh] overflow-y-auto">
              {notifications.map((n) => (
                <Row
                  key={n._id}
                  n={n}
                  onOpen={() => {
                    markRead(n._id);
                    setOpen(false);
                  }}
                />
              ))}
            </div>
          )}
          {unread > 0 && (
            <div className="border-t border-line px-3 pt-2">
              <button type="button" onClick={markAllRead} className="py-1.5 text-sm font-semibold text-muted hover:text-ink">
                Mark all as read
              </button>
            </div>
          )}
          <div className="mt-1 border-t border-line pt-1">
            <PhoneAlertsCard compact />
          </div>
        </div>
      )}
    </div>
  );
}

/** Pop-up cards for notifications that arrive while the page is open. */
export function Toasts() {
  const { toasts, dismissToast, markRead } = useLive();
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5" aria-live="polite">
      {toasts.map((t) => (
        <div key={t._id} className="panel toast-in pointer-events-auto flex w-full max-w-sm gap-3 p-4">
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${KIND_DOT[t.kind] ?? "bg-ink"}`} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{t.title}</p>
            {t.body && <p className="text-sm text-muted">{t.body}</p>}
            {t.link && (
              <Link
                href={t.link}
                onClick={() => {
                  markRead(t._id);
                  dismissToast(t._id);
                }}
                className="mt-1 inline-block text-sm font-semibold underline"
              >
                Open
              </Link>
            )}
          </div>
          <button type="button" onClick={() => dismissToast(t._id)} aria-label="Dismiss" className="h-7 w-7 shrink-0 rounded-full text-muted hover:bg-[var(--hover)]">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
