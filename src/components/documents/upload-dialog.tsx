"use client";

import { UploadIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ALLOWED_EXT, checkUpload } from "@/lib/upload";

export type CollectionOption = { id: string; name: string };

const GENERIC = "Something went wrong. Please try again.";

/** Maps the route error body `{error:{message,fieldErrors}}` to a display string (409 and 400 included). */
function errorMessage(body: string): string {
  try {
    const e = (
      JSON.parse(body) as {
        error?: { message?: string; fieldErrors?: { file?: string[] } };
      }
    ).error;
    return e?.fieldErrors?.file?.[0] ?? e?.message ?? GENERIC;
  } catch {
    return GENERIC;
  }
}

export function UploadDialog({
  collections,
  defaultCollectionId,
  inEmptyState,
}: {
  collections: CollectionOption[];
  defaultCollectionId?: string;
  /** Left-align when rendered inside an EmptyState instead of the PageHeader slot. */
  inEmptyState?: boolean;
}) {
  const router = useRouter();
  const xhr = useRef<XMLHttpRequest | null>(null);
  const [open, setOpen] = useState(false);
  const [collectionId, setCollectionId] = useState(
    collections.find((c) => c.id === defaultCollectionId)?.id ?? collections[0]?.id ?? "",
  );
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string>();
  const [progress, setProgress] = useState<number | null>(null); // null = idle
  const busy = progress !== null;

  function onOpenChange(next: boolean) {
    if (!next) {
      xhr.current?.abort();
      setFile(null);
      setError(undefined);
      setProgress(null);
    }
    setOpen(next);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError("Choose a file to upload");
    const bad = checkUpload(file);
    if (bad) return setError(bad);
    setError(undefined);
    setProgress(0);
    const req = new XMLHttpRequest();
    xhr.current = req;
    req.open(
      "POST",
      `/api/documents?collectionId=${encodeURIComponent(collectionId)}`,
    );
    req.upload.onprogress = (ev) => {
      if (ev.lengthComputable)
        setProgress(Math.round((ev.loaded / ev.total) * 100));
    };
    req.onload = () => {
      if (req.status === 201) {
        toast.success(`${file.name} uploaded. Processing...`);
        onOpenChange(false);
        router.refresh();
      } else {
        setProgress(null);
        setError(errorMessage(req.responseText));
      }
    };
    req.onerror = () => {
      setProgress(null);
      setError("Upload failed. Check your connection and try again.");
    };
    const body = new FormData();
    body.append("file", file);
    req.send(body);
  }

  return (
    <div className={`flex flex-col items-start gap-1${inEmptyState ? "" : " sm:items-end"}`}>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger
          render={
            <Button
              disabled={!collections.length}
              aria-describedby={collections.length ? undefined : "upload-hint"}
            />
          }
        >
          <UploadIcon data-icon="inline-start" />
          Upload
        </DialogTrigger>
        <DialogContent>
          <form onSubmit={submit} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>Upload a document</DialogTitle>
              <DialogDescription>
                PDF, DOCX, TXT or MD, up to 25 MB. It becomes searchable once
                processing finishes.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1">
              <Label htmlFor="upload-collection">Collection</Label>
              <Select
                value={collectionId}
                onValueChange={(v) => v && setCollectionId(v)}
                items={collections.map((c) => ({ value: c.id, label: c.name }))}
                disabled={busy}
              >
                <SelectTrigger id="upload-collection" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {collections.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="upload-file">File</Label>
              <label
                htmlFor="upload-file"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (busy) return;
                  setFile(e.dataTransfer.files?.[0] ?? null);
                  setError(undefined);
                }}
                className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-input bg-muted/40 p-6 text-center text-sm focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring"
              >
                <UploadIcon className="size-4" aria-hidden />
                <span className="font-medium">
                  {file ? file.name : "Choose a file or drop it here"}
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  PDF · DOCX · TXT · MD · 25 MB
                </span>
                <Input
                  id="upload-file"
                  type="file"
                  className="sr-only"
                  accept={ALLOWED_EXT.map((x) => `.${x}`).join(",")}
                  disabled={busy}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "upload-error" : undefined}
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    setError(undefined);
                  }}
                />
              </label>
            </div>
            <div id="upload-error">
              <FormError message={error} />
            </div>
            {busy && (
              <Progress value={progress} aria-label="Upload progress">
                <span className="text-sm text-muted-foreground">
                  {progress === 100
                    ? "Processing..."
                    : `Uploading ${progress}%`}
                </span>
              </Progress>
            )}
            <DialogFooter>
              <Button type="submit" disabled={busy || !file}>
                {busy ? "Uploading..." : "Upload"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {!collections.length && (
        <p id="upload-hint" className="text-sm text-muted-foreground">
          Create a collection before uploading.
        </p>
      )}
    </div>
  );
}
