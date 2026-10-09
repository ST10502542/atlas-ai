"use client";

import { UserMinusIcon } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useRunAction } from "@/hooks/use-run-action";
import { changeRole, removeMember } from "@/server/actions/members";

export type MemberRow = { userId: string; name: string; email: string; role: "owner" | "admin" | "member"; joinedAt: Date };

const ROLES = [
  { value: "admin", label: "Admin" },
  { value: "member", label: "Member" },
];

export function MembersTable({ rows, selfId, demo, timezone }: { rows: MemberRow[]; selfId: string; demo: boolean; timezone: string }) {
  const { pending, run } = useRunAction();
  const [target, setTarget] = useState<MemberRow | null>(null);
  const date = new Intl.DateTimeFormat("en-US", { timeZone: timezone, dateStyle: "medium" });

  return (
    <>
      <div className="surface overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead className="w-36">Role</TableHead>
              <TableHead className="hidden w-40 md:table-cell">Joined</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const fixed = r.role === "owner" || r.userId === selfId;
              return (
                <TableRow key={r.userId}>
                  <TableCell className="max-w-44 font-medium md:max-w-96">
                    <span className="block truncate" title={r.name}>
                      {r.name}
                      {r.userId === selfId && <span className="font-normal text-muted-foreground"> (you)</span>}
                    </span>
                    <span className="block truncate font-mono text-xs font-normal text-muted-foreground" title={r.email}>
                      {r.email}
                    </span>
                    <span className="block font-mono text-xs font-normal text-muted-foreground md:hidden">Joined {date.format(r.joinedAt)}</span>
                  </TableCell>
                  <TableCell>
                    {fixed ? (
                      <span className="capitalize">{r.role}</span>
                    ) : (
                      <Select
                        value={r.role}
                        items={ROLES}
                        disabled={pending || demo}
                        onValueChange={(v) => v && v !== r.role && run(() => changeRole({ userId: r.userId, role: v as "admin" | "member" }), { success: "Role updated" })}
                      >
                        <SelectTrigger aria-label={`Role for ${r.name}`} className="w-28">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLES.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs md:table-cell">{date.format(r.joinedAt)}</TableCell>
                  <TableCell className="text-right">
                    {!fixed && (
                      <Button variant="ghost" size="icon" disabled={demo} aria-label={`Remove ${r.name}`} onClick={() => setTarget(r)}>
                        <UserMinusIcon />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <ConfirmDialog
        open={!!target}
        onOpenChange={(o) => !o && !pending && setTarget(null)}
        title="Remove this member?"
        description={`${target?.name} loses access right away and is signed out. Invite links they created stop working. Their conversations are kept but can no longer be opened.`}
        confirmLabel="Remove member"
        pending={pending}
        onConfirm={() => target && run(() => removeMember({ userId: target.userId }), { success: "Member removed", onOk: () => setTarget(null) })}
      />
    </>
  );
}
