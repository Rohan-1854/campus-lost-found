"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { useSession } from "@/lib/session";
import type { Role } from "@/lib/api";
import { site, serviceLine } from "@/lib/site";
import { NotificationBell, Toasts } from "./Notifications";
import { LanguageSwitch } from "@/lib/i18n";

type NavLink = { href: string; label: string };

const MEMBER: NavLink[] = [
  { href: "/dashboard", label: "My activity" },
  { href: "/board", label: "Found items" },
  { href: "/report", label: "I found something" },
  { href: "/lost/new", label: "I lost something" },
  { href: "/belongings", label: "My belongings" },
];

const NAV: Record<Role | "guest", NavLink[]> = {
  guest: [
    { href: "/board", label: "Found items" },
    { href: "/report", label: "I found something" },
    { href: "/lost/new", label: "I lost something" },
    { href: "/#how", label: "How it works" },
    { href: "/#collect", label: "Collection points" },
  ],
  student: MEMBER,
  staff: MEMBER,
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

/** The mark: a property tag on its string, in the brand colour. */
export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="shrink-0">
      <rect x="0" y="0" width="40" height="40" rx="9" fill="var(--brand)" />
      <path d="M13 9h10l6 6v16H13z" fill="var(--tag-paper)" />
      <circle cx="18" cy="15" r="2.2" fill="var(--brand)" />
      <path d="M17 22h8M17 26h5" stroke="var(--tag-ink)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18 15C14 13 11 9.5 10 6" stroke="var(--tag-paper)" strokeWidth="1.4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-3">
      <Mark />
      <span className="min-w-0 leading-tight">
        <span className="block font-[family-name:var(--font-display)] text-[1.22rem] font-semibold tracking-[-0.01em]">Lost &amp; Found</span>
        <span className="block truncate text-xs text-muted">{serviceLine}</span>
      </span>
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
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
        Skip to content
      </a>

      {/* Utility strip: ties the section to the college website */}
      <div className="bg-ink text-[13px] text-paper dark:bg-[#0a101c] dark:text-ink">
        <div className="mx-auto flex h-9 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          {site.collegeUrl ? (
            <a href={site.collegeUrl} className="flex min-w-0 items-center gap-1.5 opacity-90 hover:underline hover:opacity-100">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M15 6l-6 6 6 6" />
              </svg>
              <span className="truncate">{site.collegeName ? `${site.collegeName} website` : "College website"}</span>
            </a>
          ) : (
            <span className="truncate opacity-90">Bring your college ID card when you collect an item</span>
          )}
          <div className="flex shrink-0 items-center gap-5">
            <nav aria-label="Help" className="hidden items-center gap-5 opacity-90 sm:flex">
              <Link href="/#collect" className="hover:underline">
                Collection points and hours
              </Link>
              <Link href="/#how" className="hover:underline">
                How it works
              </Link>
              <Link href="/privacy" className="hover:underline">
                Privacy
              </Link>
            </nav>
            <LanguageSwitch />
          </div>
        </div>
      </div>

      <header className="sticky top-0 z-30 border-b border-line bg-[color-mix(in_srgb,var(--card)_94%,transparent)] backdrop-blur-md">
        <div className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between gap-6 px-4 sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Main">
            <Suspense fallback={<NavLinks links={links} pathname="" />}>
              <CurrentNavLinks links={links} />
            </Suspense>
          </nav>
          <div className="flex shrink-0 items-center gap-1.5">
            {!loading && !user && (
              <Link href="/login" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-brand-ink hover:bg-[color-mix(in_srgb,var(--brand)_86%,black)]">
                Sign in
              </Link>
            )}
            {user && <NotificationBell />}
            {user && (
              <UserMenu
                name={user.name}
                role={user.role}
                onSignOut={async () => {
                  await signOut();
                  router.push("/");
                }}
              />
            )}
            <button
              className="grid h-10 w-10 place-items-center rounded-lg hover:bg-[var(--hover)] xl:hidden"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label="Menu"
              onClick={() => setOpen((o) => !o)}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-nav" className="border-t border-line bg-card px-4 pb-3 pt-1 xl:hidden" aria-label="Main">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="flex items-center justify-between border-b border-line py-3.5 font-semibold last:border-0">
                {l.label}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted" aria-hidden>
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </Link>
            ))}
            {user && (
              <>
                <Link href="/onboarding" onClick={() => setOpen(false)} className="block border-t border-line py-3.5 font-semibold">
                  Profile
                </Link>
                <button
                  onClick={async () => {
                    await signOut();
                    router.push("/");
                  }}
                  className="block w-full py-3.5 text-left font-semibold text-warn"
                >
                  Sign out
                </button>
              </>
            )}
          </nav>
        )}
      </header>

      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </main>
      <Toasts />
      <Footer />
    </div>
  );
}

