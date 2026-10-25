"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { Button } from "./ui";

/** Ends this account's sessions on every device: for a lost phone or a shared computer. */
export function SignOutEverywhere() {
  const { user, signOut } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  return (
    <section className="panel rounded-2xl p-6 sm:p-8">
      <h2 className="text-2xl font-bold">Lost your phone or used a shared computer?</h2>
      <p className="mt-2">Sign out on every phone and computer at once. You can sign back in here with a new code.</p>
      <Button
        variant="ghost"
        className="mt-4"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await signOut(true);
          router.push("/login");
        }}
      >
        {busy ? "Signing out..." : "Sign out on all devices"}
      </Button>
    </section>
  );
}
