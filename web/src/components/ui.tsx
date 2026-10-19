import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "signal" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  // clay: soft, puffy main buttons
  primary: "clay bg-ink text-paper hover:bg-ink-soft",
  // brutal: the one main call-to-action on a screen
  signal: "brutal bg-signal text-[#16213e] rounded-2xl",
  // glass: secondary actions
  ghost: "glass text-ink hover:bg-card/80",
  danger: "clay bg-warn text-white hover:opacity-90",
};

const base =
  "inline-flex items-center justify-center gap-2 rounded-2xl px-6 py-3 text-[0.95rem] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-11";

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
  // neumorphic: pressed into the surface
  "neu-inset w-full rounded-2xl px-4 py-3 text-base text-ink placeholder:text-muted/70";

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
    <div role={tone === "warn" ? "alert" : "status"} className={`rounded-2xl px-4 py-3 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function Panel({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="glass rounded-[28px] p-5 sm:p-7">
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-xl font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="neu-inset rounded-3xl px-5 py-9 text-center">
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
