"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Category } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { useLiveRefresh } from "@/lib/live";
import { QrCode } from "@/components/Qr";
import { Button, EmptyState, Field, Input, Notice, Panel, Select, Spinner } from "@/components/ui";
import { formatDateTime } from "@/lib/items";

interface Belonging {
  _id: string;
  tagCode: string;
  title: string;
  color: string;
  brand: string;
  description: string;
  category: { _id: string; name: string } | null;
  status: "active" | "lost" | "archived";
  lostReport: string | null;
  lastFoundItem: string | null;
  lastFoundAt: string | null;
}

function tagUrl(code: string) {
  return `${window.location.origin}/t/${code}`;
}

/**
 * Registered belongings with printable QR stickers. If one goes missing, a finder scans the
 * sticker, the report is pre-filled, and the owner is told straight away.
 */
export default function BelongingsPage() {
  const { ready } = useRequireUser();
  const router = useRouter();
  const [list, setList] = useState<Belonging[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState({ category: "", title: "", color: "", brand: "", description: "" });
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [origin, setOrigin] = useState("");
  const [printing, setPrinting] = useState<Belonging | null>(null);

  const load = useCallback(() => {
    api<{ belongings: Belonging[] }>("/tags/mine")
      .then((r) => setList(r.belongings))
      .catch((e) => setMsg({ tone: "warn", text: (e as Error).message }));
  }, []);

  useEffect(() => {
    if (!ready) return;
    setOrigin(window.location.origin);
    load();
    api<{ categories: Category[] }>("/campus/categories").then((r) => setCategories(r.categories));
  }, [ready, load]);
  useLiveRefresh(["items", "lost"], load);

  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(() => {
      window.print();
      setPrinting(null);
    }, 300);
    return () => clearTimeout(t);
  }, [printing]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!form.category || form.title.trim().length < 3) {
      setMsg({ tone: "warn", text: "Choose a type and give it a short name, like \"Grey Wildcraft backpack\"." });
      return;
    }
    setBusy(true);
    try {
      const { belonging } = await api<{ belonging: Belonging }>("/tags", { method: "POST", body: form });
      setList((l) => [belonging, ...(l ?? [])]);
      setForm({ category: "", title: "", color: "", brand: "", description: "" });
      setAdding(false);
      setMsg({ tone: "ok", text: `Registered. Print its sticker and stick it somewhere visible, like inside the lid or on the back.` });
    } catch (err) {
      setMsg({ tone: "warn", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function markLost(b: Belonging) {
    setMsg(null);
    try {
      const { lostReport } = await api<{ lostReport: string }>(`/tags/${b._id}/lost`, { method: "POST" });
      router.push(`/lost/${lostReport}`);
    } catch (err) {
      setMsg({ tone: "warn", text: (err as Error).message });
    }
  }

  async function remove(b: Belonging) {
    await api(`/tags/${b._id}`, { method: "DELETE" }).catch(() => {});
    setList((l) => (l ?? []).filter((x) => x._id !== b._id));
  }

  async function foundAgain(b: Belonging) {
    await api(`/tags/${b._id}/found-again`, { method: "POST" }).catch(() => {});
    load();
  }

  if (!ready) return <Spinner />;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">My belongings</h1>
          <p className="mt-1 max-w-2xl text-muted">
            Register things you carry every day and put a QR sticker on them. Whoever finds one scans it, and you&rsquo;re told
            the moment they report it. The sticker never shows your name or number.
          </p>
        </div>
        {!adding && <Button onClick={() => setAdding(true)}>Register a belonging</Button>}
      </div>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {adding && (
        <form onSubmit={add} className="no-print">
          <Panel title="Register a belonging">
            <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              <Field label="What is it?">
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  <option value="">Choose a type</option>
                  {categories.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Short name" hint="Don't include your name. Example: Grey Wildcraft backpack">
                <Input value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </Field>
              <Field label="Colour">
                <Input value={form.color} maxLength={40} onChange={(e) => setForm({ ...form, color: e.target.value })} />
              </Field>
              <Field label="Brand">
                <Input value={form.brand} maxLength={40} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Anything else that helps match it" hint="Shown only to you and used for matching">
                  <Input value={form.description} maxLength={300} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </Field>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button type="submit" disabled={busy}>
                {busy ? "Saving" : "Register and create sticker"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </Panel>
        </form>
      )}

      {list === null ? (
        <Spinner />
      ) : list.length === 0 ? (
        !adding && (
          <EmptyState
            title="Nothing registered yet"
            body="Register your bag, laptop, ID card or bottle. If it goes missing, it can find its way back faster."
            action={<Button onClick={() => setAdding(true)}>Register a belonging</Button>}
          />
        )
      ) : (
        <ul className="no-print grid gap-4 md:grid-cols-2">
          {list.map((b) => (
            <li key={b._id} className="glass flex gap-5 rounded-2xl p-5">
              {origin && <QrCode value={`${origin}/t/${b.tagCode}`} size={112} />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-lg">{b.title}</h2>
                  {b.status === "lost" && <span className="rounded-full bg-warn-bg px-2.5 py-0.5 text-xs font-bold text-warn">Marked lost</span>}
                </div>
                <p className="text-sm text-muted">{[b.category?.name, b.color, b.brand].filter(Boolean).join(", ")}</p>
                <p className="tabular mt-1 text-sm font-semibold tracking-wider">Tag {b.tagCode}</p>
                {b.lastFoundAt && (
                  <p className="mt-2 rounded-lg bg-ok-bg px-3 py-2 text-sm text-ok">
                    Reported found {formatDateTime(b.lastFoundAt)}. Check{" "}
                    <Link href="/board" className="font-semibold underline">
                      the board
                    </Link>{" "}
                    once security logs it in.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="ghost" className="min-h-9 px-3 py-1.5 text-sm" onClick={() => setPrinting(b)}>
                    Print sticker
                  </Button>
                  {b.status === "lost" ? (
                    <>
                      {b.lostReport && (
                        <Link href={`/lost/${b.lostReport}`} className="rounded-xl border border-line px-3 py-1.5 text-sm font-semibold hover:bg-paper">
                          See matches
                        </Link>
                      )}
                      <Button variant="ghost" className="min-h-9 px-3 py-1.5 text-sm" onClick={() => foundAgain(b)}>
                        I have it again
                      </Button>
                    </>
                  ) : (
                    <Button variant="ghost" className="min-h-9 px-3 py-1.5 text-sm" onClick={() => markLost(b)}>
                      I lost this
                    </Button>
                  )}
                  <button type="button" onClick={() => remove(b)} className="px-2 text-sm text-muted hover:text-warn">
                    Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Printable sticker sheet: only this shows when printing */}
      {printing && (
        <div className="print-only">
          <div className="grid grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex flex-col items-center rounded-xl border border-dashed border-[#999] p-4 text-center text-[#111]">
                <QrCode value={tagUrl(printing.tagCode)} size={130} />
                <p className="mt-2 text-sm font-bold">If found, scan me</p>
                <p className="text-xs">Campus Lost &amp; Found, tag {printing.tagCode}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
