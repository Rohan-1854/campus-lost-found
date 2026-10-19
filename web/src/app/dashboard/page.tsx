"use client";

import { useEffect, useState } from "react";
import { api, type Block, type Office, type User } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { ButtonLink, EmptyState, Panel, Spinner } from "@/components/ui";
import Link from "next/link";
import { ClaimTag } from "@/components/ClaimTag";
import { STATUS, formatDateTime, timeLeft, type ReporterItem } from "@/lib/items";

export default function DashboardPage() {
  const { user, ready } = useRequireUser();
  if (!ready || !user) return <Spinner />;
  if (user.role === "security") return <SecurityDesk user={user} />;
  if (user.role === "admin") return <AdminOverview user={user} />;
  return <MemberHome user={user} />;
}

function Greeting({ user, sub }: { user: User; sub: string }) {
  return (
    <div className="mb-8">
      <h1 className="text-4xl font-extrabold">Hi, {user.name.split(" ")[0]}</h1>
      <p className="mt-1 text-muted">{sub}</p>
    </div>
  );
}

function MemberHome({ user }: { user: User }) {
  const [items, setItems] = useState<ReporterItem[] | null>(null);
  useEffect(() => {
    api<{ items: ReporterItem[] }>("/items/mine").then((r) => setItems(r.items)).catch(() => setItems([]));
  }, []);
  const active = (items ?? []).filter((i) => i.status !== "cancelled");

  return (
    <>
      <Greeting user={user} sub="Your found-item reports and claims, all in one place." />
      <div className="bento">
        <div className="brutal bg-signal p-7 text-[#16213e] sm:col-span-2">
          <h2 className="text-2xl font-bold">Found something?</h2>
          <p className="mt-1">Report it in under a minute, then drop it at the security office we point you to.</p>
          <ButtonLink href="/report" className="mt-5">
            Report a found item
          </ButtonLink>
        </div>
        <div className="glass p-7 sm:col-span-2">
          <h2 className="text-2xl font-bold">Lost something?</h2>
          <p className="mt-1 text-muted">Check the board, or tell us what you lost and we&rsquo;ll alert you when it turns up.</p>
          <ButtonLink href="/board" variant="ghost" className="mt-5">
            Browse found items
          </ButtonLink>
        </div>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Items you reported">
          {items === null ? (
            <Spinner />
          ) : active.length === 0 ? (
            <EmptyState title="Nothing reported yet" body="Items you hand in will show here with their status, from drop-off to returned." />
          ) : (
            <ul className="space-y-4">
              {active.map((it) => {
                const st = STATUS[it.status] ?? { label: it.status, tone: "pending" as const };
                return (
                  <li key={it._id}>
                    <Link href={`/items/${it._id}`} className="block rounded-2xl transition-transform hover:-translate-y-0.5">
                      <ClaimTag refCode={it.refCode} title={it.title} status={st.label} tone={st.tone}>
                        <p>
                          Found at {it.foundBlock?.name}, {formatDateTime(it.foundAt)}
                        </p>
                        {it.status === "awaiting_dropoff" && it.office && (
                          <p className="tabular mt-1 font-semibold text-[#16213e]">
                            Hand in at {it.office.name}, {timeLeft(it.dropOffDeadline)}
                          </p>
                        )}
                      </ClaimTag>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel title="Your claims">
          <EmptyState title="No claims yet" body="When you claim an item from the board, your appointment and its status appear here." />
        </Panel>
      </div>
    </>
  );
}

function SecurityDesk({ user }: { user: User }) {
  const [office, setOffice] = useState<Office | null>(null);
  useEffect(() => {
    api<{ offices: Office[] }>("/campus/offices").then(({ offices }) =>
      setOffice(offices.find((o) => o._id === user.office) ?? null)
    );
  }, [user.office]);

  return (
    <>
      <Greeting user={user} sub={office ? `${office.name}, open ${office.opensAt} to ${office.closesAt}` : "Security desk"} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Coming to your desk">
          <EmptyState title="No items on the way" body="Finders who report near your office show up here until they hand the item in." />
        </Panel>
        <Panel title="Today's appointments">
          <EmptyState title="No visits booked today" body="Owners who book a collection slot at your office appear here, in time order." />
        </Panel>
        <Panel title="In your custody">
          <EmptyState title="Storage is empty" body="Items you receive are listed here with their shelf or bin." />
        </Panel>
        <Panel title="Ageing items">
          <EmptyState title="Nothing close to the unclaimed limit" body="Items nearing the unclaimed period are flagged here for disposal review." />
        </Panel>
      </div>
    </>
  );
}

const TYPE_LABELS: Record<string, string> = {
  academic: "Academic",
  administrative: "Administrative",
  hostel: "Hostels",
  mess: "Mess",
  food_court: "Food courts",
  park: "Parks",
  parking: "Parking",
  sports: "Sports",
  other: "Other",
};

interface Overview {
  counts: { users: number; blocks: number; offices: number; categories: number; items: number };
  settings: { dropOffHours: number; unclaimedDays: number; handoverDataRetentionDays: number };
}

function AdminOverview({ user }: { user: User }) {
  const [data, setData] = useState<Overview | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);

  useEffect(() => {
    api<Overview>("/admin/overview").then(setData);
    api<{ blocks: Block[] }>("/campus/blocks").then((r) => setBlocks(r.blocks));
  }, []);

  if (!data) return <Spinner />;

  const grouped = blocks.reduce<Record<string, Block[]>>((acc, b) => {
    (acc[b.type] ||= []).push(b);
    return acc;
  }, {});

  const stats = [
    { label: "Users", value: data.counts.users },
    { label: "Campus places", value: data.counts.blocks },
    { label: "Security offices", value: data.counts.offices },
    { label: "Items logged", value: data.counts.items },
  ];

  return (
    <>
      <Greeting user={user} sub="Campus setup and system health." />
      <dl className="bento">
        {stats.map((s) => (
          <div key={s.label} className="clay bg-card p-5">
            <dt className="text-sm text-muted">{s.label}</dt>
            <dd className="tabular mt-1 font-display text-4xl font-extrabold">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Panel title="Campus places and their security office">
          <div className="space-y-5">
            {Object.entries(grouped).map(([type, list]) => (
              <div key={type}>
                <h3 className="text-sm font-bold text-muted">{TYPE_LABELS[type] ?? type}</h3>
                <ul className="mt-2 divide-y divide-line">
                  {list.map((b) => (
                    <li key={b._id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                      <span className="font-semibold">{b.name}</span>
                      <span className="text-sm text-muted">{b.nearestOffice?.name ?? "No office assigned"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Rules">
          <dl className="space-y-4">
            <div>
              <dt className="text-sm text-muted">Finder must hand in within</dt>
              <dd className="font-semibold">{data.settings.dropOffHours} hours</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Item becomes unclaimed after</dt>
              <dd className="font-semibold">{data.settings.unclaimedDays} days</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Handover records deleted after</dt>
              <dd className="font-semibold">{data.settings.handoverDataRetentionDays} days</dd>
            </div>
          </dl>
          <ButtonLink href="/admin" variant="ghost" className="mt-6 w-full">
            Manage users and roles
          </ButtonLink>
        </Panel>
      </div>
    </>
  );
}
