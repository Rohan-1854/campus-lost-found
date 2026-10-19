"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Office, type Role, type User } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { Input, Notice, Panel, Select, Spinner } from "@/components/ui";

type Row = Omit<User, "office"> & { office: { _id: string; name: string } | null };

const ROLE_LABELS: Record<Role, string> = {
  student: "Student",
  staff: "Staff",
  security: "Security officer",
  admin: "Admin",
};
const ADMIN_ONLY: Role[] = ["admin"];

export default function AdminUsersPage() {
  const { ready } = useRequireUser(ADMIN_ONLY);
  const [users, setUsers] = useState<Row[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);

  const load = useCallback(async (query = "") => {
    const { users } = await api<{ users: Row[] }>(`/admin/users?q=${encodeURIComponent(query)}`);
    setUsers(users);
  }, []);

  useEffect(() => {
    if (!ready) return;
    load();
    api<{ offices: Office[] }>("/campus/offices").then((r) => setOffices(r.offices));
  }, [ready, load]);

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

  if (!ready) return <Spinner />;

  return (
    <>
      <h1 className="text-4xl font-extrabold">Users and roles</h1>
      <p className="mt-1 text-muted">Everyone signs in as a student. Promote security officers and admins here.</p>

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
              <li key={u._id} className="grid gap-3 py-4 md:grid-cols-[1.5fr_1fr_1.3fr] md:items-center">
                <div>
                  <p className="font-semibold">{u.name || "Profile not completed"}</p>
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
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
