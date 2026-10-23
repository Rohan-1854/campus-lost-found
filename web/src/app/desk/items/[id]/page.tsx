"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, apiUpload, type Role } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import {
  CUSTODY_LABELS,
  STATUS,
  formatDateTime,
  timeLeft,
  type QA,
  type StaffCustodyStep,
  type StaffItem,
} from "@/lib/items";
import { PhotoPicker } from "@/components/PhotoPicker";
import { Button, ButtonLink, Field, Input, Notice, Panel, Spinner } from "@/components/ui";
import { useLiveRefresh } from "@/lib/live";

const STAFF: Role[] = ["security", "admin"];

function DeskItem() {
  const { ready } = useRequireUser(STAFF);
  const { id } = useParams<{ id: string }>();
  const [item, setItem] = useState<StaffItem | null>(null);
  const [custody, setCustody] = useState<StaffCustodyStep[]>([]);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");
  const [now, setNow] = useState(0);
  const [handover, setHandover] = useState<HandoverRecord | null>(null);

  const apply = (r: { item: StaffItem; custody?: StaffCustodyStep[] }) => {
    setItem(r.item);
    if (r.custody) setCustody(r.custody);
  };

  const load = useCallback(async () => {
    try {
      const r = await api<{ item: StaffItem; custody: StaffCustodyStep[] }>(`/desk/items/${id}`);
      apply(r);
      if (r.item.status === "returned") {
        setHandover((await api<{ handover: HandoverRecord | null }>(`/desk/handovers/by-item/${id}`)).handover);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, [id]);
  useLiveRefresh(["items", "claims"], load);

  useEffect(() => {
    if (!ready) return;
    setNow(Date.now());
    load();
  }, [ready, load]);

  if (error && !item) return <Notice tone="warn">{error}</Notice>;
  if (!ready || !item) return <Spinner />;

  const st = STATUS[item.status] ?? { label: item.status, tone: "pending" as const };
  const awaiting = item.status === "awaiting_dropoff";
  const stored = ["in_custody", "claim_in_progress"].includes(item.status);
  const unclaimed = item.status === "unclaimed";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tabular font-semibold text-muted">{item.refCode}</p>
          <h1 className="text-3xl font-bold">{item.title}</h1>
          <p className="mt-1 text-muted">
            {item.category?.name}
            {item.color ? `, ${item.color}` : ""}
            {item.brand ? `, ${item.brand}` : ""}
          </p>
        </div>
        <span className="clay rounded-full bg-[#16213e] px-4 py-2 text-sm font-bold text-[#ffc72c]">{st.label}</span>
      </div>

      {flash && <Notice tone="ok">{flash}</Notice>}
      {error && <Notice tone="warn">{error}</Notice>}
      {item.registeredTag && (
        <div className="flex items-start gap-3 rounded-xl border border-[#c4b5fd] bg-[#f3efff] p-4 text-[#3b2a7a]">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#7c3aed]" aria-hidden />
          <p className="text-sm">
            <strong>Registered QR sticker {item.registeredTag.tagCode}</strong> ({item.registeredTag.title}). Registered by{" "}
            {item.registeredTag.ownerName}
            {item.registeredTag.ownerRegistrationId ? `, ${item.registeredTag.ownerRegistrationId}` : ""}. They have been told it was
            found. Still verify them at the desk like any owner.
          </p>
        </div>
      )}

      <div className="bento">
        {/* Action tile */}
        <div className="sm:col-span-2 lg:col-span-2 lg:row-span-2">
          {awaiting ? (
            <ReceiveForm
              item={item}
              now={now}
              onDone={(r) => {
                apply(r);
                setFlash(`${r.item.title} logged in at ${r.item.custody.storageSlot}. It is now on the found-items board.`);
                setError("");
              }}
              onError={setError}
            />
          ) : unclaimed ? (
            <Panel title="Unclaimed">
              <p className="text-muted">
                Nobody collected this item in time, so it has left the board. Decide what happens to it in the disposal queue.
              </p>
              <ButtonLink href="/desk/disposal" className="mt-4">
                Open disposal queue
              </ButtonLink>
            </Panel>
          ) : stored ? (
            <MoveForm item={item} onDone={(r) => { apply(r); setFlash("Storage place updated."); }} onError={setError} />
          ) : (
            <Panel title="Closed">
              <p className="text-muted">This item is {st.label.toLowerCase()}. No more desk actions.</p>
            </Panel>
          )}
        </div>

        {/* Photos */}
        <div className="glass p-5 sm:col-span-2 sm:p-6">
          <h2 className="text-xl font-bold">Photos</h2>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {item.photos.map((src, i) => (
              <Photo key={src} src={src} label={`Finder photo ${i + 1}`} />
            ))}
            {item.officerPhotos.map((src, i) => (
              <Photo key={src} src={src} label={`Desk photo ${i + 1}`} />
            ))}
            {item.locationPhoto && <Photo src={item.locationPhoto} label="Where it was found (staff only)" />}
          </div>
        </div>

        {/* Finder */}
        <div className="neu-raised p-5 sm:col-span-2 sm:p-6">
          <h2 className="text-xl font-bold">Found by</h2>
          {item.reporter && (
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Name</dt>
              <dd className="font-semibold">{item.reporter.name}</dd>
              <dt className="text-muted">Registration ID</dt>
              <dd className="tabular font-semibold">{item.reporter.registrationId}</dd>
              <dt className="text-muted">Phone</dt>
              <dd className="tabular font-semibold">{item.reporter.phone}</dd>
              <dt className="text-muted">Found at</dt>
              <dd className="font-semibold">
                {item.foundBlock?.name}
                {item.foundSpot ? `, ${item.foundSpot}` : ""}
              </dd>
              <dt className="text-muted">When</dt>
              <dd className="tabular font-semibold">{formatDateTime(item.foundAt)}</dd>
            </dl>
          )}
        </div>

        {/* Hidden details */}
        <div className="sm:col-span-2 lg:col-span-4">
          <HiddenDetails item={item} onSaved={(r) => { apply(r); setFlash("Hidden details saved."); }} onError={setError} />
        </div>

        {/* Custody */}
        <div className="sm:col-span-2 lg:col-span-4">
          {handover && <HandoverPanel h={handover} />}
          <div className={handover ? "mt-6" : ""}>
          <Panel title="Custody record">
            <ol className="space-y-4">
              {custody.map((c, i) => (
                <li key={i} className="relative border-l-2 border-ink/20 pl-5">
                  <span className="absolute -left-[7px] top-1.5 h-3 w-3 rounded-full bg-signal-deep" />
                  <p className="tabular text-sm text-muted">{formatDateTime(c.at)}</p>
                  <p className="font-semibold">{CUSTODY_LABELS[c.action] ?? c.action}</p>
                  <p className="text-sm text-muted">
                    {[c.fromUser && `From ${c.fromUser}`, c.officer && `Officer ${c.officer}`, c.office, c.storageSlot && `Stored at ${c.storageSlot}`, c.note]
                      .filter(Boolean)
                      .join(". ")}
                  </p>
                </li>
              ))}
            </ol>
          </Panel>
          </div>
        </div>
      </div>
      <ButtonLink href="/dashboard" variant="ghost">
        Back to desk
      </ButtonLink>
    </div>
  );
}

function Photo({ src, label }: { src: string; label: string }) {
  return (
    <figure className="m-0">
      <a href={src} target="_blank" rel="noopener">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={label} className="aspect-square w-full rounded-2xl object-cover" />
      </a>
      <figcaption className="mt-1 text-xs text-muted">{label}</figcaption>
    </figure>
  );
}

type Result = { item: StaffItem; custody?: StaffCustodyStep[] };

function ReceiveForm({ item, now, onDone, onError }: { item: StaffItem; now: number; onDone: (r: Result) => void; onError: (m: string) => void }) {
  const [photos, setPhotos] = useState<File[]>([]);
  const [slot, setSlot] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (photos.length === 0) return onError("Take at least one photo of the item at the desk.");
    if (!slot.trim()) return onError("Enter where you are storing it.");
    setBusy(true);
    const fd = new FormData();
    photos.forEach((p) => fd.append("officerPhotos", p));
    fd.append("storageSlot", slot);
    fd.append("conditionNote", note);
    try {
      onDone(await apiUpload<Result>(`/desk/items/${item._id}/receive`, fd, setProgress));
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="brutal h-full rounded-2xl bg-signal p-6 text-[#16213e] sm:p-7" noValidate>
      <h2 className="text-2xl font-bold">Receive from the finder</h2>
      <p className="mt-1">
        Check the item matches the photos, then photograph it here and store it.
        {now > 0 && <span className="tabular"> Hand-in deadline: {timeLeft(item.dropOffDeadline, now)}.</span>}
      </p>
      <div className="mt-5 space-y-5">
        <PhotoPicker id="officerPhotos" label="Desk photo" max={3} files={photos} onChange={setPhotos} />
        <Field label="Stored at">
          <Input id="storageSlot" value={slot} onChange={(e) => setSlot(e.target.value)} placeholder="Shelf B / Bin 12" className="bg-white text-[#16213e]" />
        </Field>
        <Field label="Condition (optional)">
          <Input id="conditionNote" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Good, small scuff on the base" className="bg-white text-[#16213e]" />
        </Field>
        <Button type="submit" disabled={busy} className="w-full sm:w-auto">
          {busy ? (progress < 100 ? `Uploading ${progress}%` : "Logging in") : "Log it in"}
        </Button>
      </div>
    </form>
  );
}

function MoveForm({ item, onDone, onError }: { item: StaffItem; onDone: (r: Result) => void; onError: (m: string) => void }) {
  const [slot, setSlot] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!slot.trim()) return onError("Enter the new storage place.");
    setBusy(true);
    try {
      onDone(await api<Result>(`/desk/items/${item._id}/move`, { method: "POST", body: { storageSlot: slot } }));
      setSlot("");
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="glass h-full rounded-2xl p-6 sm:p-7">
      <h2 className="text-2xl font-bold">In storage</h2>
      <p className="mt-4 text-sm text-muted">Stored at</p>
      <p className="font-display text-3xl font-bold">{item.custody.storageSlot}</p>
      <p className="tabular mt-2 text-sm text-muted">
        Received by {item.custody.receivedBy} on {item.custody.receivedAt ? formatDateTime(item.custody.receivedAt) : ""}
        {item.custody.conditionNote ? `. Condition: ${item.custody.conditionNote}` : ""}
      </p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
        <div className="flex-1">
          <Field label="Move to">
            <Input id="moveSlot" value={slot} onChange={(e) => setSlot(e.target.value)} placeholder="Locker 3" />
          </Field>
        </div>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Saving" : "Move item"}
        </Button>
      </form>
    </div>
  );
}

function HiddenDetails({ item, onSaved, onError }: { item: StaffItem; onSaved: (r: Result) => void; onError: (m: string) => void }) {
  const pd = item.privateDetails;
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState(pd?.hiddenDetails ?? "");
  const [qs, setQs] = useState<QA[]>(pd?.questions?.length ? pd.questions : [{ question: "", answer: "" }]);
  const closed = ["returned", "disposed", "cancelled"].includes(item.status);

  async function save() {
    try {
      onSaved(
        await api<Result>(`/desk/items/${item._id}/private`, {
          method: "PUT",
          body: { hiddenDetails: details, questions: qs.filter((q) => q.question.trim() && q.answer.trim()) },
        })
      );
      setEditing(false);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  const darkInput =
    "w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-white placeholder:text-white/50 focus:border-[#ffc72c] focus:outline-none";

  return (
    <section className="rounded-2xl bg-[#16213e] p-6 text-[#eceff5] sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Hidden details for the owner check</h2>
        {!editing && !closed && (
          <button type="button" onClick={() => setEditing(true)} className="font-semibold text-[#ffc72c] underline">
            Add or edit details
          </button>
        )}
      </div>
      <p className="mt-1 text-sm opacity-80">Never shown to students. Ask the claimant these questions before handing over.</p>

      {!editing ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div>
            <p className="text-sm font-semibold text-[#ffc72c]">Details</p>
            <p className="mt-1">{pd?.hiddenDetails ?? "None recorded."}</p>
          </div>
          <ol className="space-y-3">
            {(pd?.questions ?? []).map((q, i) => (
              <li key={i} className="rounded-2xl bg-white/5 p-4">
                <p className="text-sm opacity-80">Question {i + 1}</p>
                <p className="font-semibold">{q.question}</p>
                <p className="mt-1 text-sm">
                  <span className="opacity-70">Expected answer: </span>
                  {q.answer}
                </p>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Details</span>
            <textarea id="pdDetails" rows={3} value={details} onChange={(e) => setDetails(e.target.value)} className={darkInput} />
          </label>
          {qs.map((q, i) => (
            <div key={i} className="grid gap-3 sm:grid-cols-2">
              <input id={`pq-${i}`} aria-label={`Question ${i + 1}`} value={q.question} placeholder={`Question ${i + 1}`} className={darkInput}
                onChange={(e) => setQs((all) => all.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} />
              <input id={`pa-${i}`} aria-label={`Answer ${i + 1}`} value={q.answer} placeholder="Answer" className={darkInput}
                onChange={(e) => setQs((all) => all.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} />
            </div>
          ))}
          <div className="flex flex-wrap gap-3">
            {qs.length < 5 && (
              <button type="button" className="font-semibold text-[#ffc72c] underline" onClick={() => setQs((all) => [...all, { question: "", answer: "" }])}>
                Add question
              </button>
            )}
          </div>
          <div className="flex gap-3">
            <Button type="button" variant="signal" onClick={save}>
              Save details
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

interface HandoverRecord {
  _id: string;
  visitAt: string;
  officer: string;
  office: string;
  otpConfirmed: boolean;
  purged: boolean;
  purgeAfter: string;
  owner: { name: string; registrationId: string; phone: string; department: string; hostel: string; room: string } | null;
  livePhoto: string | null;
}

function HandoverPanel({ h }: { h: HandoverRecord }) {
  return (
    <section className="rounded-2xl bg-ok-bg p-6 text-ok sm:p-7">
      <h2 className="text-2xl font-bold">Handover record</h2>
      {h.purged ? (
        <p className="mt-2">Personal details and the live photo were deleted after the retention period. The custody record below remains.</p>
      ) : (
        <div className="mt-4 flex flex-col gap-5 sm:flex-row">
          {h.livePhoto && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={h.livePhoto} alt="Person who collected the item" className="h-36 w-36 shrink-0 rounded-2xl object-cover" />
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="opacity-80">Collected by</dt>
            <dd className="font-semibold">{h.owner?.name}</dd>
            <dt className="opacity-80">Registration ID</dt>
            <dd className="tabular font-semibold">{h.owner?.registrationId}</dd>
            <dt className="opacity-80">Department</dt>
            <dd className="font-semibold">{h.owner?.department}</dd>
            <dt className="opacity-80">Hostel / room</dt>
            <dd className="font-semibold">{[h.owner?.hostel, h.owner?.room].filter(Boolean).join(", ") || "Day scholar"}</dd>
            <dt className="opacity-80">Phone</dt>
            <dd className="tabular font-semibold">{h.owner?.phone}</dd>
            <dt className="opacity-80">Visit</dt>
            <dd className="tabular font-semibold">{formatDateTime(h.visitAt)}</dd>
            <dt className="opacity-80">Officer</dt>
            <dd className="font-semibold">
              {h.officer}, {h.office}
            </dd>
            <dt className="opacity-80">Owner&rsquo;s code</dt>
            <dd className="font-semibold">{h.otpConfirmed ? "Confirmed" : "Not confirmed"}</dd>
          </dl>
        </div>
      )}
      {!h.purged && (
        <p className="tabular mt-4 text-sm opacity-80">
          Personal details and the photo are deleted automatically on{" "}
          {new Date(h.purgeAfter).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}.
        </p>
      )}
    </section>
  );
}

export default function DeskItemPage() {
  return (
    <Suspense>
      <DeskItem />
    </Suspense>
  );
}
