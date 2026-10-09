import type { ReactNode } from "react";

/** Left-aligned text with at most one action. No illustration. */
export function EmptyState({ title, description, action, compact }: { title: string; description: string; action?: ReactNode; compact?: boolean }) {
  return (
    <div className="max-w-prose space-y-2 py-8">
      <h2 className={compact ? "font-heading text-lg font-semibold" : "font-heading text-2xl font-medium"}>{title}</h2>
      <p className="text-base text-muted-foreground">{description}</p>
      {action && <div className="pt-4">{action}</div>}
    </div>
  );
}
