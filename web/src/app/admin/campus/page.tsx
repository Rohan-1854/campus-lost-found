"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Role } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { Button, Field, Input, Notice, Panel, Select, Spinner } from "@/components/ui";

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

const TABS = ["Places", "Security offices", "Item types", "Rules"] as const;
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
      <div>
        <h1 className="text-4xl font-extrabold">Campus setup</h1>
        <p className="mt-1 text-muted">
          {data.blocks.filter((b) => b.active).length} places, {data.offices.filter((o) => o.active).length} security offices,{" "}
          {data.categories.filter((c) => c.active).length} item types.
        </p>
      </div>

      <div className="neu-raised inline-flex max-w-full flex-wrap gap-1 rounded-[22px] p-1" role="tablist" aria-label="Setup sections">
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
            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === t ? "clay bg-[#16213e] text-[#ffc72c]" : "text-muted"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {tab === "Places" && <Places data={data} save={save} />}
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
  const [editing, setEditing] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { name, verificationHints: hints.split("\n").map((h) => h.trim()).filter(Boolean) };
    const ok = editing ? await save(`/admin/categories/${editing}`, "PATCH", body, `${name} updated.`) : await save("/admin/categories", "POST", body, `${name} added.`);
    if (ok) {
      setName("");
      setHints("");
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
          <div className="flex gap-2">
            <Button type="submit">{editing ? "Save changes" : "Add item type"}</Button>
            {editing && (
              <Button type="button" variant="ghost" onClick={() => { setEditing(null); setName(""); setHints(""); }}>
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
                <p className="font-semibold">{c.name}</p>
                <p className="truncate text-sm text-muted">{c.verificationHints.join(", ") || "No hints"}</p>
              </div>
              <div className="flex gap-3 text-sm font-semibold">
                <button type="button" className="underline" onClick={() => { setEditing(c._id); setName(c.name); setHints(c.verificationHints.join("\n")); }}>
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
