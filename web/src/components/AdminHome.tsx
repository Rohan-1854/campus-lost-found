"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, type User } from "@/lib/api";
import { duration, pct, type Queues, type ReportData } from "@/lib/reports";
import { ButtonLink, Notice, Spinner } from "./ui";
import { useLiveRefresh } from "@/lib/live";

/** Admin overview: what needs attention now, and how the system is doing this month. */
export function AdminHome({ user }: { user: User }) {
  const [queues, setQueues] = useState<Queues | null>(null);
  const [report, setReport] = useState<ReportData | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<Queues>("/admin/queues").then(setQueues).catch((e) => setError((e as Error).message));
    api<ReportData>("/admin/reports?days=30").then(setReport).catch((e) => setError((e as Error).message));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useLiveRefresh(["items", "claims", "lost", "campus"], load);

  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!queues || !report) return <Spinner />;

  const attention = [
    { label: "Visits booked", value: queues.visitsBooked, note: "Owners coming to collect" },
    { label: "Verified, waiting for handover", value: queues.verifiedAwaitingHandover, note: "Should be finished at the desk" },
    { label: "Not yet handed in", value: queues.awaitingDropoff, note: queues.overdueDropoff ? `${queues.overdueDropoff} past the deadline` : "All within the deadline", warn: queues.overdueDropoff > 0 },
    { label: "Disposal queue", value: queues.disposalQueue, note: "Unclaimed items to review", warn: queues.disposalQueue > 0 },
  ];

  const h = report.headline;

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Hi, {user.name.split(" ")[0]}</h1>
          <p className="mt-1 text-muted">What needs attention across campus, and the last 30 days at a glance.</p>
        </div>
        <ButtonLink href="/admin/reports" variant="ghost">
          Full reports
        </ButtonLink>
      </div>

      <h2 className="mb-3 text-xl font-bold">Needs attention</h2>
      <dl className="bento">
        {attention.map((a) => (
          <div key={a.label} className={`p-5 ${a.warn ? "brutal bg-signal text-[#16213e]" : "clay bg-card"}`}>
            <dt className={`text-sm ${a.warn ? "" : "text-muted"}`}>{a.label}</dt>
            <dd className="tabular font-display text-3xl font-bold">{a.value}</dd>
            <dd className={`text-sm ${a.warn ? "font-semibold" : "text-muted"}`}>{a.note}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mb-3 mt-10 text-xl font-bold">Last 30 days</h2>
      <div className="bento">
        <div className="glass p-6 sm:col-span-2">
          <p className="text-sm text-muted">Return rate</p>
          <p className="tabular font-display text-5xl font-bold">{pct(h.returnRate)}</p>
          <p className="tabular mt-1 text-muted">
            {h.returned} of {h.reported} found items returned to their owner
          </p>
        </div>
        <div className="glass p-6">
          <p className="text-sm text-muted">Median time to return</p>
          <p className="tabular font-display text-3xl font-bold">{duration(h.medianHoursToReturn)}</p>
          <p className="mt-1 text-sm text-muted">From found to collected</p>
        </div>
        <div className="glass p-6">
          <p className="text-sm text-muted">Failed verifications</p>
          <p className="tabular font-display text-3xl font-bold">{pct(h.verificationFailureRate)}</p>
          <p className="tabular mt-1 text-sm text-muted">
            {h.verificationFailures} of {h.verifications} desk checks. A rise can mean false claims.
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: "/admin/campus", title: "Campus setup", body: "Places, security offices, item types and rules" },
          { href: "/admin/users", title: "Users and roles", body: "Promote security officers and admins" },
          { href: "/admin/audit", title: "Audit log", body: "Every important action, who did it and when" },
          { href: "/privacy", title: "Public and private fields", body: "What the board shows and what it never shows" },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="neu-raised block rounded-2xl p-5 hover:opacity-90">
            <p className="font-display text-lg font-bold">{l.title}</p>
            <p className="text-sm text-muted">{l.body}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
