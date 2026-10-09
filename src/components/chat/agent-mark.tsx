import { LibraryIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Full class names so Tailwind can see them. Colours are the agent tokens from globals.css.
const DOT = { hr: "bg-agent-hr", legal: "bg-agent-legal", support: "bg-agent-support", technical: "bg-agent-technical" } as const;

/** Prefer the preset key (survives renames); fall back to the name when no key is at hand. */
function toneOf(agent: { key?: string; name?: string | null }): keyof typeof DOT | undefined {
  const k = (agent.key ?? agent.name ?? "").toLowerCase();
  return (Object.keys(DOT) as (keyof typeof DOT)[]).find((t) => k === t || k.startsWith(t));
}

/** 8px agent dot; no agent (All documents) gets the library icon. */
export function AgentMark({ agent, className }: { agent?: { key?: string; name?: string | null } | null; className?: string }) {
  if (!agent) return <LibraryIcon className={cn("size-3.5 shrink-0", className)} aria-hidden />;
  const t = toneOf(agent);
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", t ? DOT[t] : "bg-foreground", className)} />;
}

/** Printed-tag badge: square corners, dot + name. */
export function AgentBadge({ name, agentKey }: { name: string | null; agentKey?: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-sm bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">
      <AgentMark agent={name ? { key: agentKey, name } : null} />
      <span className="truncate">{name ?? "All documents"}</span>
    </span>
  );
}
