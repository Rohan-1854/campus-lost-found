"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { safeNext } from "@/lib/safeNext";
import { api, type User } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useRequireUser } from "@/lib/useRequireUser";
import { Button, Field, Input, Notice, Spinner } from "@/components/ui";

function OnboardingForm() {
  const { user, ready } = useRequireUser();
  const { setUser } = useSession();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));

  const [form, setForm] = useState({ name: "", registrationId: "", phone: "", department: "", hostel: "", room: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name,
        registrationId: user.registrationId,
        phone: user.phone,
        department: user.department,
        hostel: user.hostel,
        room: user.room,
      });
    }
  }, [user]);

  if (!ready || !user) return <Spinner />;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { user } = await api<{ user: User }>("/auth/me", { method: "PATCH", body: form });
      setUser(user);
      router.push(next);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-3xl font-bold">Your details</h1>
      <p className="mt-2 text-muted">
        Security uses these to confirm who is collecting an item. We ask where to find you on campus, not your home
        address.
      </p>
      <form onSubmit={save} className="mt-8 grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Full name">
            <Input required autoComplete="name" value={form.name} onChange={set("name")} />
          </Field>
        </div>
        <Field label="Registration / employee ID">
          <Input required value={form.registrationId} onChange={set("registrationId")} />
        </Field>
        <Field label="Phone">
          <Input required type="tel" autoComplete="tel" inputMode="tel" value={form.phone} onChange={set("phone")} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Department">
            <Input required value={form.department} onChange={set("department")} placeholder="e.g. Computer Science & Engineering" />
          </Field>
        </div>
        <Field label="Hostel" hint="Leave blank if you're a day scholar">
          <Input value={form.hostel} onChange={set("hostel")} />
        </Field>
        <Field label="Room">
          <Input value={form.room} onChange={set("room")} />
        </Field>
        {error && (
          <div className="sm:col-span-2">
            <Notice tone="warn">{error}</Notice>
          </div>
        )}
        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy} className="w-full sm:w-auto">
            {busy ? "Saving" : "Save details"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense>
      <OnboardingForm />
    </Suspense>
  );
}
