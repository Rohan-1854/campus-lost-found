"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { ButtonLink, Notice, Spinner } from "@/components/ui";

interface Tag {
  tagCode: string;
  title: string;
  color: string;
  brand: string;
  category: { _id: string; name: string };
}

/** What anyone sees after scanning a registered QR sticker. No owner details are shown. */
function TagPage() {
  const { code } = useParams<{ code: string }>();
  const { user, loading } = useSession();
  const [tag, setTag] = useState<Tag | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ tag: Tag }>(`/tags/code/${encodeURIComponent(code)}`)
      .then((r) => setTag(r.tag))
      .catch((e) => setError((e as Error).message));
  }, [code]);

  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!tag || loading) return <Spinner />;

  const reportHref = `/report?tag=${tag.tagCode}`;
  return (
    <div className="mx-auto max-w-xl space-y-6 text-center">
      <span className="inline-block rounded-full bg-[#f3efff] px-3 py-1 text-sm font-semibold text-[#5b21b6]">Registered item, tag {tag.tagCode}</span>
      <h1 className="text-3xl font-bold">You found someone&rsquo;s {tag.category.name.toLowerCase()}</h1>
      <p className="text-lg">
        <strong>{tag.title}</strong>
        {[tag.color, tag.brand].filter(Boolean).length ? `, ${[tag.color, tag.brand].filter(Boolean).join(", ")}` : ""}
      </p>
      <p className="text-muted">
        Report it in a minute and take it to the nearest security office. Its owner is notified the moment you submit, and it&rsquo;s
        returned only after they prove it&rsquo;s theirs.
      </p>
      <ButtonLink href={user ? reportHref : `/login?next=${encodeURIComponent(reportHref)}`} variant="signal" className="w-full sm:w-auto">
        {user ? "Report it found" : "Sign in to report it found"}
      </ButtonLink>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <TagPage />
    </Suspense>
  );
}
