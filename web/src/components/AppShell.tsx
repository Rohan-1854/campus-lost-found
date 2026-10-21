"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { useSession } from "@/lib/session";
import type { Role } from "@/lib/api";

const NAV: Record<Role | "guest", { href: string; label: string }[]> = {
  guest: [{ href: "/board", label: "Found items" }],
  student: [
    { href: "/dashboard", label: "My activity" },
    { href: "/board", label: "Found items" },
    { href: "/report", label: "I found something" },
    { href: "/lost/new", label: "I lost something" },
  ],
  staff: [
    { href: "/dashboard", label: "My activity" },
    { href: "/board", label: "Found items" },
    { href: "/report", label: "I found something" },
    { href: "/lost/new", label: "I lost something" },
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
    { href: "/board", label: "Found items" },
  ],
};

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 font-display text-lg font-bold">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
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
    <div className="min-h-dvh">
      <div className="backdrop" aria-hidden>
        <span />
        <span />
        <span />
        <span />
      </div>
      {/* Liquid glass: floating navigation */}
      <header className="sticky top-3 z-20 px-3 sm:top-4 sm:px-6">
        <div className="liquid mx-auto flex max-w-6xl items-center justify-between gap-4 rounded-[26px] px-4 py-2.5 sm:px-5">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            <Suspense fallback={<NavLinks links={links} pathname="" />}>
              <CurrentNavLinks links={links} />
            </Suspense>
          </nav>
          <div className="flex items-center gap-2">
            {!loading && !user && (
              <Link href="/login" className="clay rounded-full bg-ink px-5 py-2 text-sm font-semibold text-paper">
                Sign in
              </Link>
            )}
            {user && (
              <button
                onClick={async () => {
                  await signOut();
                  router.push("/");
                }}
                className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-muted hover:text-ink md:block"
              >
                Sign out
              </button>
            )}
            <button
              className="glass rounded-full px-4 py-2 text-sm font-semibold md:hidden"
              aria-expanded={open}
              aria-controls="mobile-nav"
              onClick={() => setOpen((o) => !o)}
            >
              Menu
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-nav" className="liquid mx-auto mt-2 max-w-6xl rounded-[22px] px-4 py-2 md:hidden" aria-label="Main">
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
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">{children}</main>
      <footer className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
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
          className="rounded-full px-4 py-2 text-sm font-semibold text-muted hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper"
        >
          {l.label}
        </Link>
      ))}
    </>
  );
}
