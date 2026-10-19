"use client";

import { useRequireUser } from "@/lib/useRequireUser";
import { EmptyState, Spinner } from "@/components/ui";

// Filled in Phase 2: found-item form with camera, block picker and route to security.
export default function ReportPage() {
  const { ready } = useRequireUser();
  if (!ready) return <Spinner />;
  return (
    <>
      <h1 className="text-4xl font-extrabold">Report a found item</h1>
      <div className="mt-8">
        <EmptyState title="Coming in the next build" body="The photo, location and hidden-details form is built in Phase 2." />
      </div>
    </>
  );
}
