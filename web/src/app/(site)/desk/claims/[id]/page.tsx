"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, apiUpload, type Role } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { slotDay, slotTime } from "@/lib/claims";
import { formatDateTime, type QA } from "@/lib/items";
import { PhotoPicker } from "@/components/PhotoPicker";
import { Button, ButtonLink, Field, Input, Notice, Spinner } from "@/components/ui";
import { useLiveRefresh } from "@/lib/live";

const STAFF: Role[] = ["security", "admin"];

interface Person {
  name: string;
  email: string;
  registrationId: string;
  phone: string;
  department: string;
  hostel: string;
  room: string;
}

interface DeskClaim {
  _id: string;
  code: string;
  status: "scheduled" | "verified" | "rejected" | "completed" | "cancelled" | "no_show";
  statement: string;
  claimant: Person;
  claimantHistory: { rejected: number; completed: number; noShow: number };
  item: {
    _id: string;
    refCode: string;
    title: string;
    category: string;
    color: string;
    brand: string;
    foundBlock: string;
    foundAt: string;
    status: string;
    storageSlot: string;
    photos: string[];
  };
  privateDetails: { hiddenDetails: string; questions: QA[] } | null;
  appointment: { slotStart: string; slotEnd: string; status: string } | null;
  competing: { _id: string; status: string; name: string; registrationId: string }[];
  verification: { officer: string | null; at: string | null; results: { question: string; passed: boolean }[]; passed: boolean | null; note: string };
  handover: { _id: string; visitAt: string; otpConfirmed: boolean } | null;
}

const STEPS = ["Check ID and answers", "Hand over", "Done"];

