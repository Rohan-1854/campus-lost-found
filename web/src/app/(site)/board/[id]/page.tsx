"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api } from "@/lib/api";
import { formatDay, type PublicItem } from "@/lib/items";
import { useSession } from "@/lib/session";
import { ClaimTag } from "@/components/ClaimTag";
import { ButtonLink, Notice, Spinner, PageHeader } from "@/components/ui";
import { useLiveRefresh } from "@/lib/live";

function BoardItem() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const [item, setItem] = useState<PublicItem | null>(null);
  const [error, setError] = useState("");
  const [shown, setShown] = useState(0);

  const load = useCallback(() => {
    api<{ item: PublicItem }>(`/board/${id}`)
      .then((r) => setItem(r.item))
      .catch((e) => setError((e as Error).message));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  useLiveRefresh(["items"], load);

  if (error)
    return (
      <div className="space-y-4">
        <Notice tone="warn">{error}</Notice>
        <ButtonLink href="/board" variant="ghost">
          Back to found items
        </ButtonLink>
      </div>
    );
  if (!item) return <Spinner />;

  const visiting = item.status === "claim_in_progress";

  return (
    <>
      <PageHeader
        crumbs={[
          { href: "/", label: "Lost & Found" },
          { href: "/board", label: "Found items" },
          { label: item.refCode },
        ]}
        title={item.title}
        description={`Found at ${item.foundBlock?.name ?? "campus"}${item.foundOn ? `, ${formatDay(item.foundOn)}` : ""}. Kept at ${item.office?.name ?? "a security office"}.`}
      />
      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr] [&>*]:min-w-0">
        <div>
          {item.photos.length > 0 ? (
            <div className="glass rounded-2xl p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.photos[shown]}
                alt={item.title}
                className="aspect-[4/3] w-full rounded-2xl object-cover"
              />
              {item.photos.length > 1 && (
                <div className="mt-3 flex gap-3">
                  {item.photos.map((p, i) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setShown(i)}
                      aria-label={`Show photo ${i + 1}`}
                      aria-pressed={i === shown}
                      className={`overflow-hidden rounded-xl ${i === shown ? "ring-3 ring-[var(--signal-deep)]" : "opacity-70"}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p} alt="" className="h-16 w-16 object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="neu-inset grid aspect-[4/3] place-items-center rounded-2xl p-6 text-center text-muted">
              {item.photosHidden
                ? "Photos of ID cards and wallets are kept at the security desk, so only the real owner can describe what is on it."
                : "No photo"}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <ClaimTag
            refCode={item.refCode}
            title={item.title}
            status={visiting ? "Owner visiting" : "At security"}
            tone={visiting ? "pending" : "custody"}
          >
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt>Type</dt>
              <dd className="font-semibold text-[#16213e]">
                {item.category?.name}
              </dd>
              {item.color && (
                <>
                  <dt>Colour</dt>
                  <dd className="font-semibold text-[#16213e]">{item.color}</dd>
                </>
              )}
              {item.brand && (
                <>
                  <dt>Brand</dt>
                  <dd className="font-semibold text-[#16213e]">{item.brand}</dd>
                </>
              )}
              <dt>Found at</dt>
              <dd className="font-semibold text-[#16213e]">
                {item.foundBlock?.name}
              </dd>
              {item.foundOn && (
                <>
                  <dt>Found on</dt>
                  <dd className="font-semibold text-[#16213e]">
                    {formatDay(item.foundOn)}
                  </dd>
                </>
              )}
            </dl>
            {item.description && <p className="mt-3">{item.description}</p>}
          </ClaimTag>

          <div className="glass rounded-xl p-6">
            <h2 className="font-[family-name:var(--font-sans)] text-base !font-semibold tracking-normal text-muted">
              Collect from
            </h2>
            <p className="mt-1 font-semibold">{item.office?.name}</p>
            <p className="text-muted">{item.office?.landmark}</p>
            <p className="tabular text-sm text-muted">
              Open {item.office?.opensAt} to {item.office?.closesAt}
            </p>
          </div>

          <div className="rounded-xl border-2 border-brand bg-brand-soft p-6">
            <h2 className="text-2xl">Is this yours?</h2>
            <p className="mt-1 text-ink-soft">
              Book a time at the security office. The officer will ask you about
              details that aren&rsquo;t shown here, so only the real owner can
              collect it.
            </p>
            <ButtonLink
              href={
                user ? `/claim/${item._id}` : `/login?next=/claim/${item._id}`
              }
              className="mt-4"
            >
              This is mine, book a visit
            </ButtonLink>
          </div>
        </div>
      </div>
    </>
  );
}

export default function BoardItemPage() {
  return (
    <Suspense>
      <BoardItem />
    </Suspense>
  );
}
