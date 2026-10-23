"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, apiUpload, type Block, type Category } from "@/lib/api";
import type { PublicItem } from "@/lib/items";
import { useSession } from "@/lib/session";
import { ItemCard } from "@/components/ItemCard";
import { PhotoPicker } from "@/components/PhotoPicker";
import { Button, ButtonLink, EmptyState, Input, Notice, Select, Spinner } from "@/components/ui";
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Found items</h1>
          <p className="mt-1 max-w-xl text-muted">
            Everything handed in to campus security. Identifying details are hidden; you&rsquo;ll be asked about them when
            you collect.
          </p>
        </div>
        <ButtonLink href={user ? "/lost/new" : "/login?next=/lost/new"} variant="signal">
          Tell us what you lost
        </ButtonLink>
      </div>

      {/* Filters: liquid glass bar */}
      <div className="liquid mt-8 grid gap-3 rounded-2xl p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <label htmlFor="q" className="sr-only">
          Search
        </label>
        <Input id="q" type="search" placeholder="Search: black backpack, Dell, keys" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select id="category" aria-label="Type of item" value={filters.category} onChange={set("category")}>
          <option value="">All types</option>
          {categories.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select id="block" aria-label="Where it was found" value={filters.block} onChange={set("block")}>
          <option value="">Anywhere on campus</option>
          {blocks.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name}
            </option>
          ))}
        </Select>
        <Select id="days" aria-label="When it was found" value={filters.days} onChange={set("days")}>
          <option value="">Any time</option>
          <option value="1">Last 24 hours</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </Select>
        <Button type="button" variant="primary" aria-expanded={photoOpen} onClick={() => setPhotoOpen((o) => !o)}>
          Search by photo
        </Button>
      </div>

      {photoOpen && (
        <section className="glass mt-4 rounded-2xl p-5 sm:p-7" aria-labelledby="photo-search-title">
          <h2 id="photo-search-title" className="text-2xl font-bold">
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
              <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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

      <div className="mt-8">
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
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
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
    </>
  );
}
