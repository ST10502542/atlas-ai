"use client";

import { Loader2Icon } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { FormError, FormField, useFocusFirstInvalid } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/server/action";
import { acceptInvite, acceptInviteWithPassword } from "@/server/actions/invites";

type State = { result: ActionResult<unknown> | null; values: Record<string, string>; n: number };

// Re-seed field values after a failed submit (React resets uncontrolled forms); never the password.
async function submit(prev: State, formData: FormData): Promise<State> {
  const values = Object.fromEntries(["name", "email"].map((k) => [k, String(formData.get(k) ?? "")]));
  const existing = formData.get("mode") === "existing";
  return { result: await (existing ? acceptInviteWithPassword : acceptInvite)(null, formData), values, n: prev.n + 1 };
}

/** `userName` set means a signed-in user without a workspace: one-click join, no fields. */
export function AcceptInviteForm({ token, workspaceName, role, userName }: { token: string; workspaceName: string; role: string; userName?: string }) {
  const [state, action, pending] = useActionState(submit, { result: null, values: {}, n: 0 });
  const [existing, setExisting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstInvalid(formRef, state);
  const error = state.result && !state.result.ok ? state.result.error : undefined;
  const fe = error?.fieldErrors ?? {};
  const hasAccount = error?.code === "CONFLICT" && error.message.includes("already has an account");
  const emailError = fe.email?.[0] ?? (hasAccount && !existing ? error.message : undefined);
  const formError = error && !error.fieldErrors && !(hasAccount && !existing) ? error.message : undefined;

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl leading-tight font-medium">Join {workspaceName}</h1>
        <p className="text-sm text-muted-foreground">
          {userName ? `You are signed in as ${userName}. ` : ""}You are invited as {role === "admin" ? "an admin" : "a member"}.
        </p>
      </div>
      <form ref={formRef} action={action} className="space-y-4" noValidate>
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="mode" value={existing ? "existing" : "new"} />
        {!userName && (
          <div role="group" aria-label="Account" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            {[
              { v: false, label: "New to Atlas" },
              { v: true, label: "I have an account" },
            ].map((o) => (
              <Button key={o.label} type="button" size="sm" variant="ghost" className={existing === o.v ? "bg-background text-foreground shadow-card hover:bg-background" : "text-muted-foreground"} aria-pressed={existing === o.v} onClick={() => setExisting(o.v)}>
                {o.label}
              </Button>
            ))}
          </div>
        )}
        <FormError message={formError} />
        {!userName && (
          <>
            {!existing && <FormField key={`name-${state.n}`} id="name" label="Your name" autoComplete="name" defaultValue={state.values.name} required error={fe.name?.[0]} />}
            <FormField key={`email-${state.n}-${existing}`} id="email" label="Work email" type="email" autoComplete="email" defaultValue={state.values.email} required error={emailError} />
            {existing ? (
              <FormField key="password-existing" id="password" label="Password" type="password" autoComplete="current-password" required error={fe.password?.[0]} />
            ) : (
              <FormField key="password-new" id="password" label="Password" type="password" autoComplete="new-password" minLength={8} required placeholder="At least 8 characters" error={fe.password?.[0]} />
            )}
          </>
        )}
        <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />}
          {pending ? "Joining" : userName ? "Join workspace" : existing ? "Sign in and join" : "Create account and join"}
        </Button>
      </form>
    </div>
  );
}
