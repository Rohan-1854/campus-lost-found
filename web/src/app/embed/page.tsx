"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { PublicItem } from "@/lib/items";
import { Mark } from "@/components/AppShell";

/**
 * The widget a college website shows in a frame (see docs/INTEGRATION.md):
 *   <iframe src="https://lostfound.example.edu/embed" title="Lost and found" style="width:100%;height:520px;border:0"></iframe>
 * Links open the full site in a new tab, so the college page stays where it is.
 */
export default function EmbedWidget() {
  const [items, setItems] = useState<PublicItem[] | null>(null);
  const [waiting, setWaiting] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    api<{ items: PublicItem[] }>("/board").then((r) => setItems(r.items.slice(0, 4))).catch(() => setItems([]));
    api<{ waiting: number }>("/board/summary").then((r) => setWaiting(r.waiting)).catch(() => {});
  }, []);

  const open = (path: string) => `${origin}${path}`;

  return (
    <div className="min-h-dvh bg-card p-4 text-ink sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <a href={open("/")} target="_blank" rel="noopener" className="flex items-center gap-2.5">
          <Mark size={30} />
          <span className="font-[family-name:var(--font-display)] text-lg font-semibold">Lost &amp; Found</span>
        </a>
        {waiting !== null && <span className="text-sm text-muted">{waiting} items waiting at security</span>}
      </div>

      <form
        role="search"
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          window.open(open(q.trim() ? `/board?q=${encodeURIComponent(q.trim())}` : "/board"), "_blank", "noopener");
        }}
      >
        <label htmlFor="embed-q" className="sr-only">
          What did you lose?
        </label>
        <input
          id="embed-q"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="What did you lose?"
          className="neu-inset min-h-11 w-full rounded-lg px-3.5 text-ink placeholder:text-muted/75"
        />
        <button type="submit" className="min-h-11 shrink-0 rounded-lg bg-brand px-4 font-semibold text-brand-ink">
          Search
        </button>
      </form>

      <p className="mt-5 text-sm font-semibold">Handed in recently</p>
      <ul className="mt-2 space-y-2">
        {items === null && [0, 1, 2].map((i) => <li key={i} className="h-16 animate-pulse rounded-md bg-paper" aria-hidden />)}
        {items?.length === 0 && <li className="text-sm text-muted">Nothing at the desks right now.</li>}
        {items?.map((it) => (
          <li key={it._id}>
            <a href={open(`/board/${it._id}`)} target="_blank" rel="noopener" className="claim-tag flex items-center gap-3 py-2.5 pr-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded bg-[#13213c]/[0.07] text-[9px] text-[var(--tag-muted)]">
                {it.photos[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={it.photos[0]} alt="" className="h-full w-full object-cover" />
                ) : (
                  "Private"
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[0.95rem] font-semibold">{it.title}</span>
                <span className="tag-muted block truncate text-xs">{it.foundBlock?.name}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>

      <div className="mt-4 grid grid-cols-2 gap-2 text-sm font-semibold">
        <a href={open("/report")} target="_blank" rel="noopener" className="rounded-lg border border-line-strong px-3 py-2.5 text-center hover:border-brand">
          I found something
        </a>
        <a href={open("/board")} target="_blank" rel="noopener" className="rounded-lg border border-line-strong px-3 py-2.5 text-center hover:border-brand">
          See all found items
        </a>
      </div>
    </div>
  );
}
