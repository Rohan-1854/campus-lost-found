"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { PublicItem } from "@/lib/items";
import { dayChip, slotDay, slotTime, type ClaimView, type Slot } from "@/lib/claims";
import { useRequireUser } from "@/lib/useRequireUser";
import { ClaimTag } from "@/components/ClaimTag";
import { Button, ButtonLink, Field, Notice, Spinner, Textarea } from "@/components/ui";

interface SlotData {
  office: { name: string; landmark: string; opensAt: string; closesAt: string; slotMinutes: number };
  days: { day: string; slots: Slot[] }[];
}

function ClaimBooking() {
  const { ready } = useRequireUser();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<PublicItem | null>(null);
  const [data, setData] = useState<SlotData | null>(null);
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState("");
  const [statement, setStatement] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready) return;
    Promise.all([api<{ item: PublicItem }>(`/board/${id}`), api<SlotData>(`/claims/slots?item=${id}`)])
      .then(([i, s]) => {
        setItem(i.item);
        setData(s);
        setDay(s.days[0]?.day ?? "");
      })
      .catch((e) => setError((e as Error).message));
  }, [ready, id]);

  async function book() {
    if (!slot) return setError("Pick a time for your visit.");
    setError("");
    setBusy(true);
    try {
      const { claim } = await api<{ claim: ClaimView }>("/claims", { method: "POST", body: { item: id, slotStart: slot, statement } });
      router.push(`/claims/${claim._id}?new=1`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      // refresh availability in case the slot filled up
      api<SlotData>(`/claims/slots?item=${id}`).then(setData).catch(() => {});
    }
  }

  if (error && !item)
    return (
      <div className="space-y-4">
        <Notice tone="warn">{error}</Notice>
        <ButtonLink href="/board" variant="ghost">
          Back to found items
        </ButtonLink>
      </div>
    );
  if (!ready || !item || !data) return <Spinner />;

  const slots = data.days.find((d) => d.day === day)?.slots ?? [];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-4xl font-extrabold sm:text-5xl">Book a visit to collect it</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Pick a time at {data.office.name}. Bring your college ID card. The officer will ask you a few questions about
          the item before handing it over.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <div className="min-w-0 space-y-6">
          <ClaimTag
            refCode={item.refCode}
            title={item.title}
            status="At security"
            photo={
              item.photos[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.photos[0]} alt="" className="aspect-[4/3] w-full rounded-xl object-cover" />
              ) : undefined
            }
          >
            <p>Found at {item.foundBlock?.name}</p>
          </ClaimTag>
          <div className="neu-raised rounded-[28px] p-5">
            <p className="font-semibold">{data.office.name}</p>
            <p className="text-sm text-muted">{data.office.landmark}</p>
            <p className="tabular text-sm text-muted">
              Open {data.office.opensAt} to {data.office.closesAt}, {data.office.slotMinutes}-minute visits
            </p>
          </div>
        </div>

        <div className="glass min-w-0 space-y-6 rounded-[28px] p-5 sm:p-7">
          <fieldset className="min-w-0">
            <legend className="mb-3 text-xl font-bold">Choose a day</legend>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {data.days.map((d) => {
                const c = dayChip(d.day);
                const free = d.slots.some((s) => s.left > 0);
                return (
                  <button
                    key={d.day}
                    type="button"
                    disabled={!free}
                    aria-pressed={day === d.day}
                    onClick={() => {
                      setDay(d.day);
                      setSlot("");
                    }}
                    className={`min-w-20 shrink-0 rounded-2xl px-3 py-3 text-center disabled:opacity-40 ${
                      day === d.day ? "clay bg-[#16213e] text-[#ffc72c]" : "neu-raised"
                    }`}
                  >
                    <span className="block text-sm">{c.weekday}</span>
                    <span className="block font-display text-lg font-bold">{c.date}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-3 text-xl font-bold">Choose a time</legend>
            {slots.length === 0 ? (
              <p className="text-muted">No times left on this day. Pick another day.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {slots.map((s) => (
                  <button
                    key={s.start}
                    type="button"
                    disabled={s.left === 0}
                    aria-pressed={slot === s.start}
                    onClick={() => setSlot(s.start)}
                    title={s.left === 0 ? "Full" : `${s.left} place${s.left > 1 ? "s" : ""} left`}
                    className={`tabular rounded-xl py-2.5 text-sm font-semibold disabled:line-through disabled:opacity-40 ${
                      slot === s.start ? "clay bg-[#16213e] text-[#ffc72c]" : "neu-inset"
                    }`}
                  >
                    {slotTime(s.start)}
                  </button>
                ))}
              </div>
            )}
          </fieldset>

          <Field label="Anything security should know? (optional)" hint="Where and when you lost it helps. You'll be asked about the hidden details in person.">
            <Textarea id="statement" value={statement} onChange={(e) => setStatement(e.target.value)} maxLength={600} placeholder="Lost it in the seminar hall on Saturday afternoon" />
          </Field>

          {error && <Notice tone="warn">{error}</Notice>}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
            <p className="font-semibold" aria-live="polite">
              {slot ? `${slotDay(slot)}, ${slotTime(slot)}` : "No time chosen yet"}
            </p>
            <Button variant="signal" onClick={book} disabled={busy || !slot}>
              {busy ? "Booking" : "Book visit"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <ClaimBooking />
    </Suspense>
  );
}
