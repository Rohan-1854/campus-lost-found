"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type User } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { ButtonLink, EmptyState, PageHeader, Pill, Spinner } from "@/components/ui";
import Link from "next/link";
import { STATUS, formatDateTime, timeLeft, type LostReportView, type ReporterItem } from "@/lib/items";
import { DeskHome } from "@/components/DeskHome";
import { AdminHome } from "@/components/AdminHome";
import { CLAIM_STATUS, slotDay, slotTime, type ClaimView } from "@/lib/claims";
import { useLiveRefresh } from "@/lib/live";
import { PhoneAlertsCard } from "@/components/PhoneAlerts";

export default function DashboardPage() {
  const { user, ready } = useRequireUser();
  if (!ready || !user) return <Spinner />;
  if (user.role === "security") return <SecurityDesk user={user} />;
  if (user.role === "admin") return <AdminHome user={user} />;
  return <MemberHome user={user} />;
}

function MemberHome({ user }: { user: User }) {
  const [items, setItems] = useState<ReporterItem[] | null>(null);
  const [lost, setLost] = useState<LostReportView[] | null>(null);
  const [claims, setClaims] = useState<ClaimView[]>([]);
  const [tab, setTab] = useState<"found" | "lost">("found");
  const load = useCallback(() => {
    api<{ claims: ClaimView[] }>("/claims/mine").then((r) => setClaims(r.claims)).catch(() => {});
    api<{ items: ReporterItem[] }>("/items/mine").then((r) => setItems(r.items)).catch(() => setItems([]));
    api<{ reports: LostReportView[] }>("/lost/mine").then((r) => setLost(r.reports)).catch(() => setLost([]));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useLiveRefresh(["items", "claims", "lost"], load);
  const openLost = (lost ?? []).filter((r) => r.status === "open" || r.status === "matched");
  const active = (items ?? []).filter((i) => i.status !== "cancelled");
  const upcoming = claims.filter((c) => c.status === "scheduled" || c.status === "verified");
  const withSecurity = active.filter((i) => ["awaiting_dropoff", "in_custody", "claim_in_progress"].includes(i.status)).length;
  const returned = active.filter((i) => i.status === "returned").length;
  const matches = openLost.reduce((n, r) => n + r.matches.length, 0);

  return (
    <>
      <PageHeader
        title={`Hi, ${user.name.split(" ")[0]}`}
        description="Things you found and things you lost, in one place."
        actions={
          <>
            <ButtonLink href="/report" variant="primary">
              Report a found item
            </ButtonLink>
            <ButtonLink href="/lost/new" variant="ghost">
              Report a lost item
            </ButtonLink>
          </>
        }
      />

      <div className="mb-10">
        <PhoneAlertsCard />
      </div>

      {upcoming.length > 0 && (
        <section className="mb-10" aria-labelledby="visits-title">
          <h2 id="visits-title" className="text-2xl">
            Your visits
          </h2>
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {upcoming.map((c) => (
              <li key={c._id}>
                <Link href={`/claims/${c._id}`} className="flex items-stretch overflow-hidden rounded-xl border border-line bg-card hover:border-brand">
                  <span className="min-w-0 flex-1 p-5">
                    <span className="block text-sm font-semibold text-brand">{CLAIM_STATUS[c.status].label}</span>
                    <span className="mt-1 block truncate text-lg font-semibold">Collect {c.item?.title}</span>
                    {c.appointment && (
                      <span className="tabular mt-1 block text-sm text-muted">
                        {slotDay(c.appointment.slotStart)}, {slotTime(c.appointment.slotStart)} at {c.appointment.office?.name}
                      </span>
                    )}
                  </span>
                  <span className="grid w-28 shrink-0 place-items-center border-l-2 border-dashed border-line bg-ink px-3 text-center text-paper dark:bg-[#0a101c] dark:text-ink">
                    <span>
                      <span className="block text-[11px] opacity-70">Visit code</span>
                      <span className="tabular block text-xl font-semibold tracking-[0.12em] text-signal">{c.code}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <dl className="mb-10 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
        {[
          ["With security now", withSecurity, "Items you found, waiting for their owner"],
          ["Returned to owners", returned, "Thanks to you"],
          ["Possible matches", matches, openLost.length ? `For ${openLost.length} thing${openLost.length > 1 ? "s" : ""} you lost` : "Report something you lost to get matches"],
        ].map(([label, value, note]) => (
          <div key={label as string} className="bg-card p-5">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="tabular mt-1 font-[family-name:var(--font-display)] text-4xl font-semibold">{items === null ? "–" : value}</dd>
            <dd className="mt-1 text-sm text-muted">{note}</dd>
          </div>
        ))}
      </dl>

      <div role="tablist" aria-label="Your reports" className="flex gap-1 border-b border-line">
        {(
          [
            ["found", `Things you found (${active.length})`],
            ["lost", `Things you lost (${openLost.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className="-mb-px border-b-[3px] border-transparent px-4 py-3 font-semibold text-muted hover:text-ink aria-selected:border-brand aria-selected:text-ink"
          >
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="pt-6">
        {tab === "found" ? (
          items === null ? (
            <Spinner />
          ) : active.length === 0 ? (
            <EmptyState
              title="Nothing reported yet"
              body="Items you hand in show here with their status, from drop-off to returned."
              action={<ButtonLink href="/report">Report a found item</ButtonLink>}
            />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
              {active.map((it) => {
                const st = STATUS[it.status] ?? { label: it.status, tone: "pending" as const };
                const tone = { custody: "signal", pending: "brand", returned: "ok", closed: "neutral" }[st.tone] as "signal" | "brand" | "ok" | "neutral";
                return (
                  <li key={it._id}>
                    <Link href={`/items/${it._id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-4 hover:bg-paper sm:grid-cols-[9rem_1fr_auto]">
                      <span className="tabular hidden text-sm text-muted sm:block">{it.refCode}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{it.title}</span>
                        <span className="block truncate text-sm text-muted">
                          {it.foundBlock?.name}, {formatDateTime(it.foundAt)}
                        </span>
                        {it.status === "awaiting_dropoff" && it.office && (
                          <span className="tabular mt-0.5 block text-sm font-semibold text-warn">
                            Hand in at {it.office.name}, {timeLeft(it.dropOffDeadline)}
                          </span>
                        )}
                      </span>
                      <Pill tone={tone}>{st.label}</Pill>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )
        ) : lost === null ? (
          <Spinner />
        ) : openLost.length === 0 ? (
          <EmptyState
            title="No open lost reports"
            body="Tell us what you lost. We compare it with every found item and email you when there's a match."
            action={<ButtonLink href="/lost/new">Report a lost item</ButtonLink>}
          />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
            {openLost.map((r) => (
              <li key={r._id}>
                <Link href={`/lost/${r._id}`} className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-paper">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.title}</p>
                    <p className="text-sm text-muted">{r.lostBlock?.name ?? "Not sure where"}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${
                      r.matches.length ? "bg-ink text-signal dark:bg-[#0a101c]" : "bg-paper text-muted"
                    }`}
                  >
                    {r.matches.length ? `${r.matches.length} possible match${r.matches.length > 1 ? "es" : ""}` : "Watching for it"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function SecurityDesk({ user }: { user: User }) {
  return <DeskHome user={user} />;
}
