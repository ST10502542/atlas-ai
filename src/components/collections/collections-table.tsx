"use client";

import { PencilIcon, ShieldIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useRunAction } from "@/hooks/use-run-action";
import { deleteCollection } from "@/server/actions/collections";
import { AccessDialog, type CollectionRow, type Person } from "./access-dialog";
import { CollectionDialog } from "./collection-dialog";

type Open = { kind: "rename" | "access" | "delete"; id: string } | null;

function accessLabel(r: CollectionRow) {
  const n = r.grants.length;
  const people = `${n} member${n === 1 ? "" : "s"}`;
  if (r.membersCanView) return n ? `All members + ${people}` : "All members";
  return n ? people : "Admins only";
}

export function CollectionsTable({ rows, members }: { rows: CollectionRow[]; members: Person[] }) {
  const [open, setOpen] = useState<Open>(null);
  const { pending, run } = useRunAction();
  const target = rows.find((r) => r.id === open?.id) ?? null;
  const close = () => setOpen(null);
  const count = target?.documentCount ?? 0;

  return (
    <>
      <div className="surface overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden text-right md:table-cell">Documents</TableHead>
              <TableHead className="hidden md:table-cell">Who can view</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="max-w-40 font-medium md:max-w-80">
                  <Link href={`/documents?collection=${r.id}`} className="block truncate underline-offset-4 hover:underline focus-visible:underline" title={r.name}>
                    {r.name}
                  </Link>
                  {r.description && <p className="hidden truncate text-xs font-normal text-muted-foreground md:block">{r.description}</p>}
                  <p className="truncate text-xs font-normal text-muted-foreground md:hidden">
                    <span className="font-mono">{r.documentCount}</span> {r.documentCount === 1 ? "doc" : "docs"} · {accessLabel(r)}
                  </p>
                </TableCell>
                <TableCell className="hidden text-right font-mono text-xs tabular-nums md:table-cell">{r.documentCount}</TableCell>
                <TableCell className="hidden md:table-cell">{accessLabel(r)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  <Button variant="ghost" size="icon" aria-label={`Manage access for ${r.name}`} onClick={() => setOpen({ kind: "access", id: r.id })}>
                    <ShieldIcon />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Rename ${r.name}`} onClick={() => setOpen({ kind: "rename", id: r.id })}>
                    <PencilIcon />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${r.name}`} onClick={() => setOpen({ kind: "delete", id: r.id })}>
                    <Trash2Icon />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <CollectionDialog
        editing={open?.kind === "rename" && target ? { id: target.id, name: target.name, description: target.description } : null}
        onClose={close}
      />
      <AccessDialog row={open?.kind === "access" ? target : null} members={members} onClose={close} />
      <ConfirmDialog
        open={open?.kind === "delete" && !!target}
        onOpenChange={(o) => !o && !pending && close()}
        title="Delete this collection?"
        description={`"${target?.name}" and its ${count} ${count === 1 ? "document" : "documents"} will be removed, along with their indexed passages and stored files. They will no longer appear in answers, search or previews. This cannot be undone.`}
        confirmLabel="Delete collection"
        pending={pending}
        onConfirm={() => target && run(() => deleteCollection({ id: target.id }), { success: "Collection deleted", onOk: close })}
      />
    </>
  );
}
