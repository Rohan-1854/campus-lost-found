"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Role } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { Button, Field, Input, Notice, Panel, Select, Spinner, PageHeader } from "@/components/ui";

const ADMIN: Role[] = ["admin"];

interface Place {
  _id: string;
  name: string;
  code: string;
  type: string;
  location: { lat: number; lng: number };
  nearestOffice: { _id: string; name: string } | null;
  active: boolean;
}
interface Office {
  _id: string;
  name: string;
  block: { _id: string; name: string; code: string };
  landmark: string;
  phone: string;
  opensAt: string;
  closesAt: string;
  slotMinutes: number;
  visitorsPerSlot: number;
  active: boolean;
}
interface Cat {
  _id: string;
  name: string;
  verificationHints: string[];
  hidePhotos?: boolean;
  active: boolean;
}
interface Rules {
  dropOffHours: number;
  unclaimedDays: number;
  handoverDataRetentionDays: number;
  appointmentDaysAhead: number;
}
interface Campus {
  blocks: Place[];
  offices: Office[];
  categories: Cat[];
  settings: Rules;
  blockTypes: string[];
}

const TYPE_LABELS: Record<string, string> = {
  academic: "Academic block",
  administrative: "Administrative",
  hostel: "Hostel",
  mess: "Mess",
  food_court: "Food court",
  park: "Park",
  parking: "Parking",
  sports: "Sports",
  other: "Other",
};

const TABS = ["Places", "Import places", "Security offices", "Item types", "Rules"] as const;
type Tab = (typeof TABS)[number];

export default function CampusSetupPage() {
  const { ready } = useRequireUser(ADMIN);
  const [data, setData] = useState<Campus | null>(null);
  const [tab, setTab] = useState<Tab>("Places");
  const [msg, setMsg] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);

  const load = useCallback(async () => setData(await api<Campus>("/admin/campus")), []);
  useEffect(() => {
    if (ready) load().catch((e) => setMsg({ tone: "warn", text: (e as Error).message }));
  }, [ready, load]);

  async function save(path: string, method: "POST" | "PATCH" | "PUT", body: unknown, done: string) {
    setMsg(null);
    try {
      await api(path, { method, body });
      setMsg({ tone: "ok", text: done });
      await load();
      return true;
    } catch (e) {
      setMsg({ tone: "warn", text: (e as Error).message });
      return false;
    }
  }

  if (!ready || !data) return <Spinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        crumbs={[{ href: "/dashboard", label: "Admin" }, { label: "Campus setup" }]}
        title="Campus setup"
        description={`${data.blocks.filter((b) => b.active).length} places, ${data.offices.filter((o) => o.active).length} security offices, ${data.categories.filter((c) => c.active).length} item types.`}
      />

      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-line bg-card p-1" role="tablist" aria-label="Setup sections">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
              setMsg(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === t ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {tab === "Places" && <Places data={data} save={save} />}
      {tab === "Import places" && <ImportPlaces data={data} onDone={load} />}
      {tab === "Security offices" && <Offices data={data} save={save} />}
      {tab === "Item types" && <Categories data={data} save={save} />}
      {tab === "Rules" && <RulesForm rules={data.settings} save={save} />}
    </div>
  );
}

type Save = (path: string, method: "POST" | "PATCH" | "PUT", body: unknown, done: string) => Promise<boolean>;

