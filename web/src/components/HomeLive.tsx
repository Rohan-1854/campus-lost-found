"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type Category } from "@/lib/api";
import type { PublicItem } from "@/lib/items";

/* ---------- Search, the first thing on the page ---------- */

const POPULAR = ["phone", "id-card", "wallet", "keys", "bag", "laptop", "bottle", "earphones"];

export function HeroSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [cats, setCats] = useState<Category[]>([]);
  useEffect(() => {
    api<{ categories: Category[] }>("/campus/categories")
      .then((r) => {
        const bySlug = new Map(r.categories.map((c) => [c.slug, c]));
        const picked = POPULAR.map((s) => bySlug.get(s)).filter(Boolean) as Category[];
        setCats(picked.length >= 4 ? picked.slice(0, 6) : r.categories.slice(0, 6));
      })
      .catch(() => {});
  }, []);

  return (
    <div className="mt-8">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(q.trim() ? `/board?q=${encodeURIComponent(q.trim())}` : "/board");
        }}
        className="flex flex-col gap-2 rounded-xl border border-line-strong bg-card p-2 shadow-[var(--shadow-md)] focus-within:border-brand sm:flex-row"
      >
        <label htmlFor="hero-q" className="sr-only">
          What did you lose?
        </label>
        <div className="flex flex-1 items-center gap-3 px-3">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-muted" aria-hidden>
            <path d="M21 21l-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z" />
          </svg>
          <input
            id="hero-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Black backpack, Dell charger, ID card..."
            className="h-12 w-full bg-transparent text-[1.05rem] text-ink outline-none placeholder:text-muted/75"
          />
        </div>
        <button type="submit" className="h-12 rounded-lg bg-brand px-6 font-semibold text-brand-ink hover:bg-[color-mix(in_srgb,var(--brand)_86%,black)]">
          Search found items
        </button>
      </form>
      {cats.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-muted">Often lost:</span>
          {cats.map((c) => (
            <Link
              key={c._id}
              href={`/board?category=${c._id}`}
              className="rounded-full border border-line-strong bg-card px-3.5 py-1.5 text-sm font-medium hover:border-brand hover:text-brand"
            >
              {c.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- The desk counter: what was handed in most recently ---------- */

/** "Today", "Yesterday" or "3 Dec" for a found date (YYYY-MM-DD, campus time). */
function dayLabel(day: string | null) {
  if (!day) return "";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const yest = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() - 864e5));
  if (day === today) return "Today";
  if (day === yest) return "Yesterday";
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function RecentCounter() {
  const [items, setItems] = useState<PublicItem[] | null>(null);
  const [sum, setSum] = useState<{ waiting: number; returned30d: number } | null>(null);
  useEffect(() => {
    api<{ items: PublicItem[] }>("/board").then((r) => setItems(r.items.slice(0, 4))).catch(() => setItems([]));
    api<{ waiting: number; returned30d: number }>("/board/summary").then(setSum).catch(() => {});
  }, []);

  return (
    <aside aria-labelledby="recent-title" className="relative">
      <div className="rounded-xl border border-line bg-card p-5 shadow-[var(--shadow-md)] sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="recent-title" className="font-[family-name:var(--font-sans)] text-base !font-semibold tracking-normal">
            Handed in recently
          </h2>
          <Link href="/board" className="text-sm font-semibold text-brand hover:underline">
            See all
          </Link>
        </div>
        <ul className="mt-4 space-y-3">
          {items === null &&
            [0, 1, 2].map((i) => <li key={i} className="h-[76px] animate-pulse rounded-md bg-paper" aria-hidden />)}
          {items?.length === 0 && <li className="rounded-md border border-dashed border-line-strong p-5 text-sm text-muted">Nothing at the desks right now.</li>}
          {items?.map((it) => (
            <li key={it._id}>
              <Link href={`/board/${it._id}`} className="claim-tag flex items-center gap-3 py-3 pr-4 hover:brightness-[1.03]">
                <span className="grid h-[52px] w-[52px] shrink-0 place-items-center overflow-hidden rounded bg-[#13213c]/[0.07] text-[10px] leading-tight text-[var(--tag-muted)]">
                  {it.photos[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.photos[0]} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="px-1 text-center">{it.photosHidden ? "Kept private" : "No photo"}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{it.title}</span>
                  <span className="tag-muted block truncate text-sm">{it.foundBlock?.name}</span>
                </span>
                <span className="tag-muted shrink-0 text-xs">{dayLabel(it.foundOn)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
          <div>
            <dt className="text-sm text-muted">Waiting to be collected</dt>
            <dd className="tabular mt-0.5 font-[family-name:var(--font-display)] text-3xl font-semibold">{sum ? sum.waiting : "–"}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Returned in the last 30 days</dt>
            <dd className="tabular mt-0.5 font-[family-name:var(--font-display)] text-3xl font-semibold">{sum ? sum.returned30d : "–"}</dd>
          </div>
        </dl>
      </div>
    </aside>
  );
}

/* ---------- Collection points, with live open/closed status ---------- */

interface Office {
  _id: string;
  name: string;
  landmark?: string;
  phone?: string;
  opensAt: string;
  closesAt: string;
  location?: { lat: number; lng: number };
}

function campusMinutesNow() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}
const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
};
function time12(t: string) {
  const [h, m] = t.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const hh = h % 12 || 12;
  return m ? `${hh}:${String(m).padStart(2, "0")} ${suffix}` : `${hh} ${suffix}`;
}

export function CollectionPoints() {
  const [offices, setOffices] = useState<Office[] | null>(null);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    api<{ offices: Office[] }>("/campus/offices").then((r) => setOffices(r.offices)).catch(() => setOffices([]));
    setNow(campusMinutesNow());
    const t = setInterval(() => setNow(campusMinutesNow()), 60_000);
    return () => clearInterval(t);
  }, []);

  if (offices === null) return <div className="h-40 animate-pulse rounded-xl bg-card" aria-hidden />;
  return (
    <ul className="grid gap-5 md:grid-cols-2">
      {offices.map((o) => {
        const open = now !== null && now >= toMin(o.opensAt) && now < toMin(o.closesAt);
        return (
          <li key={o._id} className="flex flex-col rounded-xl border border-line bg-card p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-xl">{o.name}</h3>
                {o.landmark && <p className="mt-1 text-muted">{o.landmark}</p>}
              </div>
              {now !== null && (
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    open ? "bg-ok-bg text-ok" : "bg-paper text-muted"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${open ? "bg-ok" : "bg-muted/60"}`} aria-hidden />
                  {open ? "Open now" : "Closed now"}
                </span>
              )}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-muted">Hours, every day</dt>
                <dd className="tabular mt-0.5 font-semibold">
                  {time12(o.opensAt)} to {time12(o.closesAt)}
                </dd>
              </div>
              {o.phone && (
                <div>
                  <dt className="text-muted">Phone</dt>
                  <dd className="mt-0.5 font-semibold">
                    <a href={`tel:${o.phone}`} className="hover:underline">
                      {o.phone}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
            {o.location && (
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${o.location.lat},${o.location.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex items-center gap-2 self-start text-sm font-semibold text-brand hover:underline"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                  <circle cx="12" cy="9.5" r="2.5" />
                </svg>
                Directions
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
