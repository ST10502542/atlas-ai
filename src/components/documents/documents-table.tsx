"use client";

import { FolderInputIcon, MoreHorizontalIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { FormError } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { deleteDocument, moveDocument, reprocessDocument } from "@/server/actions/documents";

export type DocRow = {
  id: string;
  name: string;
  sizeBytes: number;
  pageCount: number | null;
  status: "processing" | "ready" | "failed";
  failureReason: string | null;
  collectionId: string;
  collectionName: string;
  uploaderName: string;
  createdAt: number; // epoch ms (UTC)
};

type Collection = { id: string; name: string };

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
        <p className="hidden max-w-64 text-xs text-destructive md:block">
          {row.failureReason}
        </p>
      )}
    </div>
  );
}

/** Mounted with key=doc id by the parent, so the picker and error reset per open. CONFLICT shows inline. */
function MoveDialog({
  doc,
  collections,
  onClose,
  onMoved,
}: {
  doc: DocRow | null;
  collections: Collection[];
  onClose: () => void;
  onMoved: (id: string) => void;
}) {
  const [dest, setDest] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const { pending, run } = useRunAction();
  const options = collections.filter((c) => c.id !== doc?.collectionId);
  return (
    <Dialog open={!!doc} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!doc || !dest || pending) return;
            setError(undefined);
            run(() => moveDocument({ id: doc.id, collectionId: dest }), {
              success: `Moved to ${options.find((c) => c.id === dest)?.name}`,
              onOk: () => {
                onMoved(doc.id);
                onClose();
              },
              onError: (err) => {
                setError(err.message);
                return true;
              },
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Move document</DialogTitle>
            <DialogDescription>
              {`"${doc?.name}" is in ${doc?.collectionName}. Who can see it follows the collection you pick.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="move-collection">Move to</Label>
            <Select
              value={dest}
              onValueChange={(v) => {
                setDest(v);
                setError(undefined);
              }}
              items={options.map((c) => ({ value: c.id, label: c.name }))}
              disabled={pending || !options.length}
            >
              <SelectTrigger
                id="move-collection"
                className="w-full"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "move-error" : undefined}
              >
                <SelectValue placeholder={options.length ? "Choose a collection" : "No other collections"} />
              </SelectTrigger>
              <SelectContent>
                {options.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div id="move-error">
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending || !dest}>
              {pending ? "Moving..." : "Move"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const SECONDARY = "hidden md:table-cell";

export function DocumentsTable({
  rows,
  canManage,
  collections = [],
  timezone,
}: {
  rows: DocRow[];
  canManage: boolean;
  collections?: Collection[];
  timezone: string;
}) {
  const [target, setTarget] = useState<DocRow | null>(null);
  const [moving, setMoving] = useState<DocRow | null>(null);
  // Items that open a dialog skip the menu's focus return so it cannot fight the dialog's focus.
  const opensDialog = useRef(false);
  const tableRef = useRef<HTMLDivElement>(null);
  // Id of a just-deleted doc; focus moves to the table once its row is actually gone.
  const deletedId = useRef<string | null>(null);
  // Just-moved doc plus the rows it was moved from; resolved on the first refreshed rows.
  const moved = useRef<{ id: string; rows: DocRow[] } | null>(null);
  const { pending, run } = useRunAction();
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    dateStyle: "medium",
  });
  useEffect(() => {
    if (deletedId.current && !target && !rows.some((r) => r.id === deletedId.current)) {
      deletedId.current = null;
      tableRef.current?.focus();
    }
  }, [rows, target]);
  useEffect(() => {
    const m = moved.current;
    if (!m || moving || rows === m.rows) return;
    moved.current = null;
    // A collection filter drops the moved row: fall back to the table; otherwise its Actions trigger.
    const trigger = rows.some((r) => r.id === m.id)
      ? document.querySelector<HTMLElement>(`[data-doc-actions="${m.id}"]`)
      : null;
    requestAnimationFrame(() => (trigger ?? tableRef.current)?.focus());
  }, [rows, moving]);
  // Status flips to processing server-side; AutoRefresh on the page polls until ready/failed.
  const reprocess = (r: DocRow) =>
    run(() => reprocessDocument({ id: r.id }), {
      success: `Re-processing ${r.name}`,
      // The visible button may unmount or lose focus; land on the row's Actions trigger either way.
      onOk: () =>
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>(`[data-doc-actions="${r.id}"]`)?.focus(),
        ),
    });

  return (
    <>
      <div
        ref={tableRef}
        tabIndex={-1}
        aria-label="Documents"
        className="surface overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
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
                <TableCell className="max-w-36 font-medium md:max-w-64">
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
                  {r.status === "failed" && r.failureReason && (
                    <p className="text-xs font-normal text-destructive md:hidden">{r.failureReason}</p>
                  )}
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
                    <div className="flex items-center justify-end gap-1">
                      {r.status === "failed" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="max-md:size-8 max-md:px-0"
                          aria-disabled={pending || undefined}
                          aria-label={`Re-process ${r.name} in ${r.collectionName}`}
                          onClick={() => !pending && reprocess(r)}
                        >
                          <RefreshCwIcon data-icon="inline-start" />
                          <span className="max-md:sr-only">Re-process</span>
                        </Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon"
                              data-doc-actions={r.id}
                              aria-label={`Actions for ${r.name} in ${r.collectionName}`}
                            />
                          }
                        >
                          <MoreHorizontalIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          className="w-44"
                          finalFocus={() => !opensDialog.current}
                        >
                          <DropdownMenuItem
                            disabled={r.status === "processing"}
                            onClick={() => {
                              opensDialog.current = false;
                              reprocess(r);
                            }}
                          >
                            <RefreshCwIcon /> Re-process
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              opensDialog.current = true;
                              setMoving(r);
                            }}
                          >
                            <FolderInputIcon /> Move to...
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => {
                              opensDialog.current = true;
                              deletedId.current = null;
                              setTarget(r);
                            }}
                          >
                            <Trash2Icon /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <MoveDialog key={moving?.id} doc={moving} collections={collections} onClose={() => setMoving(null)}
        onMoved={(id) => (moved.current = { id, rows })}
      />
      <ConfirmDialog
        open={!!target}
        onOpenChange={(o) => !o && !pending && setTarget(null)}
        title="Delete this document?"
        description={`"${target?.name}" and its indexed passages will be removed. It will no longer appear in answers, search or previews. This cannot be undone.`}
        confirmLabel="Delete"
        pending={pending}
        finalFocus={() => !deletedId.current}
        onConfirm={() =>
          target &&
          run(() => deleteDocument({ id: target.id }), {
            success: "Document deleted",
            onOk: () => {
              deletedId.current = target.id;
              setTarget(null);
            },
          })
        }
      />
    </>
  );
}
