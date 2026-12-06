"use client";

import { useEffect, useState } from "react";
import { api, type Role } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { formatDateTime } from "@/lib/items";
import { EmptyState, Notice, Panel, Spinner, PageHeader } from "@/components/ui";

const ADMIN: Role[] = ["admin"];

interface Entry {
  _id: string;
  actor: { name: string; email: string; role: string } | null;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string | null;
  at: string;
}

// Plain-language names for audit actions
const ACTIONS: Record<string, string> = {
  "user.registered": "Signed up",
  "user.signed_in": "Signed in",
  "user.profile_updated": "Updated their profile",
  "user.role_changed": "Changed a user's role",
  "item.reported": "Reported a found item",
  "item.received": "Received an item at the desk",
  "item.moved": "Moved an item to another shelf",
  "item.cancelled": "Withdrew a found-item report",
  "item.private_viewed": "Opened an item's hidden details",
  "item.private_updated": "Changed an item's hidden details",
  "item.handed_over": "Handed an item to its owner",
  "item.disposed": "Disposed of an unclaimed item",
  "item.hold_extended": "Kept an item on the board longer",
  "lost.reported": "Reported a lost item",
  "lost.closed": "Closed a lost report",
  "claim.created": "Booked a visit to collect",
  "claim.cancelled": "Cancelled a visit",
  "claim.viewed": "Opened a visit at the desk",
  "claim.verified": "Verified an owner",
  "claim.verification_failed": "Recorded a failed verification",
  "claim.no_show": "Marked a visit as missed",
  "handover.code_sent": "Sent a handover code",
  "handover.viewed": "Opened a handover record",
  "matching.refreshed": "Re-ran matching",
  "belonging.registered": "Registered a belonging with a QR sticker",
};

interface Chain {
  ok: boolean;
  count: number;
  brokenAt?: number;
  reason?: string;
}
interface Integrity {
  ok: boolean;
  checkedAt: string;
  chains: { custody: Chain; disposal: Chain; audit: Chain };
}

/** Recomputes the hash chain of every record and says whether anything was altered. */
function IntegrityCheck() {
  const [data, setData] = useState<Integrity | null>(null);
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    api<Integrity>("/admin/integrity")
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setBusy(false));
  };
  useEffect(run, []);
  const rows: [string, Chain | undefined][] = [
    ["Custody records", data?.chains.custody],
    ["Disposal records", data?.chains.disposal],
    ["Audit entries", data?.chains.audit],
  ];
  return (
    <section className={`rounded-2xl border p-5 ${data && !data.ok ? "border-warn bg-warn-bg" : "border-line bg-card"}`} aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`grid h-9 w-9 place-items-center rounded-full ${data?.ok ? "bg-ok-bg text-ok" : data ? "bg-warn text-white" : "bg-paper text-muted"}`} aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              {data && !data.ok ? <path d="M12 8v5M12 16.5v.5" /> : <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z M9 12l2 2 4-4" />}
            </svg>
          </span>
          <div>
            <p className="font-semibold">
              {!data ? "Checking records" : data.ok ? "All records intact" : "A record was altered"}
            </p>
            <p className="text-sm text-muted">
              Every record is chained to the one before it with a SHA-256 hash, so a change made directly in the database shows up here.
            </p>
          </div>
        </div>
        <button type="button" onClick={run} disabled={busy} className="rounded-xl border border-line bg-card px-3 py-2 text-sm font-semibold hover:bg-paper disabled:opacity-50">
          {busy ? "Checking" : "Check again"}
        </button>
      </div>
      {data && (
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          {rows.map(([label, c]) => (
            <div key={label} className="rounded-xl bg-paper px-4 py-3">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="tabular font-semibold">
                {c?.ok ? `${c.count} verified` : c ? `Broken at #${c.brokenAt}` : "Not checked"}
              </dd>
              {c && !c.ok && <dd className="text-sm text-warn">{c.reason}</dd>}
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export default function AuditPage() {
  const { ready } = useRequireUser(ADMIN);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (ready)
      api<{ entries: Entry[] }>("/admin/audit")
        .then((r) => setEntries(r.entries))
        .catch((e) => setError((e as Error).message));
  }, [ready]);

  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!ready || !entries) return <Spinner />;

  const shown = entries.filter((e) => !filter || e.action.startsWith(filter) || (filter === "private" && /private_viewed|handover.viewed/.test(e.action)));

  return (
    <div className="space-y-6">
      <PageHeader
        crumbs={[{ href: "/dashboard", label: "Admin" }, { label: "Audit" }]}
        title="Audit log"
        description="The latest 100 actions. Entries can't be edited or deleted."
      />
      <IntegrityCheck />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
        {[
          ["", "Everything"],
          ["private", "Who opened private details"],
          ["item.", "Items"],
          ["claim.", "Visits"],
          ["campus.", "Setup changes"],
          ["user.", "Accounts"],
        ].map(([v, l]) => (
          <button key={v} type="button" aria-pressed={filter === v} onClick={() => setFilter(v)} className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === v ? "bg-brand text-brand-ink ring-1 ring-brand" : "glass"}`}>
            {l}
          </button>
        ))}
      </div>
      <Panel>
        {shown.length === 0 ? (
          <EmptyState title="Nothing here" body="No actions of this kind yet." />
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((e) => (
              <li key={e._id} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr_auto] sm:items-center sm:gap-4">
                <span className="tabular text-sm text-muted">{formatDateTime(e.at)}</span>
                <span>
                  <span className="font-semibold">{e.actor?.name || e.actor?.email || "System"}</span>{" "}
                  <span className="text-muted">({e.actor?.role ?? e.actorRole})</span> {ACTIONS[e.action] ?? e.action}
                </span>
                <span className="tabular text-xs text-muted">{e.entity}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
