"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Office, type Role, type User } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { Button, Field, Input, Notice, Panel, Select, Spinner, PageHeader } from "@/components/ui";
import { useSession } from "@/lib/session";

type Row = Omit<User, "office"> & { office: { _id: string; name: string } | null; isActive?: boolean };

const ROLE_LABELS: Record<Role, string> = {
  student: "Student",
  staff: "Staff",
  security: "Security officer",
  admin: "Admin",
};
const ADMIN_ONLY: Role[] = ["admin"];

export default function AdminUsersPage() {
  const { ready } = useRequireUser(ADMIN_ONLY);
  const { user: me } = useSession();
  const [users, setUsers] = useState<Row[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);

  const [mail, setMail] = useState<{ configured: boolean; from: string; codesOnScreen: boolean; allowedDomains: string[] } | null>(null);
  const [testing, setTesting] = useState(false);
  const [add, setAdd] = useState({ email: "", role: "security" as Role, office: "" });

  const load = useCallback(async (query = "") => {
    const { users } = await api<{ users: Row[] }>(`/admin/users?q=${encodeURIComponent(query)}`);
    setUsers(users);
  }, []);

  useEffect(() => {
    if (!ready) return;
    load();
    api<{ offices: Office[] }>("/campus/offices").then((r) => setOffices(r.offices));
    api<{ configured: boolean; from: string; codesOnScreen: boolean; allowedDomains: string[] }>("/admin/mail").then(setMail).catch(() => {});
  }, [ready, load]);

  async function testMail() {
    setMsg(null);
    setTesting(true);
    try {
      const r = await api<{ message: string }>("/admin/mail/test", { method: "POST" });
      setMsg({ tone: "ok", text: r.message });
    } catch (err) {
      setMsg({ tone: "warn", text: (err as Error).message });
    } finally {
      setTesting(false);
    }
  }

  async function addPerson(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await api("/admin/users", { method: "POST", body: { email: add.email, role: add.role, office: add.role === "security" ? add.office || null : null } });
      setMsg({ tone: "ok", text: `${add.email} added as ${ROLE_LABELS[add.role].toLowerCase()}. They can now sign in with that email.` });
      setAdd({ email: "", role: "security", office: "" });
      load(q);
    } catch (err) {
      setMsg({ tone: "warn", text: (err as Error).message });
    }
  }

  async function changeRole(u: Row, role: Role, office: string | null) {
    setMsg(null);
    if (role === "security" && !office) {
      // wait for an office to be picked before saving
      setUsers((list) => list.map((x) => (x._id === u._id ? { ...x, role } : x)));
      return;
    }
    try {
      await api(`/admin/users/${u._id}/role`, { method: "PATCH", body: { role, office } });
      setMsg({ tone: "ok", text: `${u.name || u.email} is now ${ROLE_LABELS[role].toLowerCase()}.` });
      load(q);
    } catch (err) {
      setMsg({ tone: "warn", text: (err as Error).message });
      load(q);
    }
  }

  async function setActive(u: Row, active: boolean) {
    setMsg(null);
    try {
      await api(`/admin/users/${u._id}/active`, { method: "PATCH", body: { active } });
      setMsg({
        tone: "ok",
        text: active ? `${u.name || u.email} can sign in again.` : `${u.name || u.email} is disabled and signed out everywhere.`,
      });
      load(q);
    } catch (err) {
      setMsg({ tone: "warn", text: (err as Error).message });
    }
  }

  if (!ready) return <Spinner />;

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/dashboard", label: "Admin" }, { label: "Users" }]}
        title="Users and roles"
        description="Everyone signs in as a student. Promote security officers and admins here, or disable an account that is misused."
      />

      <div className="mt-6 grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Panel title="Email">
          {mail ? (
            <div className="space-y-3 text-sm">
              {mail.configured ? (
                <p>
                  Sign-in codes are sent by email from <span className="font-semibold">{mail.from}</span>.
                </p>
              ) : (
                <Notice tone="warn">Email is not set up, so codes are not emailed. Add BREVO_API_KEY and MAIL_FROM on the server (see docs/LAUNCH.md).</Notice>
              )}
              {mail.codesOnScreen && (
                <Notice tone="warn">Sign-in codes are shown on screen (demo mode): anyone can sign in as anyone. Turn this off before launch.</Notice>
              )}
              <p className="text-muted">
                {mail.allowedDomains.length
                  ? `Only ${mail.allowedDomains.map((d) => "@" + d).join(", ")} emails can sign up, plus people you add below.`
                  : "Any email can sign up. Limit it to college emails before launch."}
              </p>
              <Button variant="ghost" onClick={testMail} disabled={testing || !mail.configured}>
                {testing ? "Sending..." : "Send me a test email"}
              </Button>
            </div>
          ) : (
            <Spinner />
          )}
        </Panel>
        <Panel title="Add a person">
          <form onSubmit={addPerson} className="grid gap-3">
            <p className="text-sm text-muted">For security staff and admins, including those without a college email. They sign in with this email.</p>
            <Field label="Email">
              <Input type="email" required value={add.email} onChange={(e) => setAdd({ ...add, email: e.target.value })} placeholder="guard.name@gmail.com" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Role">
                <Select value={add.role} onChange={(e) => setAdd({ ...add, role: e.target.value as Role })}>
                  {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </Field>
              {add.role === "security" && (
                <Field label="Office">
                  <Select required value={add.office} onChange={(e) => setAdd({ ...add, office: e.target.value })}>
                    <option value="">Choose office</option>
                    {offices.map((o) => (
                      <option key={o._id} value={o._id}>
                        {o.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
            <div>
              <Button type="submit">Add person</Button>
            </div>
          </form>
        </Panel>
      </div>

      <div className="mt-6 max-w-md">
        <Input
          type="search"
          placeholder="Search by name or email"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            load(e.target.value);
          }}
          aria-label="Search users"
        />
      </div>

      {msg && (
        <div className="mt-4">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}

      <div className="mt-6">
        <Panel>
          <ul className="divide-y divide-line">
            {users.map((u) => (
              <li key={u._id} className="grid gap-3 py-4 md:grid-cols-[1.5fr_1fr_1.3fr_auto] md:items-center">
                <div>
                  <p className="font-semibold">
                    {u.name || "Profile not completed"}
                    {u.isActive === false && <span className="ml-2 rounded-md bg-warn/15 px-2 py-0.5 text-xs font-semibold text-warn">Disabled</span>}
                  </p>
                  <p className="text-sm text-muted">
                    {u.email}
                    {u.registrationId && <span className="tabular"> ({u.registrationId})</span>}
                  </p>
                </div>
                <Select
                  aria-label={`Role for ${u.email}`}
                  value={u.role}
                  onChange={(e) => changeRole(u, e.target.value as Role, u.office?._id ?? null)}
                >
                  {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </Select>
                {u.role === "security" ? (
                  <Select
                    aria-label={`Security office for ${u.email}`}
                    value={u.office?._id ?? ""}
                    onChange={(e) => changeRole(u, "security", e.target.value || null)}
                  >
                    <option value="">Choose office</option>
                    {offices.map((o) => (
                      <option key={o._id} value={o._id}>
                        {o.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="text-sm text-muted md:text-right">No office</span>
                )}
                {me?._id !== u._id ? (
                  <Button
                    variant="ghost"
                    className={`!min-h-9 !px-3 !py-1.5 text-sm ${u.isActive === false ? "" : "text-warn"}`}
                    onClick={() => setActive(u, u.isActive === false)}
                  >
                    {u.isActive === false ? "Enable" : "Disable"}
                  </Button>
                ) : (
                  <span className="text-sm text-muted">You</span>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
