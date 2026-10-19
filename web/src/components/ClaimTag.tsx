import type { ReactNode } from "react";

export type TagTone = "custody" | "pending" | "returned" | "closed";

const toneStyles: Record<TagTone, string> = {
  custody: "bg-signal text-[#16213e]",
  pending: "bg-info-bg text-ink",
  returned: "bg-ok-bg text-ok",
  closed: "bg-line text-muted",
};

/** The signature card: a luggage-style claim tag with a reference code. */
export function ClaimTag({
  refCode,
  title,
  status,
  tone = "custody",
  children,
  photo,
}: {
  refCode: string;
  title: string;
  status: string;
  tone?: TagTone;
  children?: ReactNode;
  photo?: ReactNode;
}) {
  return (
    <article className="claim-tag p-4 pr-5">
      <div className="flex items-start justify-between gap-3">
        <p className="tabular text-xs font-semibold tracking-wide text-muted">{refCode}</p>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${toneStyles[tone]}`}>{status}</span>
      </div>
      {photo && <div className="mt-3">{photo}</div>}
      <h3 className="mt-2 text-lg font-bold">{title}</h3>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </article>
  );
}
