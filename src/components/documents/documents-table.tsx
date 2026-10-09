"use client";

import { Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useRunAction } from "@/hooks/use-run-action";
import { formatBytes } from "@/lib/upload";
import { deleteDocument } from "@/server/actions/documents";

export type DocRow = {
  id: string;
  name: string;
  sizeBytes: number;
  pageCount: number | null;
  status: "processing" | "ready" | "failed";
  failureReason: string | null;
  collectionName: string;
  uploaderName: string;
  createdAt: number; // epoch ms (UTC)
};

const STATUS = {
  ready: { label: "Ready", text: "text-success", dot: "bg-success" },
  processing: {
    label: "Processing",
    text: "text-muted-foreground",
    dot: "bg-muted-foreground motion-safe:animate-pulse",
  },
  failed: { label: "Failed", text: "text-destructive", dot: "bg-destructive" },
} as const;

function Status({ row }: { row: DocRow }) {
  const s = STATUS[row.status];
  return (
    <div className="space-y-1">
      <span className={`inline-flex items-center gap-1.5 text-xs ${s.text}`}>
        <span className={`size-2 rounded-full ${s.dot}`} aria-hidden />
        {s.label}
      </span>
      {row.status === "failed" && row.failureReason && (
        <p className="max-w-40 text-xs text-destructive md:max-w-64">
          {row.failureReason}
        </p>
      )}
    </div>
  );
}

const SECONDARY = "hidden md:table-cell";

export function DocumentsTable({
  rows,
  canManage,
  timezone,
}: {
  rows: DocRow[];
  canManage: boolean;
  timezone: string;
}) {
  const [target, setTarget] = useState<DocRow | null>(null);
  const { pending, run } = useRunAction();
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    dateStyle: "medium",
  });

  return (
    <>
      <div className="surface overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className={SECONDARY}>Collection</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className={`${SECONDARY} text-right`}>Size</TableHead>
              <TableHead className={`${SECONDARY} text-right`}>Pages</TableHead>
              <TableHead className={SECONDARY}>Uploaded by</TableHead>
              <TableHead className={SECONDARY}>Date</TableHead>
              {canManage && (
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="max-w-40 font-medium md:max-w-64">
                  <Link
                    href={`/documents/${r.id}`}
                    className="block truncate underline-offset-4 hover:underline focus-visible:underline"
                    title={r.name}
                  >
                    {r.name}
                  </Link>
                  <p className="truncate text-xs font-normal text-muted-foreground md:hidden">
                    {r.collectionName} · {formatBytes(r.sizeBytes)}
                  </p>
                </TableCell>
                <TableCell className={SECONDARY}>{r.collectionName}</TableCell>
                <TableCell>
                  <Status row={r} />
                </TableCell>
                <TableCell
                  className={`${SECONDARY} text-right font-mono text-xs tabular-nums`}
                >
                  {formatBytes(r.sizeBytes)}
                </TableCell>
                <TableCell
                  className={`${SECONDARY} text-right font-mono text-xs tabular-nums`}
                >
                  {r.pageCount ?? "-"}
                </TableCell>
                <TableCell className={SECONDARY}>{r.uploaderName}</TableCell>
                <TableCell className={`${SECONDARY} font-mono text-xs`}>
                  {date.format(r.createdAt)}
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${r.name}`}
                      onClick={() => setTarget(r)}
                    >
                      <Trash2Icon />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ConfirmDialog
        open={!!target}
        onOpenChange={(o) => !o && !pending && setTarget(null)}
        title="Delete this document?"
        description={`"${target?.name}" and its indexed passages will be removed. It will no longer appear in answers, search or previews. This cannot be undone.`}
        confirmLabel="Delete"
        pending={pending}
        onConfirm={() =>
          target &&
          run(() => deleteDocument({ id: target.id }), {
            success: "Document deleted",
            onOk: () => setTarget(null),
          })
        }
      />
    </>
  );
}
