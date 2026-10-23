"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { api, type Block } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import {
  CUSTODY_LABELS,
  STATUS,
  directionsUrl,
  formatDateTime,
  timeLeft,
  type CustodyStep,
  type ReporterItem,
} from "@/lib/items";
import { ClaimTag } from "@/components/ClaimTag";
import { CampusMap } from "@/components/CampusMap";
import { Button, ButtonLink, Notice, Panel, Spinner } from "@/components/ui";
import { useLiveRefresh } from "@/lib/live";
import { QrCode, deskLink } from "@/components/Qr";

function ItemDetail() {
  const { ready } = useRequireUser();
  const { id } = useParams<{ id: string }>();
  const isNew = useSearchParams().get("new") === "1";

  const [item, setItem] = useState<ReporterItem | null>(null);
  const [custody, setCustody] = useState<CustodyStep[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ item: ReporterItem; custody: CustodyStep[] }>(`/items/${id}`);
      setItem(r.item);
      setCustody(r.custody);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [id]);
  useLiveRefresh(["items", "claims"], load);

  useEffect(() => {
    if (!ready) return;
    load();
    api<{ blocks: Block[] }>("/campus/blocks").then((r) => setBlocks(r.blocks));
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, [ready, load]);

  async function withdraw() {
    try {
      await api(`/items/${id}/cancel`, { method: "POST" });
      setConfirming(false);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (error && !item) return <Notice tone="warn">{error}</Notice>;
  if (!ready || !item) return <Spinner />;

  const status = STATUS[item.status] ?? { label: item.status, tone: "pending" as const };
  const awaiting = item.status === "awaiting_dropoff";
  const overdue = awaiting && new Date(item.dropOffDeadline).getTime() < now;

  return (
    <div className="space-y-8">
      {isNew && awaiting && (
        <div className="brutal rounded-2xl bg-signal p-6 text-[#16213e] sm:p-8">
          <p className="font-semibold">Report saved as {item.refCode}</p>
          <h1 className="mt-1 text-3xl font-bold">Now take it to {item.office?.name}</h1>
          <p className="mt-2 max-w-2xl">
            Show this screen at the desk. The officer scans the QR code below, logs the item in, and it goes up on the
            board for the owner to find.
          </p>
        </div>
      )}
      {awaiting && (
        <div className="glass flex flex-wrap items-center gap-6 rounded-2xl p-5 sm:p-6">
          <QrCode value={deskLink(item.refCode)} label={item.refCode} />
          <div className="max-w-md">
            <h2 className="text-lg">Hand-in code</h2>
            <p className="mt-1 text-muted">
              The security officer scans this to open your report. No typing, no mistakes. This page updates by itself the
              moment they log it in.
            </p>
          </div>
        </div>
      )}
      {!isNew && <h1 className="text-3xl font-bold">{item.title}</h1>}

      <div className="bento">
        {/* the tag */}
        <div className="sm:col-span-2 lg:col-span-2">
          <ClaimTag
            refCode={item.refCode}
            title={item.title}
            status={status.label}
            tone={status.tone}
            photo={
              item.photos[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.photos[0]} alt={item.title} className="aspect-[4/3] w-full rounded-xl object-cover" />
              ) : undefined
            }
          >
            <p>
              Found at {item.foundBlock?.name}
              {item.foundSpot ? `, ${item.foundSpot}` : ""}
            </p>
            <p className="tabular">{formatDateTime(item.foundAt)}</p>
            {(item.color || item.brand) && <p>{[item.color, item.brand].filter(Boolean).join(", ")}</p>}
          </ClaimTag>
        </div>

        {/* where to go */}
        {item.office && (
          <div className="glass p-6 sm:col-span-2 sm:p-7 lg:col-span-2">
            <h2 className="text-2xl font-bold">{awaiting ? "Where to hand it in" : "Kept at"}</h2>
            <p className="mt-1 font-semibold">{item.office.name}</p>
            <p className="text-muted">{item.office.landmark}</p>
            <p className="tabular mt-1 text-sm text-muted">
              Open {item.office.opensAt} to {item.office.closesAt}
              {item.office.phone ? `, phone ${item.office.phone}` : ""}
            </p>
            {awaiting && (
              <p className={`tabular mt-4 inline-block rounded-full px-3 py-1 text-sm font-bold ${overdue ? "bg-warn-bg text-warn" : "bg-info-bg"}`}>
                Hand in by {formatDateTime(item.dropOffDeadline)}, {timeLeft(item.dropOffDeadline, now)}
              </p>
            )}
            <div className="mt-5">
              <CampusMap
                blocks={blocks}
                from={item.foundBlock ? { location: item.foundBlock.location, name: item.foundBlock.name } : null}
                to={{ location: item.office.location, name: item.office.name }}
                toLabel="Security office"
              />
            </div>
            <ButtonLink href={directionsUrl(item.office.location)} target="_blank" rel="noopener" variant="primary" className="mt-5 w-full sm:w-auto">
              Open walking directions
            </ButtonLink>
          </div>
        )}

        {/* custody timeline */}
        <div className="sm:col-span-2 lg:col-span-4">
          <Panel title="Custody record">
            <ol className="space-y-4">
              {custody.map((c, i) => (
                <li key={i} className="relative border-l-2 border-ink/20 pl-5">
                  <span className="absolute -left-[7px] top-1.5 h-3 w-3 rounded-full bg-signal-deep" />
                  <p className="tabular text-sm text-muted">{formatDateTime(c.at)}</p>
                  <p className="font-semibold">{CUSTODY_LABELS[c.action] ?? c.action}</p>
                  <p className="text-sm text-muted">{[c.note, c.office, c.officer].filter(Boolean).join(". ")}</p>
                </li>
              ))}
              {awaiting && (
                <li className="relative border-l-2 border-dashed border-ink/20 pl-5 text-muted">
                  <span className="absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 border-line bg-paper" />
                  <p className="font-semibold">Waiting for you to hand it in</p>
                </li>
              )}
            </ol>
          </Panel>
        </div>
      </div>

      {error && <Notice tone="warn">{error}</Notice>}

      {awaiting && (
        <div className="neu-raised rounded-2xl p-5 sm:p-6">
          {!confirming ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted">Gave it back to the owner yourself, or reported by mistake?</p>
              <Button variant="ghost" onClick={() => setConfirming(true)}>
                Withdraw report
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-semibold">Withdraw this report? It will be removed from the system.</p>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setConfirming(false)}>
                  Keep report
                </Button>
                <Button variant="danger" onClick={withdraw}>
                  Withdraw
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ItemPage() {
  return (
    <Suspense>
      <ItemDetail />
    </Suspense>
  );
}
