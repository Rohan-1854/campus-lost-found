"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "./session";
import type { Role } from "./api";

/**
 * Redirects to sign-in when signed out, to onboarding when the profile is incomplete,
 * and to the dashboard when the user's role isn't allowed here.
 */
export function useRequireUser(roles?: Role[]) {
  const { user, loading } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    } else if (!user.profileComplete && pathname !== "/onboarding") {
      router.replace(`/onboarding?next=${encodeURIComponent(pathname)}`);
    } else if (roles && !roles.includes(user.role)) {
      router.replace("/dashboard");
    }
  }, [user, loading, router, pathname, roles]);

  const allowed = !!user && (!roles || roles.includes(user.role));
  return { user, ready: !loading && allowed };
}
