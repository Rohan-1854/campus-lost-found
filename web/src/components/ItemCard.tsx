import Link from "next/link";
import { formatDay, type PublicItem } from "@/lib/items";
import { ClaimTag } from "./ClaimTag";

/** A found item on the public board, as a claim tag with its photo. */
export function ItemCard({ item, badge, children }: { item: PublicItem; badge?: string; children?: React.ReactNode }) {
  const status = item.status === "claim_in_progress" ? "Owner visiting" : "At security";
  return (
    <Link href={`/board/${item._id}`} className="group block h-full rounded-md transition-transform duration-200 hover:-translate-y-0.5 hover:rotate-[-0.4deg] focus-visible:-translate-y-0.5">
      <ClaimTag
        fill
        refCode={item.refCode}
        title={item.title}
        status={badge ?? status}
        tone={item.status === "claim_in_progress" ? "pending" : "custody"}
        photo={
          item.photos[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.photos[0]} alt="" loading="lazy" className="aspect-[4/3] w-full rounded object-cover ring-1 ring-black/10" />
          ) : (
            <div className="grid aspect-[4/3] w-full place-items-center rounded bg-[#13213c]/[0.06] px-4 text-center text-sm">
              {item.photosHidden ? "Photo kept at the desk for privacy" : "No photo"}
            </div>
          )
        }
      >
        <p>
          {item.category?.name}
          {item.color ? `, ${item.color}` : ""}
        </p>
        <p>
          Found at {item.foundBlock?.name}
          {item.foundOn ? `, ${formatDay(item.foundOn)}` : ""}
        </p>
        {children}
      </ClaimTag>
    </Link>
  );
}
