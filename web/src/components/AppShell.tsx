"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { useSession } from "@/lib/session";
import type { Role } from "@/lib/api";
import { NotificationBell, Toasts } from "./Notifications";

const NAV: Record<Role | "guest", { href: string; label: string }[]> = {
  guest: [{ href: "/board", label: "Found items" }],
  student: [
    { href: "/dashboard", label: "My activity" },
    { href: "/board", label: "Found items" },
    { href: "/report", label: "I found something" },
    { href: "/lost/new", label: "I lost something" },
    { href: "/belongings", label: "My belongings" },
  ],
  staff: [
    { href: "/dashboard", label: "My activity" },
    { href: "/board", label: "Found items" },
    { href: "/report", label: "I found something" },
    { href: "/lost/new", label: "I lost something" },
    { href: "/belongings", label: "My belongings" },
  ],
  security: [
    { href: "/dashboard", label: "Desk" },
    { href: "/desk/disposal", label: "Disposal queue" },
    { href: "/board", label: "Found items" },
  ],
  admin: [
    { href: "/dashboard", label: "Overview" },
    { href: "/admin/reports", label: "Reports" },
    { href: "/admin/campus", label: "Campus setup" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/audit", label: "Audit" },
  ],
};

export function Logo() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5 font-[family-name:var(--font-brand)] text-lg font-bold">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden>
        <path d="M5 4h17l6 6v18H5z" fill="var(--signal)" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="11" cy="11" r="2.4" fill="var(--paper)" stroke="var(--ink)" strokeWidth="1.6" />
        <path d="M10 20h12M10 24h8" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span>Campus Lost &amp; Found</span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, signOut } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const links = NAV[user?.role ?? "guest"];

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-[color-mix(in_srgb,var(--card)_90%,transparent)] backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-8">
            <Logo />
            <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
              <Suspense fallback={<NavLinks links={links} pathname="" />}>
                <CurrentNavLinks links={links} />
              </Suspense>
            </nav>
          </div>
          <div className="flex items-center gap-1.5">
            {!loading && !user && (
              <Link href="/login" className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-paper">
                Sign in
              </Link>
            )}
            {user && <NotificationBell />}
            {user && <UserMenu name={user.name} role={user.role} onSignOut={async () => { await signOut(); router.push("/"); }} />}
            <button
              className="grid h-10 w-10 place-items-center rounded-full hover:bg-[var(--hover)] lg:hidden"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label="Menu"
              onClick={() => setOpen((o) => !o)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-nav" className="border-t border-line px-4 py-2 lg:hidden" aria-label="Main">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-lg px-2 py-3 font-semibold">
                {l.label}
              </Link>
            ))}
            {user && (
              <button
                onClick={async () => {
                  setOpen(false);
                  await signOut();
                  router.push("/");
                }}
                className="block w-full rounded-lg px-2 py-3 text-left font-semibold text-muted"
              >
                Sign out
              </button>
            )}
          </nav>
        )}
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      <Toasts />
      <footer className="mx-auto w-full max-w-6xl px-4 pb-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-sm text-muted">
          <p>Campus Lost &amp; Found. Items are returned only after the owner proves it&rsquo;s theirs.</p>
          <nav className="flex gap-4" aria-label="Footer">
            <Link href="/board" className="hover:text-ink">
              Found items
            </Link>
            <Link href="/privacy" className="hover:text-ink">
              Privacy and data
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

const ROLE_LABEL: Record<Role, string> = { student: "Student", staff: "Staff", security: "Security officer", admin: "Admin" };

function UserMenu({ name, role, onSignOut }: { name: string; role: Role; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <div className="relative hidden md:block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        onBlur={(e) => {
          if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setOpen(false);
        }}
        aria-expanded={open}
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-[var(--hover)]"
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-xs font-bold text-paper">{initials || "?"}</span>
        <span className="text-left leading-tight">
          <span className="block max-w-[10rem] truncate text-sm font-semibold">{name}</span>
          <span className="block text-xs text-muted">{ROLE_LABEL[role]}</span>
        </span>
      </button>
      {open && (
        <div className="panel absolute right-0 top-12 z-40 w-48 p-1.5">
          <Link href="/onboarding" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-sm hover:bg-[var(--hover)]">
            Profile
          </Link>
          <Link href="/privacy" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-sm hover:bg-[var(--hover)]">
            Privacy and data
          </Link>
          <button type="button" onClick={onSignOut} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-warn hover:bg-[var(--hover)]">
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

type NavLink = { href: string; label: string };

function CurrentNavLinks({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  return <NavLinks links={links} pathname={pathname} />;
}

function NavLinks({ links, pathname }: { links: NavLink[]; pathname: string }) {
  return (
    <>
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={pathname === l.href ? "page" : undefined}
          className="rounded-lg px-3 py-2 text-sm font-semibold text-muted hover:bg-[var(--hover)] hover:text-ink aria-[current=page]:bg-[var(--hover)] aria-[current=page]:text-ink"
        >
          {l.label}
        </Link>
      ))}
    </>
  );
}
