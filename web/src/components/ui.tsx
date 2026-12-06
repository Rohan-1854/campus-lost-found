import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "signal" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-brand text-brand-ink hover:bg-[color-mix(in_srgb,var(--brand)_86%,black)]",
  signal: "bg-signal text-[#13213c] hover:bg-[color-mix(in_srgb,var(--signal)_88%,white)]",
  ghost: "bg-card text-ink border border-line-strong hover:bg-paper",
  danger: "bg-warn text-white hover:opacity-90",
};

const base =
  "inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-[0.95rem] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-11";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-sm text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-sm font-medium text-warn">{error}</span>}
    </label>
  );
}

export const inputClass =
  "neu-inset w-full rounded-lg px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={`${inputClass} ${props.className ?? ""}`} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={`${inputClass} ${props.className ?? ""}`} />;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "ok" | "warn"; children: ReactNode }) {
  const tones = {
    info: "bg-info-bg text-ink",
    ok: "bg-ok-bg text-ok",
    warn: "bg-warn-bg text-warn",
  };
  return (
    <div role={tone === "warn" ? "alert" : "status"} className={`rounded-lg px-4 py-3 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function Panel({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="glass rounded-xl p-5 sm:p-6">
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="font-[family-name:var(--font-sans)] text-lg !font-semibold tracking-normal">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-5 py-9 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-10 text-muted" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-ink" />
      {label}
    </div>
  );
}

export function Textarea(props: ComponentProps<"textarea">) {
  return <textarea rows={3} {...props} className={`${inputClass} resize-y ${props.className ?? ""}`} />;
}

export interface Crumb {
  href?: string;
  label: string;
}

/**
 * The band at the top of every page: where you are, the page title, one line on what it's for,
 * and the page's main actions. Same on every page so the site reads as one section of the
 * college website.
 */
export function PageHeader({
  crumbs = [],
  title,
  description,
  actions,
  children,
}: {
  crumbs?: Crumb[];
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-8 border-b border-line pb-6 sm:mb-10">
      {crumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="mb-3">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
            {crumbs.map((c, i) => (
              <li key={i} className="flex items-center gap-1.5">
                {i > 0 && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                )}
                {c.href ? (
                  <Link href={c.href} className="hover:text-ink hover:underline">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="text-ink">
                    {c.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 max-w-3xl">
          <h1 className="text-[2rem] sm:text-[2.6rem]">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-[1.05rem] text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

/** Small coloured status label. */
export function Pill({ tone = "neutral", children }: { tone?: "neutral" | "brand" | "signal" | "ok" | "warn"; children: ReactNode }) {
  const tones = {
    neutral: "bg-paper text-muted border border-line",
    brand: "bg-brand-soft text-brand",
    signal: "bg-[color-mix(in_srgb,var(--signal)_22%,var(--card))] text-[color-mix(in_srgb,var(--signal-deep)_80%,var(--ink))]",
    ok: "bg-ok-bg text-ok",
    warn: "bg-warn-bg text-warn",
  };
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}
