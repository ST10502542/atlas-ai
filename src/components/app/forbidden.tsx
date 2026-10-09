import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { buttonVariants } from "@/components/ui/button";

export function Forbidden() {
  return (
    <EmptyState
      title="You don't have access to this page"
      description="Ask a workspace admin if you need it."
      action={
        <Link href="/chat" className={buttonVariants()}>
          Back to chat
        </Link>
      }
    />
  );
}
