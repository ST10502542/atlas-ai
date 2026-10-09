import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { buttonVariants } from "@/components/ui/button";

export default function AppNotFound() {
  return (
    <EmptyState
      title="This page doesn't exist"
      description="It may have moved, or you may not have access to it."
      action={
        <Link href="/chat" className={buttonVariants()}>
          Back to chat
        </Link>
      }
    />
  );
}