function Places({ data, save }: { data: Campus; save: Save }) {
  const empty = { name: "", code: "", type: "academic", lat: "", lng: "", nearestOffice: "" };
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      name: form.name,
      code: form.code,
      type: form.type,
      location: { lat: Number(form.lat), lng: Number(form.lng) },
      nearestOffice: form.nearestOffice || null,
    };
    const ok = editing
      ? await save(`/admin/blocks/${editing}`, "PATCH", body, `${form.name} updated.`)
      : await save("/admin/blocks", "POST", body, `${form.name} added.`);
    if (ok) {
      setForm(empty);
      setEditing(null);
    }
  }

  function edit(p: Place) {
    setEditing(p._id);
    setForm({ name: p.name, code: p.code, type: p.type, lat: String(p.location.lat), lng: String(p.location.lng), nearestOffice: p.nearestOffice?._id ?? "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr] [&>*]:min-w-0">
      <Panel title={editing ? "Edit place" : "Add a place"}>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Name">
            <Input id="pName" value={form.name} onChange={set("name")} placeholder="Mechanical Block" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Short code">
              <Input id="pCode" value={form.code} onChange={set("code")} placeholder="ME" required />
            </Field>
            <Field label="Type">
              <Select id="pType" value={form.type} onChange={set("type")}>
                {data.blockTypes.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t] ?? t}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Latitude">
              <Input id="pLat" inputMode="decimal" value={form.lat} onChange={set("lat")} placeholder="31.2557" required />
            </Field>
            <Field label="Longitude">
              <Input id="pLng" inputMode="decimal" value={form.lng} onChange={set("lng")} placeholder="75.7055" required />
            </Field>
          </div>
          <p className="-mt-2 text-sm text-muted">Tip: in Google Maps, long-press the building and copy the two numbers shown.</p>
          <Field label="Finders hand items in at">
            <Select id="pOffice" value={form.nearestOffice} onChange={set("nearestOffice")}>
              <option value="">Choose a security office</option>
              {data.offices.filter((o) => o.active).map((o) => (
                <option key={o._id} value={o._id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex gap-2">
            <Button type="submit">{editing ? "Save changes" : "Add place"}</Button>
            {editing && (
              <Button type="button" variant="ghost" onClick={() => { setEditing(null); setForm(empty); }}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      </Panel>
      <Panel title="All places">
        <ul className="divide-y divide-line">
          {data.blocks.map((p) => (
            <li key={p._id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${p.active ? "" : "opacity-50"}`}>
              <div className="min-w-0">
                <p className="font-semibold">
                  {p.name} <span className="tabular text-sm font-normal text-muted">{p.code}</span>
                </p>
                <p className="text-sm text-muted">
                  {TYPE_LABELS[p.type] ?? p.type}. Hand in at {p.nearestOffice?.name ?? "no office set"}
                </p>
              </div>
              <div className="flex gap-3 text-sm font-semibold">
                <button type="button" className="underline" onClick={() => edit(p)}>
                  Edit
                </button>
                <button type="button" className="underline" onClick={() => save(`/admin/blocks/${p._id}`, "PATCH", { active: !p.active }, `${p.name} ${p.active ? "hidden" : "shown"}.`)}>
                  {p.active ? "Hide" : "Show"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function Offices({ data, save }: { data: Campus; save: Save }) {
  const empty = { name: "", block: "", landmark: "", phone: "", opensAt: "09:00", closesAt: "17:00", slotMinutes: "15", visitorsPerSlot: "2" };
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { ...form, slotMinutes: Number(form.slotMinutes), visitorsPerSlot: Number(form.visitorsPerSlot) };
    const ok = editing
      ? await save(`/admin/offices/${editing}`, "PATCH", body, `${form.name} updated.`)
      : await save("/admin/offices", "POST", body, `${form.name} added.`);
    if (ok) {
      setForm(empty);
      setEditing(null);
    }
  }

  function edit(o: Office) {
    setEditing(o._id);
    setForm({ name: o.name, block: o.block._id, landmark: o.landmark, phone: o.phone, opensAt: o.opensAt, closesAt: o.closesAt, slotMinutes: String(o.slotMinutes), visitorsPerSlot: String(o.visitorsPerSlot) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr] [&>*]:min-w-0">
      <Panel title={editing ? "Edit security office" : "Add a security office"}>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Name">
            <Input id="oName" value={form.name} onChange={set("name")} placeholder="Library Security Desk" required />
          </Field>
          <Field label="In which place">
            <Select id="oBlock" value={form.block} onChange={set("block")} required>
              <option value="">Choose a place</option>
              {data.blocks.filter((b) => b.active).map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="How to find it">
            <Input id="oLandmark" value={form.landmark} onChange={set("landmark")} placeholder="Ground floor, room G-04" />
          </Field>
          <Field label="Phone">
            <Input id="oPhone" value={form.phone} onChange={set("phone")} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Opens">
              <Input id="oOpens" type="time" value={form.opensAt} onChange={set("opensAt")} required />
            </Field>
            <Field label="Closes">
              <Input id="oCloses" type="time" value={form.closesAt} onChange={set("closesAt")} required />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Minutes per visit">
              <Input id="oSlot" type="number" min={5} max={120} value={form.slotMinutes} onChange={set("slotMinutes")} />
            </Field>
            <Field label="Visitors per time slot">
              <Input id="oVisitors" type="number" min={1} max={20} value={form.visitorsPerSlot} onChange={set("visitorsPerSlot")} />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit">{editing ? "Save changes" : "Add office"}</Button>
            {editing && (
              <Button type="button" variant="ghost" onClick={() => { setEditing(null); setForm(empty); }}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      </Panel>
      <Panel title="All security offices">
        <ul className="divide-y divide-line">
          {data.offices.map((o) => (
            <li key={o._id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${o.active ? "" : "opacity-50"}`}>
              <div className="min-w-0">
                <p className="font-semibold">{o.name}</p>
                <p className="tabular text-sm text-muted">
                  {o.block?.name}. Open {o.opensAt} to {o.closesAt}, {o.slotMinutes}-minute visits, {o.visitorsPerSlot} per slot
                </p>
              </div>
              <div className="flex gap-3 text-sm font-semibold">
                <button type="button" className="underline" onClick={() => edit(o)}>
                  Edit
                </button>
                <button type="button" className="underline" onClick={() => save(`/admin/offices/${o._id}`, "PATCH", { active: !o.active }, `${o.name} ${o.active ? "closed" : "reopened"}.`)}>
                  {o.active ? "Close" : "Reopen"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function Categories({ data, save }: { data: Campus; save: Save }) {
  const [name, setName] = useState("");
  const [hints, setHints] = useState("");
  const [hidePhotos, setHidePhotos] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { name, hidePhotos, verificationHints: hints.split("\n").map((h) => h.trim()).filter(Boolean) };
    const ok = editing ? await save(`/admin/categories/${editing}`, "PATCH", body, `${name} updated.`) : await save("/admin/categories", "POST", body, `${name} added.`);
    if (ok) {
      setName("");
      setHints("");
      setHidePhotos(false);
      setEditing(null);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr] [&>*]:min-w-0">
      <Panel title={editing ? "Edit item type" : "Add an item type"}>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Name">
            <Input id="cName" value={name} onChange={(e) => setName(e.target.value)} placeholder="Umbrella" required />
          </Field>
          <Field label="Hidden-detail ideas for finders" hint="One per line. Shown to finders when they pick this type.">
            <textarea id="cHints" rows={4} value={hints} onChange={(e) => setHints(e.target.value)} className="neu-inset w-full rounded-2xl px-4 py-3 text-ink" placeholder={"Colour of the handle\nAny name tag"} />
          </Field>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={hidePhotos} onChange={(e) => setHidePhotos(e.target.checked)} />
            <span>
              <span className="font-semibold">Hide photos on the public board</span>
              <span className="block text-muted">For things like ID cards and wallets, where a photo shows the details used to check the owner.</span>
            </span>
          </label>
          <div className="flex gap-2">
            <Button type="submit">{editing ? "Save changes" : "Add item type"}</Button>
            {editing && (
              <Button type="button" variant="ghost" onClick={() => { setEditing(null); setName(""); setHints(""); setHidePhotos(false); }}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      </Panel>
      <Panel title="All item types">
        <ul className="divide-y divide-line">
          {data.categories.map((c) => (
            <li key={c._id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${c.active ? "" : "opacity-50"}`}>
              <div className="min-w-0">
                <p className="font-semibold">
                  {c.name}
                  {c.hidePhotos && <span className="ml-2 text-xs font-medium text-muted">Photos hidden on board</span>}
                </p>
                <p className="truncate text-sm text-muted">{c.verificationHints.join(", ") || "No hints"}</p>
              </div>
              <div className="flex gap-3 text-sm font-semibold">
                <button type="button" className="underline" onClick={() => { setEditing(c._id); setName(c.name); setHints(c.verificationHints.join("\n")); setHidePhotos(Boolean(c.hidePhotos)); }}>
                  Edit
                </button>
                <button type="button" className="underline" onClick={() => save(`/admin/categories/${c._id}`, "PATCH", { active: !c.active }, `${c.name} ${c.active ? "hidden" : "shown"}.`)}>
                  {c.active ? "Hide" : "Show"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function RulesForm({ rules, save }: { rules: Rules; save: Save }) {
  const [form, setForm] = useState({
    dropOffHours: String(rules.dropOffHours),
    unclaimedDays: String(rules.unclaimedDays),
    handoverDataRetentionDays: String(rules.handoverDataRetentionDays),
    appointmentDaysAhead: String(rules.appointmentDaysAhead),
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const fields: { k: keyof typeof form; label: string; hint: string; min: number; max: number }[] = [
    { k: "dropOffHours", label: "Hours a finder has to hand an item in", hint: "After this, the desk sees it as overdue.", min: 1, max: 168 },
    { k: "unclaimedDays", label: "Days before an item counts as unclaimed", hint: "Unclaimed items leave the board and go to the disposal queue.", min: 7, max: 365 },
    { k: "handoverDataRetentionDays", label: "Days to keep handover photos and personal details", hint: "Deleted automatically afterwards. The custody record stays.", min: 30, max: 3650 },
    { k: "appointmentDaysAhead", label: "How many days ahead owners can book a visit", hint: "", min: 1, max: 30 },
  ];
  return (
    <Panel title="Rules">
      <form
        className="grid max-w-2xl gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          save("/admin/settings", "PUT", Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)])), "Rules saved.");
        }}
      >
        {fields.map((f) => (
          <Field key={f.k} label={f.label} hint={f.hint || undefined}>
            <Input id={f.k} type="number" min={f.min} max={f.max} value={form[f.k]} onChange={set(f.k)} className="tabular max-w-40" />
          </Field>
        ))}
        <div>
          <Button type="submit">Save rules</Button>
        </div>
      </form>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Bulk import

const SAMPLE = `name,code,type,lat,lng,office
Block 34 (Computer Science),B34,academic,31.2553,75.7049,
Boys Hostel 1,BH1,hostel,31.2591,75.7031,
Main Gate,GATE1,other,31.2478,75.7006,`;

const HEADER_ALIASES: Record<string, string> = {
  name: "name", place: "name", building: "name", block: "name",
  code: "code", short: "code", "short code": "code", id: "code",
  type: "type", kind: "type", category: "type",
  lat: "lat", latitude: "lat", lng: "lng", lon: "lng", long: "lng", longitude: "lng",
  office: "office", "security office": "office", desk: "office", "hand in at": "office",
};

/** Reads CSV or rows pasted from Excel / Google Sheets (tab separated). Handles quoted fields. */
function parseTable(text: string): Record<string, string>[] {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = lines[0].includes("\t") ? "\t" : ",";
  const split = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === sep) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  const head = split(lines[0]).map((h) => HEADER_ALIASES[h.toLowerCase()] ?? h.toLowerCase());
  const hasHeader = head.includes("name") && (head.includes("lat") || head.includes("code"));
  const cols = hasHeader ? head : ["name", "code", "type", "lat", "lng", "office"];
  return (hasHeader ? lines.slice(1) : lines).map((l) => {
    const cells = split(l);
    const row: Record<string, string> = {};
    cols.forEach((c, i) => (row[c] = cells[i] ?? ""));
    return row;
  });
}

interface ImportRow {
  line: number;
  ok: boolean;
  error?: string;
  action?: "add" | "update";
  name?: string;
  code?: string;
  type?: string;
  office?: { name: string; auto: boolean; metres: number } | null;
}
interface ImportResult {
  dryRun: boolean;
  rows: ImportRow[];
  summary: { add: number; update: number; errors: number };
}

function ImportPlaces({ data, onDone }: { data: Campus; onDone: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(dryRun: boolean) {
    setMsg(null);
    const rows = parseTable(text);
    if (!rows.length) {
      setMsg({ tone: "warn", text: "Paste at least one row, or choose a CSV file." });
      return;
    }
    setBusy(true);
    try {
      const r = await api<ImportResult>("/admin/blocks/import", { method: "POST", body: { rows, dryRun } });
      if (dryRun) setPreview(r);
      else {
        setPreview(null);
        setText("");
        setMsg({ tone: "ok", text: `Imported: ${r.summary.add} added, ${r.summary.update} updated${r.summary.errors ? `, ${r.summary.errors} skipped` : ""}.` });
        await onDone();
      }
    } catch (e) {
      setMsg({ tone: "warn", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = ["name,code,type,lat,lng,office"].concat(
      data.blocks.map((b) => [b.name, b.code, b.type, String(b.location.lat), String(b.location.lng), b.nearestOffice?.name ?? ""].map(esc).join(","))
    );
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "campus-places.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr] [&>*]:min-w-0">
      <Panel title="Add many places at once">
        <p className="text-sm text-muted">
          Paste rows from Excel or Google Sheets, or choose a CSV file. Columns: <strong>name, code, type, lat, lng, office</strong>.
          Leave <strong>office</strong> empty and the nearest security office is picked by distance. Rows with an existing code are
          updated.
        </p>
        <label htmlFor="csv" className="mt-4 block text-sm font-semibold">
          Places
        </label>
        <textarea
          id="csv"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPreview(null);
          }}
          rows={10}
          spellCheck={false}
          placeholder={SAMPLE}
          className="neu-inset mt-1.5 w-full rounded-xl px-3 py-2.5 font-mono text-sm"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="cursor-pointer rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-semibold hover:bg-paper">
            Choose CSV file
            <input
              type="file"
              accept=".csv,text/csv,.txt"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setText(await f.text());
                  setPreview(null);
                }
                e.target.value = "";
              }}
            />
          </label>
          <button type="button" className="px-2 text-sm font-semibold text-muted underline" onClick={() => setText(SAMPLE)}>
            Use the example
          </button>
          <button type="button" className="px-2 text-sm font-semibold text-muted underline" onClick={exportCsv}>
            Download current places
          </button>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => run(true)}>
            Check
          </Button>
          <Button type="button" disabled={busy || !preview || preview.summary.add + preview.summary.update === 0} onClick={() => run(false)}>
            {preview ? `Import ${preview.summary.add + preview.summary.update} places` : "Import"}
          </Button>
        </div>
        {msg && (
          <div className="mt-4">
            <Notice tone={msg.tone}>{msg.text}</Notice>
          </div>
        )}
      </Panel>
      <Panel title="Preview">
        {!preview ? (
          <p className="text-sm text-muted">Press Check to see what will be added or changed. Nothing is saved until you press Import.</p>
        ) : (
          <>
            <p className="tabular text-sm">
              <strong>{preview.summary.add}</strong> to add, <strong>{preview.summary.update}</strong> to update
              {preview.summary.errors ? (
                <>
                  , <strong className="text-warn">{preview.summary.errors} with problems</strong> (skipped)
                </>
              ) : null}
            </p>
            <div className="relative mt-3 max-h-[480px] overflow-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="sticky top-0 bg-card text-muted">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Row</th>
                    <th className="py-2 pr-3 font-semibold">Place</th>
                    <th className="py-2 pr-3 font-semibold">Type</th>
                    <th className="py-2 font-semibold">Hand in at</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.line} className="border-t border-line align-top">
                      <td className="tabular py-2 pr-3 text-muted">{r.line}</td>
                      {r.ok ? (
                        <>
                          <td className="py-2 pr-3">
                            <span className="font-semibold">{r.name}</span> <span className="tabular text-muted">{r.code}</span>
                            <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${r.action === "add" ? "bg-ok-bg text-ok" : "bg-info-bg"}`}>
                              {r.action === "add" ? "New" : "Update"}
                            </span>
                          </td>
                          <td className="py-2 pr-3">{TYPE_LABELS[r.type ?? ""] ?? r.type}</td>
                          <td className="py-2">
                            {r.office ? (
                              <>
                                {r.office.name}
                                <span className="tabular block text-xs text-muted">
                                  {r.office.auto ? "nearest, " : ""}
                                  {r.office.metres} m away
                                </span>
                              </>
                            ) : (
                              <span className="text-warn">No office yet</span>
                            )}
                          </td>
                        </>
                      ) : (
                        <td colSpan={3} className="py-2 text-warn">
                          {r.error}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