function Footer() {
  return (
    <footer className="mt-16 bg-ink text-paper dark:bg-[#0a101c] dark:text-ink">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <p className="font-[family-name:var(--font-display)] text-2xl font-semibold">Lost &amp; Found</p>
          <p className="mt-3 max-w-xs text-sm opacity-75">
            Found items are kept by campus security and returned only to the person who can prove they own them.
          </p>
        </div>
        <FooterCol
          title="Services"
          links={[
            ["/board", "Browse found items"],
            ["/report", "Report something you found"],
            ["/lost/new", "Report something you lost"],
            ["/belongings", "QR stickers for your things"],
          ]}
        />
        <FooterCol
          title="Help"
          links={[
            ["/#collect", "Collection points and hours"],
            ["/#how", "How it works"],
            ["/privacy", "Privacy and your data"],
          ]}
        />
        <div>
          <p className="text-sm font-semibold">Contact</p>
          <ul className="mt-3 space-y-2 text-sm opacity-75">
            <li>Any campus security office</li>
            {site.helpEmail && (
              <li>
                <a href={`mailto:${site.helpEmail}`} className="hover:underline">
                  {site.helpEmail}
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 dark:border-black/20">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs opacity-70 sm:px-6">
          <p>{serviceLine}</p>
          {site.collegeUrl && (
            <a href={site.collegeUrl} className="hover:underline">
              {site.collegeName ? `${site.collegeName} website` : "College website"}
            </a>
          )}
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="text-sm font-semibold">{title}</p>
      <ul className="mt-3 space-y-2 text-sm">
        {links.map(([href, label]) => (
          <li key={href}>
            <Link href={href} className="opacity-75 hover:underline hover:opacity-100">
              {label}
            </Link>
          </li>
        ))}
      </ul>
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
        className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2.5 hover:bg-[var(--hover)]"
      >
        <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">{initials || "?"}</span>
        <span className="text-left leading-tight">
          <span className="block max-w-[9rem] truncate text-sm font-semibold">{name}</span>
          <span className="block text-xs text-muted">{ROLE_LABEL[role]}</span>
        </span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="panel absolute right-0 top-12 z-40 w-52 p-1.5">
          <Link href="/onboarding" onClick={() => setOpen(false)} className="block rounded-md px-3 py-2 text-sm hover:bg-[var(--hover)]">
            Profile
          </Link>
          <Link href="/privacy" onClick={() => setOpen(false)} className="block rounded-md px-3 py-2 text-sm hover:bg-[var(--hover)]">
            Privacy and data
          </Link>
          <button type="button" onClick={onSignOut} className="block w-full rounded-md px-3 py-2 text-left text-sm text-warn hover:bg-[var(--hover)]">
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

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
          className="relative rounded-md px-3 py-2 text-[0.92rem] font-semibold text-ink-soft hover:bg-[var(--hover)] hover:text-ink aria-[current=page]:text-brand aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-3 aria-[current=page]:after:-bottom-[13px] aria-[current=page]:after:h-[3px] aria-[current=page]:after:rounded-full aria-[current=page]:after:bg-brand"
        >
          {l.label}
        </Link>
      ))}
    </>
  );
}
