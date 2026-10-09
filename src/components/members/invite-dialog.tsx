"use client";

import { CheckIcon, CopyIcon, PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createInvite } from "@/server/actions/invites";

const ROLES = [
  { value: "member", label: "Member" },
  { value: "admin", label: "Admin" },
];

/** The action returns a relative path; the absolute link lives only in this component's state (shown once). */
export function InviteDialog({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState("member");
  const [link, setLink] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();

  function onOpenChange(o: boolean) {
    setOpen(o);
    if (!o) {
      setLink(undefined);
      setError(undefined);
      setCopied(false);
      setRole("member");
    }
  }

  function create() {
    setError(undefined);
    start(async () => {
      const r = await createInvite({ role: role as "admin" | "member" });
      if (!r.ok) return setError(r.error.message);
      setLink(`${window.location.origin}${r.data.url}`);
      router.refresh();
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link!);
      setCopied(true);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy. Select the link and copy it manually.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button disabled={disabled} />}>
        <PlusIcon data-icon="inline-start" />
        Invite
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite someone</DialogTitle>
          <DialogDescription>
            {link ? `Copy this ${role === "admin" ? "admin" : "member"} link now. It is shown once and expires in 7 days.` : "Create a single-use link. Anyone who opens it can join with the role you pick."}
          </DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="space-y-2">
            <Label htmlFor="invite-link">Invite link</Label>
            <div className="flex gap-2">
              <Input id="invite-link" readOnly value={link} className="h-10 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
              <Button onClick={copy} className="h-10" autoFocus>
                {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="invite-role">Role</Label>
            <Select value={role} onValueChange={(v) => v && setRole(v)} items={ROLES} disabled={pending}>
              <SelectTrigger id="invite-role" className="w-full">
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
            <p className="text-sm text-muted-foreground">Admins manage documents, collections and members. Members only ask questions.</p>
          </div>
        )}
        <FormError message={error} />
        <DialogFooter>
          {link ? (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          ) : (
            <Button onClick={create} disabled={pending}>
              {pending ? "Creating..." : "Create link"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
