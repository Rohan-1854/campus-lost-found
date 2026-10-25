import Link from "next/link";
import { formatDay, type PublicItem } from "@/lib/items";
import { ClaimTag } from "./ClaimTag";

/** A found item on the public board, as a claim tag with its photo. */
export function ItemCard({ item, badge, children }: { item: PublicItem; badge?: string; children?: React.ReactNode }) {
  const status = item.status === "claim_in_progress" ? "Owner visiting" : "At security";
  return (
    <Link href={`/board/${item._id}`} className="block h-full rounded-2xl transition-transform hover:-translate-y-1 focus-visible:-translate-y-1">
      <ClaimTag
        refCode={item.refCode}
        title={item.title}
        status={badge ?? status}
        tone={item.status === "claim_in_progress" ? "pending" : "custody"}
        photo={
          item.photos[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.photos[0]} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover" />
          ) : (
            <div className="grid aspect-[4/3] w-full place-items-center rounded-xl bg-[#16213e]/[0.06] px-3 text-center text-sm">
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