function DeskClaimPage() {
  const { user, ready } = useRequireUser(STAFF);
  const { id } = useParams<{ id: string }>();
  const [claim, setClaim] = useState<DeskClaim | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setClaim((await api<{ claim: DeskClaim }>(`/desk/claims/${id}`)).claim);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useLiveRefresh(["claims"], load);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  if (error && !claim) return <Notice tone="warn">{error}</Notice>;
  if (!ready || !claim) return <Spinner />;

  const officer = user?.role === "security";
  const step = claim.status === "scheduled" ? 1 : claim.status === "verified" ? 2 : 3;
  const closed = ["rejected", "cancelled", "no_show", "completed"].includes(claim.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tabular font-semibold text-muted">Booking {claim.code}</p>
          <h1 className="text-3xl font-bold">
            {claim.claimant.name} for {claim.item.title}
          </h1>
          {claim.appointment && (
            <p className="tabular mt-1 text-muted">
              {slotDay(claim.appointment.slotStart)}, {slotTime(claim.appointment.slotStart)}
            </p>
          )}
        </div>
        <ButtonLink href="/dashboard" variant="ghost">
          Back to desk
        </ButtonLink>
      </div>

      {!closed && (
        <ol className="grid grid-cols-3 gap-2" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li
              key={s}
              aria-current={i === step - 1 ? "step" : undefined}
              className={`rounded-2xl px-3 py-2 text-center text-sm font-semibold ${
                i < step - 1 ? "bg-ok-bg text-ok" : i === step - 1 ? "bg-brand text-brand-ink ring-1 ring-brand" : "neu-inset text-muted"
              }`}
            >
              <span className="tabular">{i + 1}.</span> {s}
            </li>
          ))}
        </ol>
      )}

      {claim.competing.some((c) => c.status === "scheduled") && claim.status === "scheduled" && (
        <Notice tone="warn">
          {claim.competing.filter((c) => c.status === "scheduled").length} other person(s) also booked a visit for this item. Only the person
          who answers correctly gets it.
        </Notice>
      )}
      {claim.claimantHistory.rejected > 0 && claim.status === "scheduled" && (
        <Notice tone="warn">
          Caution: {claim.claimant.name} failed verification on {claim.claimantHistory.rejected} earlier claim
          {claim.claimantHistory.rejected > 1 ? "s" : ""}.
        </Notice>
      )}
      {!officer && !closed && <Notice>Admins can view visits. Only a security officer at this desk can verify and hand over.</Notice>}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr] [&>*]:min-w-0">
        {/* Left: person and item */}
        <div className="space-y-6">
          <section className="neu-raised rounded-2xl p-6">
            <h2 className="text-xl font-bold">Person collecting</h2>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted">Name</dt>
              <dd className="font-semibold">{claim.claimant.name}</dd>
              <dt className="text-muted">Registration ID</dt>
              <dd className="tabular font-semibold">{claim.claimant.registrationId}</dd>
              <dt className="text-muted">Department</dt>
              <dd className="font-semibold">{claim.claimant.department}</dd>
              <dt className="text-muted">Hostel / room</dt>
              <dd className="font-semibold">{[claim.claimant.hostel, claim.claimant.room].filter(Boolean).join(", ") || "Day scholar"}</dd>
              <dt className="text-muted">Phone</dt>
              <dd className="tabular font-semibold">{claim.claimant.phone}</dd>
            </dl>
            {claim.statement && (
              <p className="mt-4 rounded-2xl bg-info-bg p-3 text-sm">
                <span className="font-semibold">They wrote: </span>
                {claim.statement}
              </p>
            )}
          </section>
          <section className="glass rounded-2xl p-6">
            <h2 className="text-xl font-bold">Item</h2>
            <div className="mt-3 flex gap-4">
              {claim.item.photos[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={claim.item.photos[0]} alt="" className="h-24 w-24 shrink-0 rounded-2xl object-cover" />
              )}
              <div className="text-sm">
                <p className="font-semibold">
                  {claim.item.title} <span className="tabular text-muted">({claim.item.refCode})</span>
                </p>
                <p className="text-muted">{[claim.item.category, claim.item.color, claim.item.brand].filter(Boolean).join(", ")}</p>
                <p className="text-muted">
                  Found at {claim.item.foundBlock}, {formatDateTime(claim.item.foundAt)}
                </p>
                {claim.item.storageSlot && (
                  <p className="mt-2">
                    <span className="neu-inset rounded-xl px-2.5 py-1 font-semibold">Stored at {claim.item.storageSlot}</span>
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Right: the step */}
        <div>
          {claim.status === "scheduled" && <VerifyStep claim={claim} canAct={officer} onDone={setClaim} onError={setError} />}
          {claim.status === "verified" && <HandoverStep claim={claim} canAct={officer} onDone={setClaim} onError={setError} />}
          {closed && <Outcome claim={claim} />}
          {error && (
            <div className="mt-4">
              <Notice tone="warn">{error}</Notice>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function VerifyStep({ claim, canAct, onDone, onError }: { claim: DeskClaim; canAct: boolean; onDone: (c: DeskClaim) => void; onError: (m: string) => void }) {
  const questions = claim.privateDetails?.questions ?? [];
  const [idChecked, setIdChecked] = useState(false);
  const [marks, setMarks] = useState<Record<number, boolean>>({});
  const [reveal, setReveal] = useState<Record<number, boolean>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [noShowConfirm, setNoShowConfirm] = useState(false);

  const allMarked = questions.length > 0 && questions.every((_, i) => i in marks);

  async function submit() {
    setBusy(true);
    onError("");
    try {
      const r = await api<{ claim: DeskClaim }>(`/desk/claims/${claim._id}/verify`, {
        method: "POST",
        body: { idChecked, note, results: questions.map((q, i) => ({ question: q.question, passed: !!marks[i] })) },
      });
      onDone(r.claim);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function noShow() {
    try {
      onDone((await api<{ claim: DeskClaim }>(`/desk/claims/${claim._id}/no-show`, { method: "POST" })).claim);
    } catch (e) {
      onError((e as Error).message);
    }
  }

  if (questions.length === 0)
    return (
      <Notice tone="warn">
        This item has no verification questions. Open the item and add hidden details before verifying anyone.
      </Notice>
    );

  return (
    <section className="rounded-2xl bg-[#16213e] p-6 text-[#eceff5] sm:p-7">
      <h2 className="text-2xl font-bold">Verify ownership</h2>
      <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl bg-white/5 p-4">
        <input type="checkbox" id="idChecked" checked={idChecked} onChange={(e) => setIdChecked(e.target.checked)} disabled={!canAct} className="mt-1 h-5 w-5 accent-[#ffc72c]" />
        <span>
          <span className="font-semibold">College ID card checked.</span> The photo, name and registration number match the person in front of you.
        </span>
      </label>

      <p className="mt-6 text-sm opacity-80">
        Ask each question out loud. Don&rsquo;t read out or hint at the answer. Reveal the expected answer only to compare.
      </p>
      <ol className="mt-3 space-y-3">
        {questions.map((q, i) => (
          <li key={q.question} className="rounded-2xl bg-white/5 p-4">
            <p className="text-sm opacity-70">Question {i + 1}</p>
            <p className="text-lg font-semibold">{q.question}</p>
            <button type="button" onClick={() => setReveal((r) => ({ ...r, [i]: !r[i] }))} className="mt-1 text-sm font-semibold text-[#ffc72c] underline">
              {reveal[i] ? "Hide expected answer" : "Show expected answer"}
            </button>
            {reveal[i] && <p className="mt-1 rounded-xl bg-white/10 px-3 py-2">{q.answer}</p>}
            <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label={`Was answer ${i + 1} right?`}>
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  disabled={!canAct}
                  aria-pressed={marks[i] === v}
                  onClick={() => setMarks((m) => ({ ...m, [i]: v }))}
                  className={`rounded-xl py-2.5 font-semibold ${
                    marks[i] === v ? (v ? "bg-[#52c795] text-[#0e2a1f]" : "bg-[#f28c63] text-[#3a1408]") : "bg-white/10 hover:bg-white/15"
                  }`}
                >
                  {v ? "Matches" : "Doesn't match"}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      {claim.privateDetails?.hiddenDetails && (
        <details className="mt-4 rounded-2xl bg-white/5 p-4">
          <summary className="cursor-pointer font-semibold">All hidden details the finder recorded</summary>
          <p className="mt-2 opacity-90">{claim.privateDetails.hiddenDetails}</p>
        </details>
      )}
      <label className="mt-4 block">
        <span className="mb-1.5 block text-sm font-semibold">Note (optional)</span>
        <input id="verifyNote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} disabled={!canAct}
          className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-white placeholder:text-white/50 focus:border-[#ffc72c] focus:outline-none"
          placeholder="Knew the exact cash amount" />
      </label>
      {canAct && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Button variant="signal" disabled={busy || !idChecked || !allMarked} onClick={submit}>
            {busy ? "Saving" : "Record result"}
          </Button>
          {noShowConfirm ? (
            <span className="flex gap-2">
              <button type="button" onClick={noShow} className="font-semibold text-[#f28c63] underline">
                Yes, mark as no-show
              </button>
              <button type="button" onClick={() => setNoShowConfirm(false)} className="font-semibold underline opacity-80">
                Back
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setNoShowConfirm(true)} className="font-semibold underline opacity-80">
              They didn&rsquo;t come
            </button>
          )}
        </div>
      )}
      {canAct && (!idChecked || !allMarked) && <p className="mt-2 text-sm opacity-70">Tick the ID check and mark every answer to continue.</p>}
    </section>
  );
}

function HandoverStep({ claim, canAct, onDone, onError }: { claim: DeskClaim; canAct: boolean; onDone: (c: DeskClaim) => void; onError: (m: string) => void }) {
  const [photo, setPhoto] = useState<File[]>([]);
  const [form, setForm] = useState({
    name: claim.claimant.name,
    registrationId: claim.claimant.registrationId,
    phone: claim.claimant.phone,
    department: claim.claimant.department,
    hostel: claim.claimant.hostel,
    room: claim.claimant.room,
  });
  const [sent, setSent] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function sendCode() {
    onError("");
    try {
      const r = await api<{ message: string; devOtp?: string }>(`/desk/claims/${claim._id}/handover-code`, { method: "POST" });
      setSent(r.message);
      setDevCode(r.devOtp ?? null);
    } catch (e) {
      onError((e as Error).message);
    }
  }

  async function complete() {
    if (!photo[0]) return onError("Take a photo of the person collecting the item.");
    if (!/^\d{6}$/.test(code)) return onError("Enter the 6-digit code the owner reads to you.");
    setBusy(true);
    onError("");
    const fd = new FormData();
    fd.append("livePhoto", photo[0]);
    fd.append("code", code);
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    try {
      onDone((await apiUpload<{ claim: DeskClaim }>(`/desk/claims/${claim._id}/handover`, fd, setProgress)).claim);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="brutal rounded-2xl bg-signal p-6 text-[#16213e] sm:p-7">
      <p className="font-semibold">Verified by {claim.verification.officer}</p>
      <h2 className="text-2xl font-bold">Hand over and record the visit</h2>
      {claim.item.storageSlot && <p className="mt-1">Fetch the item from {claim.item.storageSlot}.</p>}

      <div className="mt-5 space-y-5">
        <PhotoPicker
          id="livePhoto"
          label="Live photo of the person collecting"
          files={photo}
          onChange={setPhoto}
          mode="camera"
          facing="user"
          hint="Must be taken now with the camera. Kept with the handover record and deleted after the retention period."
        />

        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-semibold">Entry log (correct anything that differs from their ID card)</legend>
          <Field label="Name">
            <Input id="hName" value={form.name} onChange={set("name")} className="bg-white text-[#16213e]" />
          </Field>
          <Field label="Registration ID">
            <Input id="hReg" value={form.registrationId} onChange={set("registrationId")} className="bg-white text-[#16213e]" />
          </Field>
          <Field label="Phone">
            <Input id="hPhone" value={form.phone} onChange={set("phone")} className="bg-white text-[#16213e]" />
          </Field>
          <Field label="Department">
            <Input id="hDept" value={form.department} onChange={set("department")} className="bg-white text-[#16213e]" />
          </Field>
          <Field label="Hostel">
            <Input id="hHostel" value={form.hostel} onChange={set("hostel")} className="bg-white text-[#16213e]" />
          </Field>
          <Field label="Room">
            <Input id="hRoom" value={form.room} onChange={set("room")} className="bg-white text-[#16213e]" />
          </Field>
        </fieldset>

        <div className="rounded-2xl bg-white/60 p-4">
          <p className="font-semibold">Owner&rsquo;s confirmation code</p>
          {!sent ? (
            <>
              <p className="text-sm">Sends a 6-digit code to their email and their visit page. They read it to you.</p>
              <Button type="button" className="mt-3" onClick={sendCode} disabled={!canAct}>
                Send code to owner
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm">{sent}</p>
              {devCode && (
                <p className="mt-1 text-sm">
                  Development mode: the code is <strong className="tabular">{devCode}</strong>.
                </p>
              )}
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Field label="Code from the owner">
                    <Input id="hCode" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="tabular bg-white text-center text-xl tracking-[0.4em] text-[#16213e]" />
                  </Field>
                </div>
                <button type="button" onClick={sendCode} className="pb-3 text-sm font-semibold underline">
                  Send a new code
                </button>
              </div>
            </>
          )}
        </div>

        {canAct && (
          <Button variant="primary" onClick={complete} disabled={busy || !sent || code.length !== 6 || !photo[0]} className="w-full">
            {busy ? (progress < 100 ? `Uploading ${progress}%` : "Recording handover") : "Complete handover"}
          </Button>
        )}
      </div>
    </section>
  );
}

function Outcome({ claim }: { claim: DeskClaim }) {
  if (claim.status === "completed")
    return (
      <section className="rounded-2xl bg-ok-bg p-6 text-ok sm:p-7">
        <h2 className="text-2xl font-bold">Handed over</h2>
        <p className="mt-1">
          {claim.item.title} was given to {claim.claimant.name}
          {claim.handover ? ` on ${formatDateTime(claim.handover.visitAt)}` : ""}, with ID checked, answers verified by {claim.verification.officer} and OTP confirmed.
        </p>
        <ButtonLink href={`/desk/items/${claim.item._id}`} variant="primary" className="mt-4">
          View custody and handover record
        </ButtonLink>
      </section>
    );
  const text: Record<string, string> = {
    rejected: claim.verification.note || "Their answers did not match the hidden details. The item stays in storage.",
    cancelled: "The owner cancelled this visit.",
    no_show: "They did not come at the booked time.",
  };
  return (
    <section className="glass rounded-2xl p-6 sm:p-7">
      <h2 className="text-2xl font-bold">
        {claim.status === "rejected" ? "Not handed over" : claim.status === "no_show" ? "No-show" : "Cancelled"}
      </h2>
      <p className="mt-1 text-muted">{text[claim.status]}</p>
      {claim.verification.results.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm">
          {claim.verification.results.map((r) => (
            <li key={r.question}>
              {r.passed ? "Matched" : "Did not match"}: {r.question}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Page() {
  return (
    <Suspense>
      <DeskClaimPage />
    </Suspense>
  );
}
