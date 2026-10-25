"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { safeNext } from "@/lib/safeNext";
import { api, type User } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, Field, Input, Notice } from "@/components/ui";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { setUser } = useSession();

  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function requestCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await api<{ message: string; devOtp?: string }>("/auth/request-otp", {
        method: "POST",
        body: { email },
      });
      setInfo(res.message);
      setDevOtp(res.devOtp ?? null);
      setStep("code");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { user } = await api<{ user: User }>("/auth/verify-otp", {
        method: "POST",
        body: { email, code },
      });
      setUser(user);
      router.push(user.profileComplete ? next : `/onboarding?next=${encodeURIComponent(next)}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-3xl font-bold">Sign in</h1>
      <p className="mt-2 text-muted">Use your college email. We&rsquo;ll send you a 6-digit code, no password needed.</p>

      {step === "email" ? (
        <form onSubmit={requestCode} className="mt-8 space-y-5">
          <Field label="College email">
            <Input
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@college.edu"
            />
          </Field>
          {error && <Notice tone="warn">{error}</Notice>}
          <Button type="submit" disabled={busy || !email} className="w-full">
            {busy ? "Sending code" : "Send code"}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-8 space-y-5">
          <Notice>{info}</Notice>
          {devOtp && (
            <Notice tone="ok">
              Development mode: your code is <strong className="tabular">{devOtp}</strong>. In production it arrives by
              email only.
            </Notice>
          )}
          <Field label="6-digit code">
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="tabular text-center text-2xl tracking-[0.5em]"
            />
          </Field>
          {error && <Notice tone="warn">{error}</Notice>}
          <Button type="submit" disabled={busy || code.length !== 6} className="w-full">
            {busy ? "Checking" : "Sign in"}
          </Button>
          <div className="flex justify-between text-sm">
            <button type="button" className="font-semibold text-muted underline" onClick={() => setStep("email")}>
              Use a different email
            </button>
            <button type="button" className="font-semibold text-muted underline" onClick={() => requestCode()}>
              Send a new code
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
