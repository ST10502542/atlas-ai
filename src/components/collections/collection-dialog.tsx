"use client";

import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { FormField, FormError, useFocusFirstInvalid } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createCollection, renameCollection } from "@/server/actions/collections";

export type Editing = { id: string; name: string; description: string | null };

/** Create (no `onClose`, renders its own trigger) or rename (controlled by the table via `editing`). */
export function CollectionDialog({ editing, onClose }: { editing?: Editing | null; onClose?: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [created, setCreated] = useState(false);
  const [error, setError] = useState<string>();
  const [fieldError, setFieldError] = useState<string>();
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstInvalid(formRef, fieldError);
  const isEdit = onClose !== undefined;
  const open = isEdit ? !!editing : created;

  function close() {
    setError(undefined);
    setFieldError(undefined);
    if (onClose) onClose();
    else setCreated(false);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("collection-name") ?? "");
    const description = String(f.get("collection-description") ?? "").trim() || undefined;
    start(async () => {
      const r = editing ? await renameCollection({ id: editing.id, name, description }) : await createCollection({ name, description });
      if (!r.ok) {
        // 409 and validation errors stay inline on the name field
        if (r.error.code === "CONFLICT" || r.error.fieldErrors?.name) return setFieldError(r.error.fieldErrors?.name?.[0] ?? r.error.message);
        return setError(r.error.message);
      }
      toast.success(editing ? "Collection renamed" : "Collection created");
      close();
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setCreated(true) : close())}>
      {!isEdit && (
        <DialogTrigger render={<Button />}>
          <PlusIcon data-icon="inline-start" />
          New collection
        </DialogTrigger>
      )}
      <DialogContent>
        <form ref={formRef} key={editing?.id ?? "new"} onSubmit={submit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>{editing ? "Rename collection" : "New collection"}</DialogTitle>
            <DialogDescription>Names are unique in your workspace, ignoring capitals.</DialogDescription>
          </DialogHeader>
          <FormField id="collection-name" label="Name" defaultValue={editing?.name} maxLength={80} autoComplete="off" error={fieldError} disabled={pending} />
          <FormField id="collection-description" label="Description (optional)" defaultValue={editing?.description ?? ""} maxLength={500} autoComplete="off" disabled={pending} />
          <FormError message={error} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving..." : editing ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
