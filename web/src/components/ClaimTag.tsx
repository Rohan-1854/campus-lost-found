import type { ReactNode } from "react";

export type TagTone = "custody" | "pending" | "returned" | "closed";

const toneStyles: Record<TagTone, string> = {
  custody: "bg-[#13213c] text-[#f5c04a]",
  pending: "bg-[#dfe7f6] text-[#1f3f73]",
  returned: "bg-[#d7efe3] text-[#17643f]",
  closed: "bg-[#e6e0cf] text-[#5e5236]",
};

/**
 * Property tag: manila card with a punched hole, a perforated stub and an optional string.
 * Always light paper (like a real tag), in both light and dark mode.
 */
export function ClaimTag({
  refCode,
  title,
  status,
  tone = "custody",
  children,
  photo,
  withString = false,
  fill = false,
}: {
  refCode: string;
  title: string;
  status: string;
  tone?: TagTone;
  children?: ReactNode;
  photo?: ReactNode;
  withString?: boolean;
  /** stretch to the height of its grid cell (cards in a grid) */
  fill?: boolean;
}) {
  return (
    <div className={`relative ${fill ? "h-full" : ""}`}>
      {withString && (
        <svg
          className="pointer-events-none absolute -left-16 -top-10 h-24 w-28"
          viewBox="0 0 112 96"
          fill="none"
          aria-hidden
        >
          <path d="M4 6 C 40 10, 60 40, 86 60" stroke="#a07c3c" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M6 12 C 44 20, 62 48, 86 62" stroke="#c9a464" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      )}
      <article className={`claim-tag p-4 pr-6 ${fill ? "h-full" : ""}`}>
        <div className="flex items-start justify-between gap-3">
          <p className="tabular tag-muted whitespace-nowrap text-xs font-semibold tracking-[0.04em]">{refCode}</p>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${toneStyles[tone]}`}>{status}</span>
        </div>
        {photo && <div className="mt-3">{photo}</div>}
        <h3 className="mt-2.5 text-[1.07rem] leading-snug">{title}</h3>
        {children && <div className="tag-muted mt-1 text-sm">{children}</div>}
      </article>
    </div>
  );
}
