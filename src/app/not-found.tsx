import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="min-h-svh bg-background p-4 md:p-8">
      <EmptyState
        title="This page doesn't exist"
        description="Check the link, or go back to your documents."
        action={
          <Link href="/chat" className={buttonVariants()}>
            Back to chat
          </Link>
        }
      />
    </main>
  );
}
