"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError, useFocusFirstInvalid } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { updateAgent } from "@/server/actions/agents";

export type AdminAgent = {
  id: string;
  key: string;
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
  collectionIds: string[];
};
export type CollectionOption = { id: string; name: string };

// Mirrors the server caps (services/agents.ts) so errors show before the round trip; the server stays the authority.
const LIMITS = { name: 60, description: 200, instructions: 1000 } as const;
type Field = keyof typeof LIMITS;
const LABEL: Record<Field, string> = { name: "Name", description: "Description", instructions: "Instructions" };

function validate(v: Record<Field, string>): Partial<Record<Field, string>> {
  const out: Partial<Record<Field, string>> = {};
  for (const f of Object.keys(LIMITS) as Field[]) {
    const n = v[f].trim().length;
    if (n === 0) out[f] = `${LABEL[f]} is required`;
    else if (n > LIMITS[f]) out[f] = `${LABEL[f]} must be at most ${LIMITS[f]} characters`;
  }
  return out;
}

function CountedField({
  id,
  field,
  value,
  error,
  onChange,
  disabled,
  hint,
}: {
  id: string;
  field: Field;
  value: string;
  error?: string;
  onChange: (v: string) => void;
  disabled: boolean;
  hint?: string;
}) {
  const len = value.trim().length;
  const describedBy = [hint && `${id}-hint`, `${id}-count`, error && `${id}-error`].filter(Boolean).join(" ");
  const props = {
    id,
    name: id,
    value,
    disabled,
    autoComplete: "off",
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  } as const;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>{LABEL[field]}</Label>
        <span id={`${id}-count`} className={`font-mono text-xs ${len > LIMITS[field] ? "text-destructive" : "text-muted-foreground"}`}>
          {len} / {LIMITS[field]}
        </span>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {field === "instructions" ? <Textarea {...props} rows={6} className="min-h-32 max-h-80 [overflow-wrap:anywhere]" /> : <Input {...props} className="h-10" />}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function AgentEditor({ agent, collections, onClose }: { agent: AdminAgent | null; collections: CollectionOption[]; onClose: () => void }) {
  return (
    <Dialog open={!!agent} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-lg">
        {agent && <EditorForm key={agent.id} agent={agent} collections={collections} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function EditorForm({ agent, collections, onClose }: { agent: AdminAgent; collections: CollectionOption[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Record<Field, string>>({ name: agent.name, description: agent.description, instructions: agent.instructions });
  const [enabled, setEnabled] = useState(agent.enabled);
  const [picked, setPicked] = useState(new Set(agent.collectionIds));
  const [errors, setErrors] = useState<Partial<Record<Field | "collectionIds", string>>>({});
  const [formError, setFormError] = useState<string>();
  useFocusFirstInvalid(formRef, errors);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const local = validate(values);
    setFormError(undefined);
    if (Object.keys(local).length) return setErrors(local);
    setErrors({});
    start(async () => {
      const r = await updateAgent({ id: agent.id, ...values, enabled, collectionIds: [...picked] });
      if (r.ok) {
        toast.success("Agent saved");
        router.refresh();
        return onClose();
      }
      const mapped = Object.fromEntries(
        Object.entries(r.error.fieldErrors ?? {})
          .filter(([k]) => k in LIMITS || k === "collectionIds")
          .map(([k, v]) => [k, v[0]]),
      );
      if (Object.keys(mapped).length) setErrors(mapped);
      else setFormError(r.error.message);
    });
  }

  const toggle = (id: string, on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="min-w-0 space-y-5">
      <DialogHeader>
        <DialogTitle>Edit {agent.name}</DialogTitle>
        <DialogDescription>Changes apply to the next question anyone asks.</DialogDescription>
      </DialogHeader>
      <CountedField id="agent-name" field="name" value={values.name} error={errors.name} disabled={pending} onChange={(v) => setValues({ ...values, name: v })} />
      <CountedField id="agent-description" field="description" value={values.description} error={errors.description} disabled={pending} onChange={(v) => setValues({ ...values, description: v })} />
      <CountedField
        id="agent-instructions"
        field="instructions"
        value={values.instructions}
        error={errors.instructions}
        disabled={pending}
        hint="Sets tone and wording only. It cannot add collections or change the citation rules."
        onChange={(v) => setValues({ ...values, instructions: v })}
      />
      <fieldset className="space-y-2" aria-describedby={errors.collectionIds ? "agent-collections-error" : undefined}>
        <legend className="text-sm font-medium">Collections</legend>
        <p className="text-sm text-muted-foreground">The agent searches only these, and only the ones each person can already see.</p>
        {collections.length === 0 ? (
          <p className="text-sm text-muted-foreground">No collections yet. Create one under Collections first.</p>
        ) : (
          <ul className="surface divide-y">
            {collections.map((c, i) => (
              <li key={c.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={picked.has(c.id)}
                    disabled={pending}
                    aria-invalid={i === 0 && errors.collectionIds ? true : undefined}
                    onChange={(e) => toggle(c.id, e.target.checked)}
                  />
                  {c.name}
                </label>
              </li>
            ))}
          </ul>
        )}
        {errors.collectionIds && (
          <p id="agent-collections-error" role="alert" className="text-sm text-destructive">
            {errors.collectionIds}
          </p>
        )}
      </fieldset>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-0.5">
          <Label htmlFor="agent-enabled">Enabled</Label>
          <p id="agent-enabled-hint" className="text-sm text-muted-foreground">
            Turned off, the agent disappears from the chat picker and open chats with it can&apos;t continue.
          </p>
        </div>
        <Switch id="agent-enabled" className="mt-1" checked={enabled} disabled={pending} onCheckedChange={setEnabled} aria-describedby="agent-enabled-hint" />
      </div>
      <FormError message={formError} />
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}
