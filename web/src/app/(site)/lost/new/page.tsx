"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, apiUpload, type Block, type Category } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { PhotoPicker } from "@/components/PhotoPicker";
import { Button, Field, Input, Select, Spinner, Textarea, PageHeader } from "@/components/ui";

function localISO(d: Date) {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
}

export default function LostNewPage() {
  const { ready } = useRequireUser();
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);

  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [color, setColor] = useState("");
  const [brand, setBrand] = useState("");
  const [description, setDescription] = useState("");
  const [lostBlock, setLostBlock] = useState("");
  const [lostSpot, setLostSpot] = useState("");
  const [lostFrom, setLostFrom] = useState("");
  const [lostTo, setLostTo] = useState("");
  const [maxAt, setMaxAt] = useState<string | undefined>();
  const [photos, setPhotos] = useState<File[]>([]);

  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const now = new Date();
    setLostTo(localISO(now));
    setLostFrom(localISO(new Date(now.getTime() - 3 * 3600 * 1000)));
    setMaxAt(localISO(now));
    api<{ categories: Category[] }>("/campus/categories").then((r) => setCategories(r.categories));
    api<{ blocks: Block[] }>("/campus/blocks").then((r) => setBlocks(r.blocks));
  }, []);

  const grouped = useMemo(
    () =>
      blocks.reduce<Record<string, Block[]>>((acc, b) => {
        (acc[b.type] ||= []).push(b);
        return acc;
      }, {}),
    [blocks]
  );

  if (!ready) return <Spinner />;

  function missing() {
    if (!category) return "Choose what kind of item it is.";
    if (title.trim().length < 3) return "Give the item a short name, like \"Blue phone\".";
    if (!lostFrom || !lostTo) return "Enter roughly when you lost it.";
    if (new Date(lostTo) < new Date(lostFrom)) return "The end of the time range must be after the start.";
    return "";
  }
  const error = serverError || (tried ? missing() : "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    setServerError("");
    if (missing()) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("category", category);
    fd.append("title", title);
    fd.append("color", color);
    fd.append("brand", brand);
    fd.append("description", description);
    fd.append("lostBlock", lostBlock);
    fd.append("lostSpot", lostSpot);
    fd.append("lostFrom", new Date(lostFrom).toISOString());
    fd.append("lostTo", new Date(lostTo).toISOString());
    photos.forEach((p) => fd.append("photos", p));
    try {
      setProgress(0);
      const { report } = await apiUpload<{ report: { _id: string } }>("/lost", fd, setProgress);
      router.push(`/lost/${report._id}?new=1`);
    } catch (err) {
      setServerError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl" noValidate>
      <PageHeader
        crumbs={[{ href: "/", label: "Lost & Found" }, { label: "Report a lost item" }]}
        title="What did you lose?"
        description="We'll compare it with every found item right away, and email you if a match turns up later."
      />

      <div className="mt-10 space-y-6">
        <section className="glass rounded-2xl p-5 sm:p-7">
          <h2 className="mb-5 text-2xl font-bold">Describe it</h2>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Type of item</legend>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <label key={c._id} className="cursor-pointer">
                  <input type="radio" name="category" value={c._id} checked={category === c._id} onChange={() => setCategory(c._id)} className="peer sr-only" />
                  <span
                    className={`inline-block rounded-full px-4 py-2 text-sm font-semibold peer-focus-visible:outline-3 peer-focus-visible:outline-[var(--signal-deep)] ${
                      category === c._id ? "bg-brand text-brand-ink ring-1 ring-brand" : "glass"
                    }`}
                  >
                    {c.name}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Short name">
                <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Blue phone" maxLength={80} />
              </Field>
            </div>
            <Field label="Colour">
              <Input id="color" value={color} onChange={(e) => setColor(e.target.value)} placeholder="Navy blue" maxLength={40} />
            </Field>
            <Field label="Brand">
              <Input id="brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Samsung" maxLength={40} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="What it looks like" hint="Describe the outside. Keep the details only you would know for the security desk.">
                <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="Clear back cover, small crack on the top edge" />
              </Field>
            </div>
          </div>
        </section>

        <section className="glass rounded-2xl p-5 sm:p-7">
          <h2 className="mb-5 text-2xl font-bold">Where and when</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Where you think you lost it" hint="Leave as 'Not sure' if you don't know">
              <Select id="lostBlock" value={lostBlock} onChange={(e) => setLostBlock(e.target.value)}>
                <option value="">Not sure</option>
                {Object.entries(grouped).map(([type, list]) => (
                  <optgroup key={type} label={type.replace("_", " ")}>
                    {list.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Exact spot (optional)">
              <Input id="lostSpot" value={lostSpot} onChange={(e) => setLostSpot(e.target.value)} placeholder="Reading hall" maxLength={120} />
            </Field>
            <Field label="Last had it">
              <Input id="lostFrom" type="datetime-local" value={lostFrom} max={maxAt} onChange={(e) => setLostFrom(e.target.value)} />
            </Field>
            <Field label="Noticed it was gone">
              <Input id="lostTo" type="datetime-local" value={lostTo} max={maxAt} onChange={(e) => setLostTo(e.target.value)} />
            </Field>
          </div>
        </section>

        <section className="rounded-2xl bg-[#16213e] p-5 text-[#eceff5] sm:p-7">
          <h2 className="text-2xl font-bold">Have a photo of it? (optional)</h2>
          <p className="mt-1 mb-5 text-sm opacity-85">
            An old photo of your item helps the AI match it with found-item photos. Only you and security staff can see it.
          </p>
          <div className="rounded-2xl bg-[#eceff5] p-4 text-[#16213e]">
            <PhotoPicker id="lostPhotos" label="Photos of your item" max={3} files={photos} onChange={setPhotos} />
          </div>
        </section>
      </div>

      <div className="sticky bottom-3 z-10 mt-8">
        <div className="liquid flex flex-col gap-3 rounded-2xl p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="px-2 text-sm" aria-live="polite">
            {error ? <span className="font-semibold text-warn">{error}</span> : <span className="text-muted">We&rsquo;ll check the board as soon as you submit.</span>}
          </div>
          <Button type="submit" variant="signal" disabled={busy} className="shrink-0">
            {busy ? (progress < 100 ? `Uploading ${progress}%` : "Searching found items") : "Find my item"}
          </Button>
        </div>
      </div>
    </form>
  );
}
