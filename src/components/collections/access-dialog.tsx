"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useRunAction } from "@/hooks/use-run-action";
import { grantCollection, revokeCollection, setMembersCanView } from "@/server/actions/collections";

export type Person = { userId: string; name: string; email: string };
export type CollectionRow = {
  id: string;
  name: string;
  description: string | null;
  membersCanView: boolean;
  documentCount: number;
  grants: Person[];
};

/** Reads the live row from props each render, so router.refresh() updates the open dialog. */
export function AccessDialog({ row, members, onClose }: { row: CollectionRow | null; members: Person[]; onClose: () => void }) {
  const { pending, run } = useRunAction();
  const [pick, setPick] = useState("");
  const pickerRef = useRef<HTMLButtonElement>(null);
  const granted = new Set(row?.grants.map((g) => g.userId));
  const available = members.filter((m) => !granted.has(m.userId));

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      {/* Never open on the access switch: one stray Space would change who can view. */}
      <DialogContent initialFocus={available.length ? pickerRef : false}>
        {row && (
          <div className="space-y-5">
            <DialogHeader>
              <DialogTitle>Access to {row.name}</DialogTitle>
              <DialogDescription>Owners and admins always have access. Choose who else can view this collection.</DialogDescription>
            </DialogHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor="members-can-view">All members can view</Label>
                <p id="members-can-view-hint" className="text-sm text-muted-foreground">
                  Every member sees its documents and answers.
                </p>
              </div>
              <Switch
                id="members-can-view"
                className="mt-1"
                checked={row.membersCanView}
                disabled={pending}
                onCheckedChange={(v) => run(() => setMembersCanView({ id: row.id, value: v }), { success: "Access updated" })}
                aria-describedby="members-can-view-hint"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="grant-member">Individual members</Label>
              {members.length === 0 ? (
                <p className="text-sm text-muted-foreground">No members to grant yet. Invite people from Members.</p>
              ) : (
                <div className="flex gap-2">
                  <Select value={pick} onValueChange={(v) => setPick(v ?? "")} items={available.map((m) => ({ value: m.userId, label: m.name }))} disabled={pending || !available.length}>
                    <SelectTrigger ref={pickerRef} id="grant-member" className="w-full">
                      <SelectValue placeholder={available.length ? "Choose a member" : "Every member already has access"} />
                    </SelectTrigger>
                    <SelectContent>
                      {available.map((m) => (
                        <SelectItem key={m.userId} value={m.userId}>
                          <span className="block truncate">{m.name}</span>
                          <span className="block truncate font-mono text-xs text-muted-foreground">{m.email}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button disabled={pending || !pick} onClick={() => run(() => grantCollection({ id: row.id, userId: pick }), { success: "Access granted", onOk: () => setPick("") })}>
                    Grant
                  </Button>
                </div>
              )}
              {row.grants.length ? (
                <ul className="surface divide-y divide-border">
                  {row.grants.map((g) => (
                    <li key={g.userId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate">{g.name}</span>
                        <span className="block truncate font-mono text-xs text-muted-foreground">{g.email}</span>
                      </span>
                      <Button variant="ghost" size="sm" disabled={pending} aria-label={`Revoke access for ${g.name}`} onClick={() => run(() => revokeCollection({ id: row.id, userId: g.userId }), { success: "Access revoked" })}>
                        Revoke
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No individual grants.</p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
