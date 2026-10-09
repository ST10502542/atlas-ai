import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { buttonVariants } from "@/components/ui/button";

export default function SourceNotFound() {
  return (
    <EmptyState
      title="This source is no longer available"
      description="It may have been deleted, or you may not have access to it."
      action={
        <Link href="/chat" className={buttonVariants()}>
          Back to chat
        </Link>
      }
    />
  );
}
