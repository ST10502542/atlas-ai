"use client";

import { PencilIcon } from "lucide-react";
import { useState } from "react";
import { AgentMark } from "@/components/chat/agent-mark";
import { Button } from "@/components/ui/button";
import { AgentEditor, type AdminAgent, type CollectionOption } from "./agent-editor";

export function AgentList({ agents, collections }: { agents: AdminAgent[]; collections: CollectionOption[] }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = agents.find((a) => a.id === editingId) ?? null;
  return (
    <>
      <ul className="grid gap-4 md:grid-cols-2">
        {agents.map((a) => {
          const n = a.collectionIds.length;
          const names = a.collectionIds.map((id) => collections.find((c) => c.id === id)?.name).filter(Boolean) as string[];
          return (
            <li key={a.id} className="surface flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <h2 className="flex min-w-0 items-center gap-2 font-heading text-lg font-semibold">
                  <AgentMark agent={a} className={a.enabled ? undefined : "opacity-60"} />
                  <span className={`truncate ${a.enabled ? "" : "opacity-60"}`}>{a.name}</span>
                </h2>
                <Button variant="outline" size="sm" onClick={() => setEditingId(a.id)} aria-label={`Edit ${a.name}`}>
                  <PencilIcon data-icon="inline-start" />
                  Edit
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">{a.description}</p>
              <p className="mt-auto flex flex-wrap gap-x-3 text-sm">
                {n > 0 && (
                  <span className="label-meta min-w-0 truncate">
                    {names.slice(0, 2).join(", ")}
                    {n > 2 ? ` +${n - 2}` : ""}
                  </span>
                )}
                <span className={`inline-flex items-center gap-1.5 ${a.enabled ? "text-success" : "text-muted-foreground"}`}>
                  <span aria-hidden className="size-1.5 rounded-full bg-current" />
                  {a.enabled ? "Enabled" : "Disabled"}
                </span>
                {n === 0 && <span className="text-muted-foreground">No collections. Nobody can pick it until one is bound.</span>}
              </p>
            </li>
          );
        })}
      </ul>
      <AgentEditor agent={editing} collections={collections} onClose={() => setEditingId(null)} />
    </>
  );
}
