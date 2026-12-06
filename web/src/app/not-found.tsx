import { ButtonLink } from "@/components/ui";
import { AppShell } from "@/components/AppShell";

export default function NotFound() {
  return (
    <AppShell>
      <div className="mx-auto max-w-xl py-10 text-center">
        <p className="tabular font-[family-name:var(--font-display)] text-7xl font-semibold text-brand">
          404
        </p>
        <h1 className="mt-2 text-3xl font-bold">
          This page doesn&rsquo;t exist
        </h1>
        <p className="mt-2 text-muted">
          The link may be old, or the item may have been returned to its owner
          already.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/board" variant="signal">
            Browse found items
          </ButtonLink>
          <ButtonLink href="/" variant="ghost">
            Go to the home page
          </ButtonLink>
        </div>
      </div>
    </AppShell>
  );
}
