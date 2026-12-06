import type { Metadata } from "next";
import { SignOutEverywhere } from "@/components/SignOutEverywhere";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = {
  title: "Privacy and data | Campus Lost & Found",
  description: "Exactly which details are public, which are private, who can see them and how long they are kept.",
};

type Row = { field: string; who: string; kept: string };

const PUBLIC: Row[] = [
  { field: "Item photos taken by the finder and the security desk (not for ID cards and wallets, whose photos only security sees)", who: "Anyone", kept: "While the item is on the board" },
  { field: "Short name, type, colour, brand and general description", who: "Anyone", kept: "While the item is on the board" },
  { field: "Campus place where it was found (not the exact spot)", who: "Anyone", kept: "While the item is on the board" },
  { field: "Date it was found (not the time)", who: "Anyone", kept: "While the item is on the board" },
  { field: "Which security office holds it, and its opening hours", who: "Anyone", kept: "While the item is on the board" },
  { field: "Reference code (for example LF-2610-0042)", who: "Anyone", kept: "While the item is on the board" },
  { field: "A registered sticker's item type and short name (when someone scans it)", who: "Whoever scans the sticker", kept: "Until you remove the belonging" },
];

const PRIVATE: Row[] = [
  { field: "Hidden identifying details and verification questions with answers", who: "Security officers and admins", kept: "Encrypted, kept with the item record" },
  { field: "Photo of the exact spot where it was found", who: "Security officers and admins", kept: "With the item record" },
  { field: "Exact spot and time it was found", who: "The finder, security officers and admins", kept: "With the item record" },
  { field: "Who found it (name, registration ID, phone)", who: "Security officers and admins", kept: "With the item record" },
  { field: "Storage shelf or bin", who: "Security officers and admins", kept: "With the item record" },
  { field: "Lost-item reports and the owner's photos of their item", who: "The owner, security officers and admins", kept: "Until the owner closes the report" },
  { field: "Who booked a visit, and what they wrote", who: "That person, security officers and admins", kept: "With the visit record" },
  { field: "Handover log: live photo, name, registration ID, phone, department, hostel and room", who: "Security officers and admins", kept: "Encrypted; deleted after the retention period (1 year by default)" },
  { field: "Custody record: who held the item, where and when", who: "Security officers and admins (the finder sees a summary)", kept: "Permanent, cannot be edited (hash-chained, so changes are detectable)" },
  { field: "Your registered belongings and their sticker codes", who: "You; your name only to security when a finder reports a tagged item", kept: "Until you remove them" },
  { field: "Your notifications", who: "Only you", kept: "The latest ones in your notification list" },
];

const NEVER = [
  "Location (GPS) data inside photos. It is removed on your phone before upload, and again on the server.",
  "Home addresses. We ask for department, hostel and room instead.",
  "Passwords. Sign-in uses one-time codes sent to your college email.",
];

function Table({ rows, label }: { rows: Row[]; label: string }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[560px] text-left" aria-label={label}>
        <thead>
          <tr className="text-sm text-muted">
            <th className="py-2 pr-4 font-semibold">Detail</th>
            <th className="py-2 pr-4 font-semibold">Who can see it</th>
            <th className="py-2 font-semibold">How long it is kept</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.field} className="border-t border-line align-top">
              <td className="py-3 pr-4 font-semibold">{r.field}</td>
              <td className="py-3 pr-4">{r.who}</td>
              <td className="py-3 text-muted">{r.kept}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        crumbs={[{ href: "/", label: "Lost & Found" }, { label: "Privacy and your data" }]}
        title="What is public and what is private"
        description="The found-items list shows enough for an owner to recognise their item, and never enough for someone else to claim it. This page lists every detail the system keeps."
      />

      <section className="glass rounded-2xl p-6 sm:p-8">
        <h2 className="text-2xl font-bold">Shown on the public board</h2>
        <div className="mt-4">
          <Table rows={PUBLIC} label="Public details" />
        </div>
      </section>

      <section className="rounded-2xl bg-[#16213e] p-6 text-[#eceff5] sm:p-8">
        <h2 className="text-2xl font-bold">Never shown publicly</h2>
        <p className="mt-1 opacity-80">
          These details are stored separately from the public listing. The board is built from an approved list of fields,
          and an automated test checks every item state to make sure none of these ever appear on it.
        </p>
        <div className="mt-4 [&_.text-muted]:text-white/70 [&_.border-line]:border-white/15 [&_th]:text-white/70">
          <Table rows={PRIVATE} label="Private details" />
        </div>
      </section>

      <section className="neu-raised rounded-2xl p-6 sm:p-8">
        <h2 className="text-2xl font-bold">Never collected</h2>
        <ul className="mt-3 space-y-2">
          {NEVER.map((n) => (
            <li key={n} className="flex gap-3">
              <span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full bg-signal-deep" />
              {n}
            </li>
          ))}
        </ul>
      </section>

      <section className="glass rounded-2xl p-6 sm:p-8">
        <h2 className="text-2xl font-bold">Accountability</h2>
        <p className="mt-2">
          Every time a security officer or admin opens hidden details or a handover record, it is written to an audit log that
          cannot be edited or deleted. Only security officers can verify an owner and hand over an item; admins can view
          records but cannot hand items over. Nobody can verify or hand over an item they claimed themselves.
        </p>
      </section>

      <SignOutEverywhere />
    </div>
  );
}
