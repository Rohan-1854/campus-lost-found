"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, apiUpload, type Block, type Category } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { PhotoPicker } from "@/components/PhotoPicker";
import { Button, Field, Input, Select, Spinner, Textarea, PageHeader } from "@/components/ui";

const TYPE_LABELS: Record<string, string> = {
  academic: "Academic blocks",
  administrative: "Administrative",
  hostel: "Hostels",
  mess: "Mess",
  food_court: "Food courts",
  park: "Parks",
  parking: "Parking",
  sports: "Sports",
  other: "Other places",
};

function localNow() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

interface TagInfo {
  tagCode: string;
  title: string;
  color: string;
  brand: string;
  category: { _id: string; name: string };
}

interface QA {
  question: string;
  answer: string;
}

export default function ReportPage() {
  const { ready } = useRequireUser();
  const router = useRouter();

  const [categories, setCategories] = useState<Category[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);

  const [photos, setPhotos] = useState<File[]>([]);
  const [locationPhoto, setLocationPhoto] = useState<File[]>([]);
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [color, setColor] = useState("");
  const [brand, setBrand] = useState("");
  const [description, setDescription] = useState("");
  const [foundBlock, setFoundBlock] = useState("");
  const [foundSpot, setFoundSpot] = useState("");
  const [foundAt, setFoundAt] = useState("");
  const [maxAt, setMaxAt] = useState<string | undefined>(undefined);
  const [hiddenDetails, setHiddenDetails] = useState("");
  const [questions, setQuestions] = useState<QA[]>([{ question: "", answer: "" }]);

  const [serverError, setServerError] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [tag, setTag] = useState<TagInfo | null>(null);

  useEffect(() => {
    // set on the client only; the current time must not be baked into the prerendered page
    const now = localNow();
    setFoundAt(now);
    setMaxAt(now);
    api<{ categories: Category[] }>("/campus/categories").then((r) => setCategories(r.categories));
    api<{ blocks: Block[] }>("/campus/blocks").then((r) => setBlocks(r.blocks));
    // Opened from a scanned QR sticker: /report?tag=T7K3M9QX fills in what the owner registered.
    const code = new URLSearchParams(window.location.search).get("tag");
    if (code) {
      api<{ tag: TagInfo }>(`/tags/code/${encodeURIComponent(code)}`)
        .then(({ tag }) => {
          setTag(tag);
          setCategory(tag.category._id);
          setTitle(tag.title);
          setColor(tag.color);
          setBrand(tag.brand);
        })
        .catch(() => {});
    }
  }, []);

  const hints = categories.find((c) => c._id === category)?.verificationHints ?? [];
  const office = blocks.find((b) => b._id === foundBlock)?.nearestOffice;
  const grouped = useMemo(
    () =>
      blocks.reduce<Record<string, Block[]>>((acc, b) => {
        (acc[b.type] ||= []).push(b);
        return acc;
      }, {}),
    [blocks]
  );

  if (!ready) return <Spinner />;

  const error = serverError || (tried ? missing() : "");

  function setQ(i: number, k: keyof QA, v: string) {
    setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, [k]: v } : q)));
  }

  function missing() {
    if (photos.length === 0) return "Add at least one photo of the item.";
    if (!foundAt) return "Enter when you found it.";
    if (!category) return "Choose what kind of item it is.";
    if (title.trim().length < 3) return "Give the item a short name, like \"Black backpack\".";
    if (!foundBlock) return "Choose where you found it.";
    if (locationPhoto.length === 0) return "Add a photo of the spot where you found it.";
    if (hiddenDetails.trim().length < 5) return "Write at least one detail only the owner would know.";
    if (!questions.some((q) => q.question.trim() && q.answer.trim())) return "Add at least one question and its answer.";
    return "";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    setServerError("");
    if (missing()) return;
    setBusy(true);
    const fd = new FormData();
    photos.forEach((p) => fd.append("photos", p));
    fd.append("locationPhoto", locationPhoto[0]);
    fd.append("category", category);
    fd.append("title", title);
    fd.append("color", color);
    fd.append("brand", brand);
    fd.append("description", description);
    fd.append("foundBlock", foundBlock);
    fd.append("foundSpot", foundSpot);
    fd.append("foundAt", new Date(foundAt).toISOString());
    fd.append("hiddenDetails", hiddenDetails);
    fd.append("questions", JSON.stringify(questions.filter((q) => q.question.trim() && q.answer.trim())));
    if (tag) fd.append("tagCode", tag.tagCode);
    try {
      setProgress(0);
      const { item } = await apiUpload<{ item: { _id: string } }>("/items", fd, setProgress);
      router.push(`/items/${item._id}?new=1`);
    } catch (err) {
      setServerError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl" noValidate>
      <PageHeader
        crumbs={[{ href: "/", label: "Lost & Found" }, { label: "Report a found item" }]}
        title="Report a found item"
        description="Takes about a minute. After this, we'll show you which security office to take it to."
      />
      {tag && (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-[#c4b5fd] bg-[#f3efff] p-4 text-[#3b2a7a]">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#7c3aed]" aria-hidden />
          <p className="text-sm">
            <strong>Registered item, tag {tag.tagCode}.</strong> We filled in what its owner registered, and they will be notified
            the moment you submit. Please still hand it in at the security office.
          </p>
        </div>
      )}

      <ol className="mt-10 space-y-6">
        {/* 1. Photos */}
        <li className="glass rounded-2xl p-5 sm:p-7">
          <StepTitle n={1} title="Photograph the item" />
          <PhotoPicker
            id="photos"
            label="Item photos"
            max={3}
            files={photos}
            onChange={setPhotos}
            hint="Up to 3 photos. Show the whole item, but keep names, ID numbers and screens out of the shot."
          />
        </li>

        {/* 2. What */}
        <li className="glass rounded-2xl p-5 sm:p-7">
          <StepTitle n={2} title="What is it?" />
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Type of item</legend>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <label key={c._id} className="cursor-pointer">
                  <input
                    type="radio"
                    name="category"
                    value={c._id}
                    checked={category === c._id}
                    onChange={() => setCategory(c._id)}
                    className="peer sr-only"
                  />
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
              <Field label="Short name" hint="What someone would search for, e.g. &quot;Black backpack&quot;">
                <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
              </Field>
            </div>
            <Field label="Colour">
              <Input id="color" value={color} onChange={(e) => setColor(e.target.value)} placeholder="Black" maxLength={40} />
            </Field>
            <Field label="Brand (if visible)">
              <Input id="brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Wildcraft" maxLength={40} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="General description" hint="Shown publicly. Describe the look only. Save the identifying details for step 4.">
                <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
              </Field>
            </div>
          </div>
        </li>

        {/* 3. Where and when */}
        <li className="glass rounded-2xl p-5 sm:p-7">
          <StepTitle n={3} title="Where and when did you find it?" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Place on campus">
              <Select id="foundBlock" value={foundBlock} onChange={(e) => setFoundBlock(e.target.value)}>
                <option value="">Choose a block or area</option>
                {Object.entries(grouped).map(([type, list]) => (
                  <optgroup key={type} label={TYPE_LABELS[type] ?? type}>
                    {list.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Date and time">
              <Input id="foundAt" type="datetime-local" value={foundAt} max={maxAt} onChange={(e) => setFoundAt(e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Exact spot (optional)">
                <Input id="foundSpot" value={foundSpot} onChange={(e) => setFoundSpot(e.target.value)} placeholder="2nd floor, bench near the lift" maxLength={120} />
              </Field>
            </div>
          </div>
          <div className="mt-5">
            <PhotoPicker
              id="locationPhoto"
              label="Photo of the spot"
              files={locationPhoto}
              onChange={setLocationPhoto}
              hint="Only security staff can see this photo."
            />
          </div>
          {office && (
            <p className="mt-4 rounded-2xl bg-info-bg px-4 py-3 text-sm">
              You&rsquo;ll hand it in at <strong>{office.name}</strong>.
            </p>
          )}
        </li>

        {/* 4. Hidden details */}
        <li className="rounded-2xl bg-[#16213e] p-5 text-[#eceff5] sm:p-7">
          <StepTitle n={4} title="Hidden details for the owner check" dark />
          <p className="-mt-2 mb-5 text-sm opacity-85">
            Nobody sees this except security. They&rsquo;ll ask the person claiming the item about these details before
            handing it over.
          </p>
          {hints.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2" aria-label="Ideas">
              {hints.map((h) => (
                <span key={h} className="rounded-full bg-white/10 px-3 py-1 text-xs">
                  {h}
                </span>
              ))}
            </div>
          )}
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Identifying details</span>
            <textarea
              id="hiddenDetails"
              rows={3}
              value={hiddenDetails}
              onChange={(e) => setHiddenDetails(e.target.value)}
              maxLength={800}
              placeholder="Guitar-shaped keychain on the zip, DBMS notebook inside with a name on page 1"
              className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-base text-white placeholder:text-white/50 focus:border-[#ffc72c] focus:outline-none"
            />
          </label>
          <div className="mt-5 space-y-4">
            {questions.map((q, i) => (
              <div key={i} className="grid gap-3 rounded-2xl bg-white/5 p-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">Question {i + 1}</span>
                  <input
                    id={`q-${i}`}
                    value={q.question}
                    onChange={(e) => setQ(i, "question", e.target.value)}
                    placeholder="What is attached to the zip?"
                    maxLength={150}
                    className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-white placeholder:text-white/50 focus:border-[#ffc72c] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">Answer</span>
                  <input
                    id={`a-${i}`}
                    value={q.answer}
                    onChange={(e) => setQ(i, "answer", e.target.value)}
                    placeholder="A guitar keychain"
                    maxLength={150}
                    className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-white placeholder:text-white/50 focus:border-[#ffc72c] focus:outline-none"
                  />
                </label>
                {questions.length > 1 && (
                  <button
                    type="button"
                    className="justify-self-start text-sm font-semibold text-[#ffc72c] underline sm:col-span-2"
                    onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))}
                  >
                    Remove question {i + 1}
                  </button>
                )}
              </div>
            ))}
            {questions.length < 3 && (
              <button
                type="button"
                className="text-sm font-semibold text-[#ffc72c] underline"
                onClick={() => setQuestions((qs) => [...qs, { question: "", answer: "" }])}
              >
                Add another question
              </button>
            )}
          </div>
        </li>
      </ol>

      <div className="sticky bottom-3 z-10 mt-8">
        <div className="liquid flex flex-col gap-3 rounded-2xl p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="px-2 text-sm" aria-live="polite">
            {error ? <span className="font-semibold text-warn">{error}</span> : <span className="text-muted">Photos are cleaned of location data before saving.</span>}
          </div>
          <Button type="submit" variant="signal" disabled={busy} className="shrink-0">
            {busy ? (progress < 100 ? `Uploading ${progress}%` : "Saving report") : "Submit report"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function StepTitle({ n, title, dark = false }: { n: number; title: string; dark?: boolean }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <span
        className={`tabular grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 font-semibold ${dark ? "border-[#f5c04a] text-[#f5c04a]" : "border-brand text-brand"}`}
      >
        {n}
      </span>
      <h2 className="text-2xl font-bold">{title}</h2>
    </div>
  );
}
