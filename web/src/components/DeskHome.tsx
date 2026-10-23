"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, type User } from "@/lib/api";
import { daysSince, formatDateTime, timeLeft, type DeskRow } from "@/lib/items";
import { slotTime } from "@/lib/claims";
import { ClaimTag } from "./ClaimTag";
import { Button, EmptyState, Input, Notice, Panel, Spinner } from "./ui";
import { useLiveRefresh } from "@/lib/live";
import { QrScanner, codeFromScan } from "./Qr";

interface Visit {
  _id: string;
  claimId: string;
  code: string;
  slotStart: string;
  status: string;
  claimStatus: string;
  claimant: { name: string; registrationId: string; department: string } | null;
  item: { _id: string; title: string; refCode: string; photo: string | null } | null;
}

const VISIT_LABEL: Record<string, string> = {
  scheduled: "Expected",
  verified: "Verified",
  completed: "Collected",
  rejected: "Not handed over",
  cancelled: "Cancelled",
  no_show: "No-show",
};

interface Summary {
  office: { name: string; landmark: string; opensAt: string; closesAt: string } | null;
  unclaimedDays: number;
  incoming: DeskRow[];
  inCustody: DeskRow[];
  ageing: DeskRow[];
}

/** The security officer's home: find an item by code, see what's coming in and what's in storage. */
export function DeskHome({ user }: { user: User }) {
  const router = useRouter();
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [ref, setRef] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [now, setNow] = useState(0);
  const [visits, setVisits] = useState<Visit[] | null>(null);

  const load = useCallback(() => {
    setNow(Date.now());
    api<Summary>("/desk/summary").then(setData).catch((e) => setError((e as Error).message));
    api<{ appointments: Visit[] }>("/desk/appointments").then((r) => setVisits(r.appointments)).catch(() => setVisits([]));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useLiveRefresh(["items", "claims"], load);

  const [scanning, setScanning] = useState(false);

  const lookupValue = useCallback(
    async (raw: string) => {
      setLookupError("");
      const value = raw.trim().toUpperCase();
      if (!value) return;
      try {
        if (/^[0-9A-F]{6}$/.test(value)) {
          const { id } = await api<{ id: string }>(`/desk/claims/lookup?code=${encodeURIComponent(value)}`);
          router.push(`/desk/claims/${id}`);
        } else {
          const { id } = await api<{ id: string }>(`/desk/lookup?ref=${encodeURIComponent(value)}`);
          router.push(`/desk/items/${id}`);
        }
      } catch (err) {
        setRef(value);
        setLookupError((err as Error).message);
      }
    },
    [router]
  );

  // Opened from a scanned QR code (phone camera): /dashboard?code=LF-2610-0042
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code");
    if (code) lookupValue(code);
  }, [lookupValue]);

  async function lookup(e: React.FormEvent) {
    e.preventDefault();
    setLookupError("");
    const value = ref.trim();
    if (!value) {
      setLookupError("Type or scan a reference or booking code first.");
      return;
    }
    try {
      if (/^[0-9A-Fa-f]{6}$/.test(value)) {
        const { id } = await api<{ id: string }>(`/desk/claims/lookup?code=${encodeURIComponent(value)}`);
        router.push(`/desk/claims/${id}`);
      } else {
        const { id } = await api<{ id: string }>(`/desk/lookup?ref=${encodeURIComponent(value)}`);
        router.push(`/desk/items/${id}`);
      }
    } catch (err) {
      setLookupError((err as Error).message);
    }
  }

  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!data) return <Spinner />;

  const counts = [
    { label: "On the way to you", value: data.incoming.length },
    { label: "In storage", value: data.inCustody.length },
  ];

  return (
    <>
      <div className="mb-8">
        <h1 className="text-3xl font-bold">{data.office?.name ?? "Security desk"}</h1>
        <p className="mt-1 text-muted">
          Signed in as {user.name}
          {data.office ? `. Open ${data.office.opensAt} to ${data.office.closesAt}` : ""}
        </p>
      </div>

      <div className="bento">
        {/* Receive: the main action */}
        <form onSubmit={lookup} className="brutal bg-signal p-6 text-[#16213e] sm:col-span-2 sm:p-7">
          <h2 className="text-2xl font-bold">Someone at the desk?</h2>
          <p className="mt-1">Scan the QR code on their phone, or type the code: an item reference to receive it, or a 6-character booking code to verify an owner.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <label htmlFor="ref" className="sr-only">
              Reference code
            </label>
            <Input
              id="ref"
              value={ref}
              onChange={(e) => setRef(e.target.value.toUpperCase())}
              placeholder="LF-2610-0042"
              autoComplete="off"
              className="tabular bg-white text-lg tracking-wider text-[#16213e]"
            />
            <Button type="submit" className="shrink-0">
              Find
            </Button>
            <Button type="button" variant="ghost" className="shrink-0" onClick={() => setScanning(true)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8" />
              </svg>
              Scan QR
            </Button>
          </div>
          <QrScanner
            open={scanning}
            onClose={() => setScanning(false)}
            onResult={(text) => {
              setScanning(false);
              lookupValue(codeFromScan(text));
            }}
          />
          {lookupError && <p className="mt-2 font-semibold text-[#8a2b0c]">{lookupError}</p>}
        </form>

        {counts.map((c) => (
          <div key={c.label} className="clay flex flex-col justify-between bg-card p-6">
            <p className="text-sm text-muted">{c.label}</p>
            <p className="tabular font-display text-4xl font-bold">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-6">
        <Panel title="Today's visits">
          {visits === null ? (
            <Spinner />
          ) : visits.length === 0 ? (
            <EmptyState title="No visits booked today" body="Owners who book a time to collect an item appear here in time order." />
          ) : (
            <ul className="divide-y divide-line">
              {visits.map((v) => (
                <li key={v._id}>
                  <Link href={`/desk/claims/${v.claimId}`} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-4 py-3 hover:opacity-80">
                    <span className="tabular font-display text-lg font-bold">{slotTime(v.slotStart)}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        {v.claimant?.name} <span className="font-normal text-muted">for</span> {v.item?.title}
                      </span>
                      <span className="tabular block text-sm text-muted">
                        Booking {v.code}, {v.claimant?.registrationId}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                        v.claimStatus === "scheduled" ? "clay bg-[#16213e] text-[#ffc72c]" : v.claimStatus === "completed" ? "bg-ok-bg text-ok" : "neu-inset text-muted"
                      }`}
                    >
                      {VISIT_LABEL[v.claimStatus] ?? v.claimStatus}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Panel title="On the way to your desk">
          {data.incoming.length === 0 ? (
            <EmptyState title="No items on the way" body="When someone reports an item near your office, it appears here until they hand it in." />
          ) : (
            <ul className="space-y-4">
              {data.incoming.map((it) => {
                const overdue = new Date(it.dropOffDeadline).getTime() < now;
                return (
                  <li key={it._id}>
                    <Link href={`/desk/items/${it._id}`} className="block transition-transform hover:-translate-y-0.5">
                      <ClaimTag refCode={it.refCode} title={it.title} status={overdue ? "Overdue" : "On the way"} tone={overdue ? "closed" : "pending"}>
                        <p>
                          Found by {it.reporterName} at {it.foundBlock?.name}
                        </p>
                        <p className="tabular">{now ? timeLeft(it.dropOffDeadline, now) : ""}</p>
                      </ClaimTag>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="In storage">
          {data.inCustody.length === 0 ? (
            <EmptyState title="Storage is empty" body="Items you receive are listed here with their shelf or bin." />
          ) : (
            <ul className="divide-y divide-line">
              {data.inCustody.map((it) => (
                <li key={it._id}>
                  <Link href={`/desk/items/${it._id}`} className="flex items-center gap-4 py-3 hover:opacity-80">
                    {it.photos[0] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.photos[0]} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{it.title}</p>
                      <p className="tabular text-sm text-muted">
                        {it.refCode}, received {it.receivedAt ? formatDateTime(it.receivedAt) : ""}
                      </p>
                    </div>
                    <span className="neu-inset shrink-0 rounded-xl px-3 py-1.5 text-sm font-semibold">{it.storageSlot}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="lg:col-span-2">
          <Panel
            title={`Close to the ${data.unclaimedDays}-day unclaimed limit`}
            action={
              <Link href="/desk/disposal" className="text-sm font-semibold underline">
                Open disposal queue
              </Link>
            }
          >
            {data.ageing.length === 0 ? (
              <EmptyState title="Nothing close to the limit" body="Items that have been in storage for a long time are flagged here for disposal review." />
            ) : (
              <ul className="divide-y divide-line">
                {data.ageing.map((it) => (
                  <li key={it._id} className="flex justify-between gap-3 py-3">
                    <Link href={`/desk/items/${it._id}`} className="font-semibold underline">
                      {it.title} ({it.refCode})
                    </Link>
                    <span className="tabular text-sm text-muted">{daysSince(it.receivedAt, now)} days in storage</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
