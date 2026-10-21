"use client";

import { useEffect, useState } from "react";
import { api, type Role } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { formatDateTime } from "@/lib/items";
import { EmptyState, Notice, Panel, Spinner } from "@/components/ui";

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
};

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
      <div>
        <h1 className="text-4xl font-extrabold">Audit log</h1>
        <p className="mt-1 text-muted">The latest 100 actions. Entries can&rsquo;t be edited or deleted.</p>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
        {[
          ["", "Everything"],
          ["private", "Who opened private details"],
          ["item.", "Items"],
          ["claim.", "Visits"],
          ["campus.", "Setup changes"],
          ["user.", "Accounts"],
        ].map(([v, l]) => (
          <button key={v} type="button" aria-pressed={filter === v} onClick={() => setFilter(v)} className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === v ? "clay bg-[#16213e] text-[#ffc72c]" : "glass"}`}>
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
