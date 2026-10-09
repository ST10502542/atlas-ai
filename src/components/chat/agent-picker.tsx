"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AgentMark } from "./agent-mark";

export type AgentOption = { id: string; key: string; name: string; description: string };
const ALL = "all";

/** Compact Select for the composer. Only agents the user may use are passed in (the server hides the rest). */
export function AgentPicker({
  agents,
  value,
  onChange,
  disabled,
}: {
  agents: AgentOption[];
  value: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
}) {
  const items = [{ value: ALL, label: "All documents" }, ...agents.map((a) => ({ value: a.id, label: a.name }))];
  return (
    <div className="min-w-0">
      <label htmlFor="agent-picker" className="sr-only">
        Answer from
      </label>
      <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? null : v)} items={items} disabled={disabled}>
        <SelectTrigger id="agent-picker" size="sm" className="max-w-full">
          <SelectValue>
            {(v: string) => (
              <>
                <AgentMark agent={agents.find((a) => a.id === v)} />
                <span className="truncate">{items.find((i) => i.value === v)?.label}</span>
              </>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent side="top" align="start" alignItemWithTrigger={false} className="w-80 max-w-[calc(100vw-2rem)]">
          <SelectItem value={ALL} className="items-start py-2">
            <AgentMark className="mt-1.5" />
            <span className="min-w-0">
              <span>All documents</span>
              <span className="block text-xs whitespace-normal text-muted-foreground">Everything you can access</span>
            </span>
          </SelectItem>
          {agents.map((a) => (
            <SelectItem key={a.id} value={a.id} className="items-start py-2">
              <AgentMark agent={a} className="mt-1.5" />
              <span className="min-w-0">
                <span>{a.name}</span>
                <span className="block text-xs whitespace-normal text-muted-foreground">{a.description}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
