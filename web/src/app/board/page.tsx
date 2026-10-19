import { EmptyState } from "@/components/ui";

// Filled in Phase 4: redacted public board with search and filters.
export default function BoardPage() {
  return (
    <>
      <h1 className="text-4xl font-extrabold">Found items</h1>
      <p className="mt-1 text-muted">Everything handed in to campus security, newest first.</p>
      <div className="mt-8">
        <EmptyState
          title="No items in custody right now"
          body="Items appear here as soon as a security officer logs them in. Check back later, or report what you lost."
        />
      </div>
    </>
  );
}
