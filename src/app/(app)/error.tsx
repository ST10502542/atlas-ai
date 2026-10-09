"use client";

import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";

// Never print error details to the user.
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState
      title="Atlas couldn't load this page"
      description="Something went wrong on our side. Your documents are not affected."
      action={<Button onClick={reset}>Try again</Button>}
    />
  );
}
