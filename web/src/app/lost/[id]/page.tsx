"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { formatDateTime, type LostReportView } from "@/lib/items";
import { useRequireUser } from "@/lib/useRequireUser";
import { ItemCard } from "@/components/ItemCard";
import { Button, ButtonLink, EmptyState, Notice, Spinner } from "@/components/ui";
import { useLiveRefresh } from "@/lib/live";

function LostReportPage() {
  const { ready } = useRequireUser();
  const { id } = useParams<{ id: string }>();
  const isNew = useSearchParams().get("new") === "1";
  const [report, setReport] = useState<LostReportView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);

  const load = useCallback(async () => {
    try {
      setReport((await api<{ report: LostReportView }>(`/lost/${id}`)).report);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useLiveRefresh(["lost", "items"], load);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  async function rematch() {
    setBusy(true);
    try {
      await api(`/lost/${id}/rematch`, { method: "POST" });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function dismiss(matchId: string) {
    await api(`/lost/matches/${matchId}/dismiss`, { method: "POST" });
    load();
  }

  async function close(reason: "recovered" | "closed") {
    await api(`/lost/${id}/close`, { method: "POST", body: { reason } });
    setClosing(false);
    load();
  }

  if (error && !report) return <Notice tone="warn">{error}</Notice>;
  if (!ready || !report) return <Spinner />;

  const open = report.status === "open" || report.status === "matched";
  const n = report.matches.length;

  return (
    <div className="space-y-8">
      <div className="bento">
        <div className={`p-6 sm:col-span-2 sm:p-8 lg:col-span-3 ${n > 0 && open ? "brutal bg-signal text-[#16213e]" : "glass"}`}>
          <p className="font-semibold">{isNew ? "Lost report saved" : "Your lost report"}</p>
          <h1 className="mt-1 text-3xl font-bold">
            {!open
              ? report.status === "recovered"
                ? "Glad you got it back"
                : "This report is closed"
              : n === 0
                ? "No match yet. We're watching for it."
                : n === 1
                  ? "We found 1 possible match"
                  : `We found ${n} possible matches`}
          </h1>
          <p className="mt-2 max-w-2xl">
            {open && n === 0
              ? "Every new found item is compared with your description. We'll email you as soon as something similar is handed in."
              : open
                ? "Open a match to check the photos, then book a visit. The officer will ask about details only you know."
                : ""}
          </p>
        </div>
        <div className="neu-raised p-6">
          <p className="text-sm text-muted">You lost</p>
          <p className="font-display text-xl font-bold">{report.title}</p>
          <p className="mt-1 text-sm text-muted">
            {[report.category?.name, report.color, report.brand].filter(Boolean).join(", ")}
          </p>
          <p className="mt-1 text-sm text-muted">{report.lostBlock?.name ?? "Place not sure"}</p>
          <p className="tabular mt-1 text-sm text-muted">
            {formatDateTime(report.lostFrom)} to {formatDateTime(report.lostTo)}
          </p>
        </div>
      </div>

      {open && n > 0 && (
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {report.matches.map((m) => (
            <li key={m._id} className="flex flex-col gap-3">
              <ItemCard item={m.item} badge={`${m.score}% match`}>
                <ul className="mt-3 space-y-1 border-t border-[#16213e]/10 pt-3">
                  {m.reasons.slice(0, 4).map((r) => (
                    <li key={r} className="flex gap-2">
                      <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1e7f55]" />
                      {r}
                    </li>
                  ))}
                </ul>
              </ItemCard>
              <button type="button" onClick={() => dismiss(m._id)} className="self-start text-sm font-semibold text-muted underline">
                Not mine, hide this
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && n === 0 && (
        <EmptyState
          title="Nothing similar on the board yet"
          body="Items usually reach the board within a day of being found. You can also browse the board yourself."
          action={
            <ButtonLink href="/board" variant="primary">
              Browse found items
            </ButtonLink>
          }
        />
      )}

      {open && (
        <div className="neu-raised flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <p className="text-muted">
            {report.lastMatchedAt ? `Last checked ${formatDateTime(report.lastMatchedAt)}. ` : ""}Checked again every night.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={rematch} disabled={busy}>
              {busy ? "Checking" : "Check again now"}
            </Button>
            {!closing ? (
              <Button variant="ghost" onClick={() => setClosing(true)}>
                Close report
              </Button>
            ) : (
              <>
                <Button variant="primary" onClick={() => close("recovered")}>
                  I found it
                </Button>
                <Button variant="ghost" onClick={() => close("closed")}>
                  Stop searching
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <LostReportPage />
    </Suspense>
  );
}
