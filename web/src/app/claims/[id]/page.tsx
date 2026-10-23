"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { CLAIM_STATUS, slotDay, slotTime, type ClaimView } from "@/lib/claims";
import { useRequireUser } from "@/lib/useRequireUser";
import { useSession } from "@/lib/session";
import { Button, ButtonLink, Notice, Spinner } from "@/components/ui";
import { useLiveRefresh } from "@/lib/live";
import { QrCode, deskLink } from "@/components/Qr";

function Visit() {
  const { ready } = useRequireUser();
  const { user } = useSession();
  const { id } = useParams<{ id: string }>();
  const isNew = useSearchParams().get("new") === "1";
  const [claim, setClaim] = useState<ClaimView | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    try {
      setClaim((await api<{ claim: ClaimView }>(`/claims/${id}`)).claim);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useLiveRefresh(["claims", "items"], load);

  useEffect(() => {
    if (!ready) return;
    load();
    // Live updates arrive instantly; this slow check is a fallback if the connection drops.
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [ready, load]);

  async function cancel() {
    try {
      setClaim((await api<{ claim: ClaimView }>(`/claims/${id}/cancel`, { method: "POST" })).claim);
      setConfirming(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error && !claim) return <Notice tone="warn">{error}</Notice>;
  if (!ready || !claim) return <Spinner />;

  const st = CLAIM_STATUS[claim.status];
  const appt = claim.appointment;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {claim.status === "verified" && (
        <section className="brutal rounded-2xl bg-signal p-6 text-center text-[#16213e] sm:p-8" aria-live="polite">
          <h1 className="text-3xl font-bold">You&rsquo;ve been verified</h1>
          {claim.handoverCode ? (
            <>
              <p className="mt-2">Read this code to the officer to collect your item.</p>
              <p className="tabular mt-4 font-display text-5xl font-bold tracking-[0.2em]">{claim.handoverCode}</p>
              <p className="mt-3 text-sm">It was also emailed to {user?.email}. It expires in 10 minutes.</p>
            </>
          ) : (
            <p className="mt-2">The officer will send you a handover code in a moment. It appears here and in your email.</p>
          )}
        </section>
      )}

      {claim.status === "completed" && (
        <section className="rounded-2xl bg-ok-bg p-6 text-ok sm:p-8">
          <h1 className="text-3xl font-bold">You collected {claim.item?.title}</h1>
          <p className="mt-1">The handover is recorded. Thanks for using Campus Lost &amp; Found.</p>
        </section>
      )}

      {claim.status === "scheduled" && (
        <div>
          <p className="font-semibold text-muted">{isNew ? "Visit booked" : "Your visit"}</p>
          <h1 className="text-3xl font-bold">Collect {claim.item?.title}</h1>
        </div>
      )}

      {["rejected", "cancelled", "no_show"].includes(claim.status) && (
        <div>
          <h1 className="text-3xl font-bold">{st.label}</h1>
          <p className="mt-1 text-muted">
            {claim.status === "rejected"
              ? "The item was not handed over at this visit. If you believe it is yours, speak to the security office."
              : claim.status === "no_show"
                ? "This visit time passed. Book another visit if the item is still on the board."
                : "You cancelled this visit."}
          </p>
        </div>
      )}

      {/* The ticket: show this at the desk */}
      <article className="claim-tag p-6 pr-8 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-5">
            {claim.status === "scheduled" && <QrCode value={deskLink(claim.code)} size={112} />}
            <div>
              <p className="tag-muted text-sm">Booking code</p>
              <p className="tabular font-display text-3xl font-bold tracking-[0.15em]">{claim.code}</p>
              {claim.status === "scheduled" && <p className="tag-muted text-sm">The officer scans this at the desk</p>}
            </div>
          </div>
          <span className="rounded-full bg-[#16213e] px-3 py-1 text-sm font-bold text-[#ffc72c]">{st.label}</span>
        </div>
        {appt && (
          <dl className="mt-6 grid gap-4 border-t border-dashed border-[#16213e]/25 pt-5 sm:grid-cols-2">
            <div>
              <dt className="tag-muted text-sm">When</dt>
              <dd className="text-lg font-bold">{slotDay(appt.slotStart)}</dd>
              <dd className="tabular font-semibold">
                {slotTime(appt.slotStart)} to {slotTime(appt.slotEnd)}
              </dd>
            </div>
            <div>
              <dt className="tag-muted text-sm">Where</dt>
              <dd className="text-lg font-bold">{appt.office?.name}</dd>
              <dd className="tag-muted text-sm">{appt.office?.landmark}</dd>
            </div>
            <div>
              <dt className="tag-muted text-sm">Item</dt>
              <dd className="font-bold">
                {claim.item?.title} <span className="tabular tag-muted text-sm font-normal">({claim.item?.refCode})</span>
              </dd>
            </div>
            <div>
              <dt className="tag-muted text-sm">Bring</dt>
              <dd className="font-bold">Your college ID card</dd>
            </div>
          </dl>
        )}
      </article>

      {claim.status === "scheduled" && (
        <div className="glass rounded-2xl p-6">
          <h2 className="text-xl font-bold">What happens at the desk</h2>
          <ol className="mt-3 space-y-2">
            {[
              "Show this booking code and your college ID card.",
              "The officer asks you about details of the item that aren't shown online.",
              "If your answers match, you get a 6-digit code on this page and by email. Read it to the officer.",
              "The officer takes a quick photo for the handover record and gives you the item.",
            ].map((t, i) => (
              <li key={t} className="flex gap-3">
                <span className="tabular grid h-7 w-7 shrink-0 place-items-center rounded-full bg-signal text-sm font-bold text-[#16213e]">{i + 1}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {error && <Notice tone="warn">{error}</Notice>}

      <div className="flex flex-wrap gap-3">
        <ButtonLink href="/dashboard" variant="ghost">
          Back to my activity
        </ButtonLink>
        {claim.status === "scheduled" &&
          (confirming ? (
            <>
              <Button variant="danger" onClick={cancel}>
                Cancel this visit
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setConfirming(true)}>
              Cancel visit
            </Button>
          ))}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Visit />
    </Suspense>
  );
}
