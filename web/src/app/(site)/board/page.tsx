"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, apiUpload, type Block, type Category } from "@/lib/api";
import type { PublicItem } from "@/lib/items";
import { useSession } from "@/lib/session";
import { ItemCard } from "@/components/ItemCard";
import { PhotoPicker } from "@/components/PhotoPicker";
import { Button, ButtonLink, EmptyState, Input, Notice, PageHeader, Select, Spinner } from "@/components/ui";
import { useLiveRefresh } from "@/lib/live";

interface Filters {
  q: string;
  category: string;
  block: string;
  days: string;
}

interface PhotoResult {
  similarity: number;
  item: PublicItem;
}

export default function BoardPage() {
  const { user } = useSession();
  const [categories, setCategories] = useState<Category[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [filters, setFilters] = useState<Filters>({ q: "", category: "", block: "", days: "" });
  const [query, setQuery] = useState("");

  const [items, setItems] = useState<PublicItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const [photoOpen, setPhotoOpen] = useState(false);
  const [photo, setPhoto] = useState<File[]>([]);
  const [photoResults, setPhotoResults] = useState<PhotoResult[] | null>(null);
  const [photoMethod, setPhotoMethod] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const sentinel = useRef<HTMLDivElement>(null);

  // Start from ?q= or ?category= (links from the home page and the college website widget)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const q = p.get("q")?.slice(0, 60) ?? "";
    const category = p.get("category") ?? "";
    if (q || category) {
      setQuery(q);
      setFilters((f) => ({ ...f, q, category: /^[a-f0-9]{24}$/.test(category) ? category : "" }));
    }
  }, []);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    api<{ categories: Category[] }>("/campus/categories").then((r) => setCategories(r.categories));
    api<{ blocks: Block[] }>("/campus/blocks").then((r) => setBlocks(r.blocks));
  }, []);

  // Debounce the search box
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => ({ ...f, q: query })), 300);
    return () => clearTimeout(t);
  }, [query]);

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && p.set(k, v));
    return p;
  }, [filters]);

  // Refetch quietly when items change anywhere (new hand-ins appear without a reload).
  const [tick, setTick] = useState(0);
  useLiveRefresh(["items"], () => setTick((t) => t + 1));
  const lastQs = useRef("");

  useEffect(() => {
    let alive = true;
    if (lastQs.current !== String(qs)) setItems(null);
    lastQs.current = String(qs);
    setError("");
    api<{ items: PublicItem[]; nextCursor: string | null }>(`/board?${qs}`)
      .then((r) => {
        if (!alive) return;
        setItems(r.items);
        setCursor(r.nextCursor);
      })
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [qs, tick]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const p = new URLSearchParams(qs);
      p.set("cursor", cursor);
      const r = await api<{ items: PublicItem[]; nextCursor: string | null }>(`/board?${p}`);
      setItems((list) => [...(list ?? []), ...r.items]);
      setCursor(r.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, qs]);

  // Infinite scroll
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  async function searchByPhoto() {
    if (!photo[0]) return;
    setSearching(true);
    setError("");
    const fd = new FormData();
    fd.append("photo", photo[0]);
    try {
      const r = await apiUpload<{ method: string | null; results: PhotoResult[] }>("/board/photo-search", fd);
      setPhotoResults(r.results);
      setPhotoMethod(r.method);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  }

  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLSelectElement>) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const filtered = filters.q || filters.category || filters.block || filters.days;

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/", label: "Lost & Found" }, { label: "Found items" }]}
        title="Found items"
        description="Everything handed in to campus security. Identifying details are hidden; you'll be asked about them when you collect."
        actions={
          <ButtonLink href={user ? "/lost/new" : "/login?next=/lost/new"} variant="signal">
            Tell us what you lost
          </ButtonLink>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-10">
        {/* Filters */}
        <aside aria-label="Filters" className="lg:sticky lg:top-24 lg:self-start">
          <div className="flex items-center gap-3 lg:block">
            <div className="flex-1">
              <label htmlFor="q" className="mb-1.5 hidden text-sm font-semibold lg:block">
                Search
              </label>
              <Input id="q" type="search" placeholder="Black backpack, Dell, keys" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <button
              type="button"
              className="flex min-h-11 items-center gap-2 rounded-lg border border-line-strong bg-card px-4 text-sm font-semibold lg:hidden"
              aria-expanded={showFilters}
              aria-controls="filter-fields"
              onClick={() => setShowFilters((o) => !o)}
            >
              Filters
              {(filters.category || filters.block || filters.days) && <span className="h-2 w-2 rounded-full bg-brand" aria-label="Filters on" />}
            </button>
          </div>
          <div id="filter-fields" className={`mt-5 space-y-5 ${showFilters ? "block" : "hidden"} lg:block`}>
            <div>
              <label htmlFor="category" className="mb-1.5 block text-sm font-semibold">
                Type of item
              </label>
              <Select id="category" value={filters.category} onChange={set("category")}>
                <option value="">All types</option>
                {categories.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="block" className="mb-1.5 block text-sm font-semibold">
                Where it was found
              </label>
              <Select id="block" value={filters.block} onChange={set("block")}>
                <option value="">Anywhere on campus</option>
                {blocks.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-semibold">When it was found</legend>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  ["", "Any time"],
                  ["1", "Last 24 hours"],
                  ["7", "Last 7 days"],
                  ["30", "Last 30 days"],
                ].map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={filters.days === v}
                    onClick={() => setFilters((f) => ({ ...f, days: v }))}
                    className="min-h-10 rounded-lg border border-line-strong bg-card px-2 text-sm font-medium aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            {filtered && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setFilters({ q: "", category: "", block: "", days: "" });
                }}
                className="text-sm font-semibold text-brand hover:underline"
              >
                Clear all filters
              </button>
            )}
            <div className="rounded-xl border border-line bg-card p-4">
              <p className="font-semibold">Have a photo of it?</p>
              <p className="mt-1 text-sm text-muted">We compare it with every found item.</p>
              <Button type="button" variant="ghost" className="mt-3 w-full" aria-expanded={photoOpen} onClick={() => setPhotoOpen((o) => !o)}>
                {photoOpen ? "Close photo search" : "Search by photo"}
              </Button>
            </div>
          </div>
        </aside>

        <div className="min-w-0">
      {photoOpen && (
        <section className="glass rounded-xl p-5 sm:p-7" aria-labelledby="photo-search-title">
          <h2 id="photo-search-title" className="text-2xl">
            Search with a photo of your item
          </h2>
          <p className="mt-1 max-w-2xl text-muted">
            An old photo of the same item, or a similar one from the internet, works. We compare it with every found item
            and show the closest. Your photo is not saved.
          </p>
          <div className="mt-5 flex flex-wrap items-end gap-4">
            <PhotoPicker id="searchPhoto" label="Your photo" files={photo} onChange={(f) => { setPhoto(f); setPhotoResults(null); }} />
            <Button type="button" variant="signal" disabled={!photo[0] || searching} onClick={searchByPhoto}>
              {searching ? "Comparing photos" : "Find similar items"}
            </Button>
          </div>
          {photoResults && (
            <div className="mt-6">
              <p className="text-sm text-muted">
                {photoResults.length === 0
                  ? "No found items with photos to compare yet."
                  : photoMethod === "ai"
                    ? "Ranked by AI image similarity."
                    : "Ranked by colour and shape similarity."}
              </p>
              <ul className="mt-4 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {photoResults.slice(0, 6).map((r) => (
                  <li key={r.item._id}>
                    <ItemCard item={r.item} badge={`${r.similarity}% similar`} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {error && (
        <div className="mt-6">
          <Notice tone="warn">{error}</Notice>
        </div>
      )}

      <div className={photoOpen || error ? "mt-8" : ""}>
        {items !== null && items.length > 0 && (
          <p className="mb-5 text-sm text-muted" aria-live="polite">
            {filtered ? "Matching items" : "All items at security"}, newest first
          </p>
        )}
        {items === null ? (
          <Spinner label="Loading found items" />
        ) : items.length === 0 ? (
          <EmptyState
            title={filtered ? "No found items match these filters" : "No items in custody right now"}
            body={
              filtered
                ? "Try fewer words or a wider time range. You can also tell us what you lost and we'll email you if it turns up."
                : "Items appear here as soon as a security officer logs them in. Tell us what you lost and we'll alert you."
            }
            action={
              <ButtonLink href={user ? "/lost/new" : "/login?next=/lost/new"} variant="primary">
                Tell us what you lost
              </ButtonLink>
            }
          />
        ) : (
          <>
            <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((it) => (
                <li key={it._id}>
                  <ItemCard item={it} />
                </li>
              ))}
            </ul>
            <div ref={sentinel} className="h-px" aria-hidden />
            {loadingMore && <Spinner label="Loading more" />}
            {!cursor && items.length > 6 && <p className="mt-8 text-center text-sm text-muted">That&rsquo;s everything.</p>}
          </>
        )}
      </div>
        </div>
      </div>
    </>
  );
}
