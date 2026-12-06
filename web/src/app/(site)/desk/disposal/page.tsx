"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, type Role } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { daysSince, formatDateTime } from "@/lib/items";
import { Button, EmptyState, Field, Input, Notice, Panel, Select, Spinner, PageHeader } from "@/components/ui";
import { useLiveRefresh } from "@/lib/live";

const STAFF: Role[] = ["security", "admin"];

interface Row {
  _id: string;
  refCode: string;
  title: string;
  category: string;
  office: string;
  storageSlot: string;
  receivedAt: string | null;
  unclaimedAt: string | null;
  holdUntil: string | null;
  photo: string | null;
}
interface Disposal {
  _id: string;
  item: { title: string; refCode: string };
  method: string;
  recipient: string;
  note: string;
  approvedBy: string;
  at: string;
}
interface Data {
  unclaimedDays: number;
  unclaimed: Row[];
  dueSoon: Row[];
  disposed: Disposal[];
}

const METHODS = [
  { v: "donated", l: "Donated" },
  { v: "transferred", l: "Transferred (e.g. to police or a department)" },
  { v: "recycled", l: "Recycled" },
  { v: "destroyed", l: "Destroyed (e.g. ID cards, documents)" },
];

export default function DisposalPage() {
  const { ready } = useRequireUser(STAFF);
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => setData(await api<Data>("/desk/disposal")), []);
  useEffect(() => {
    if (!ready) return;
    setNow(Date.now());
    load().catch((e) => setMsg({ tone: "warn", text: (e as Error).message }));
  }, [ready, load]);
  useLiveRefresh(["items"], load);

  async function act(path: string, body: unknown, done: string) {
    setMsg(null);
    try {
      await api(path, { method: "POST", body });
      setMsg({ tone: "ok", text: done });
      setOpen(null);
      await load();
    } catch (e) {
      setMsg({ tone: "warn", text: (e as Error).message });
    }
  }

  if (!ready || !data) return <Spinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        crumbs={[{ href: "/dashboard", label: "Desk" }, { label: "Disposal queue" }]}
        title="Disposal queue"
        description={`Items not collected within ${data.unclaimedDays} days leave the found-items list and wait here. Dispose of them with a record, or keep them on the list longer.`}
      />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <Panel title={`Waiting for a decision (${data.unclaimed.length})`}>
        {data.unclaimed.length === 0 ? (
          <EmptyState title="Nothing to dispose of" body="Items appear here automatically once they pass the unclaimed period." />
        ) : (
          <ul className="space-y-4">
            {data.unclaimed.map((r) => (
              <li key={r._id} className="neu-raised rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-4">
                  {r.photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.photo} alt="" className="h-16 w-16 rounded-xl object-cover" />
                  )}
                  <div className="min-w-0 flex-1">
                    <Link href={`/desk/items/${r._id}`} className="font-semibold underline">
                      {r.title}
                    </Link>
                    <p className="tabular text-sm text-muted">
                      {r.refCode}, {r.category}, stored at {r.storageSlot || "unknown"}. In storage {daysSince(r.receivedAt, now)} days
                    </p>
                  </div>
                  {open !== r._id && (
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="ghost" onClick={() => act(`/desk/items/${r._id}/hold`, { days: 30 }, `${r.title} is back on the board for 30 days.`)}>
                        Keep 30 more days
                      </Button>
                      <Button type="button" onClick={() => setOpen(r._id)}>
                        Dispose
                      </Button>
                    </div>
                  )}
                </div>
                {open === r._id && <DisposeForm row={r} onCancel={() => setOpen(null)} onSubmit={(body) => act(`/desk/items/${r._id}/dispose`, body, `${r.title} disposed and recorded.`)} />}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Reaching the limit within 7 days">
        {data.dueSoon.length === 0 ? (
          <p className="text-muted">No items are close to the limit.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.dueSoon.map((r) => (
              <li key={r._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <Link href={`/desk/items/${r._id}`} className="font-semibold underline">
                  {r.title} <span className="tabular font-normal text-muted">({r.refCode})</span>
                </Link>
                <span className="tabular text-sm text-muted">
                  {r.holdUntil ? `Kept until ${formatDateTime(r.holdUntil)}` : `${daysSince(r.receivedAt, now)} days in storage`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Disposal records">
        {data.disposed.length === 0 ? (
          <p className="text-muted">No items have been disposed of yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.disposed.map((d) => (
              <li key={d._id} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
                <span className="tabular text-sm text-muted">{formatDateTime(d.at)}</span>
                <span>
                  <span className="font-semibold">{d.item.title}</span> <span className="tabular text-muted">({d.item.refCode})</span>:{" "}
                  {d.method}
                  {d.recipient ? ` to ${d.recipient}` : ""}, approved by {d.approvedBy}
                  {d.note ? `. ${d.note}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function DisposeForm({ row, onSubmit, onCancel }: { row: Row; onSubmit: (b: { method: string; recipient: string; note: string }) => void; onCancel: () => void }) {
  const [method, setMethod] = useState("donated");
  const [recipient, setRecipient] = useState("");
  const [note, setNote] = useState("");
  const needsRecipient = method === "donated" || method === "transferred";
  return (
    <form
      className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ method, recipient, note });
      }}
    >
      <Field label="What happened to it">
        <Select id={`m-${row._id}`} value={method} onChange={(e) => setMethod(e.target.value)}>
          {METHODS.map((m) => (
            <option key={m.v} value={m.v}>
              {m.l}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={needsRecipient ? "Given to" : "Given to (optional)"}>
        <Input id={`r-${row._id}`} value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Goonj NGO" required={needsRecipient} />
      </Field>
      <Field label="Note (optional)">
        <Input id={`n-${row._id}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Monthly donation run" />
      </Field>
      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" variant="danger">
          Record disposal
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
