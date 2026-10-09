"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useRunAction } from "@/hooks/use-run-action";
import { revokeInvite } from "@/server/actions/invites";

export type InviteRow = { id: string; role: "admin" | "member"; createdAt: Date; expiresAt: Date };

export function PendingInvites({ rows, demo, timezone }: { rows: InviteRow[]; demo: boolean; timezone: string }) {
  const { pending, run } = useRunAction();
  const [target, setTarget] = useState<InviteRow | null>(null);
  const date = new Intl.DateTimeFormat("en-US", { timeZone: timezone, dateStyle: "medium" });
  const dateTime = new Intl.DateTimeFormat("en-US", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" });

  return (
    <section aria-labelledby="pending-invites" className="space-y-3">
      <h2 id="pending-invites" className="font-heading text-lg font-semibold">
        Pending invites
      </h2>
      {rows.length ? (
        <ul className="surface divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block">{r.role === "admin" ? "Admin" : "Member"} invite</span>
                <span className="block font-mono text-xs text-muted-foreground">
                  <span className="whitespace-nowrap">Created {date.format(r.createdAt)}</span> · <span className="whitespace-nowrap">expires {date.format(r.expiresAt)}</span>
                </span>
              </span>
              <Button variant="ghost" size="sm" disabled={demo} aria-label={`Revoke ${r.role} invite created ${dateTime.format(r.createdAt)}`} onClick={() => setTarget(r)}>
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No pending invites. Links are single-use and expire after 7 days.</p>
      )}
      <ConfirmDialog
        open={!!target}
        onOpenChange={(o) => !o && !pending && setTarget(null)}
        title="Revoke this invite?"
        description={target ? `The ${target.role} invite created ${dateTime.format(target.createdAt)} stops working immediately. Anyone you sent it to will see that it is invalid.` : ""}
        confirmLabel="Revoke invite"
        pending={pending}
        onConfirm={() => target && run(() => revokeInvite({ id: target.id }), { success: "Invite revoked", onOk: () => setTarget(null) })}
      />
    </section>
  );
}
