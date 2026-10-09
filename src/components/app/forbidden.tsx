import { EmptyState } from "@/components/app/empty-state";

export function Forbidden() {
  return <EmptyState title="You don't have access to this page." description="Ask a workspace admin if you need it." />;
}
