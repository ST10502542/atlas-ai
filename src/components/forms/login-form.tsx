"use client";

import { CheckIcon, CopyIcon, Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { FormError, FormField, useFocusFirstInvalid } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { signIn } from "@/server/actions/auth";
import type { ActionResult } from "@/server/action";

type State = { result: ActionResult<unknown> | null; email: string; n: number };
type Demo = { password: string; accounts: { role: string; email: string }[] };

async function submit(_prev: State, formData: FormData): Promise<State> {
  return { result: await signIn(null, formData), email: String(formData.get("email") ?? ""), n: _prev.n + 1 };
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </Button>
  );
}

export function LoginForm({ demo }: { demo?: Demo }) {
  const [state, action, pending] = useActionState(submit, { result: null, email: "", n: 0 });
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstInvalid(formRef, state);
  // Fill button bumps `fill.n`, remounting the uncontrolled inputs with the chosen defaults.
  const [fill, setFill] = useState<{ n: number; email?: string; password?: string }>({ n: 0 });
  const error = state.result && !state.result.ok ? state.result.error : undefined;
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl leading-tight font-medium">Sign in to Atlas</h1>
        <p className="text-sm text-muted-foreground">Ask your company&apos;s documents, with sources you can check.</p>
      </div>
      <form ref={formRef} action={action} className="space-y-4" noValidate>
        <FormError message={error?.message} />
        <FormField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          key={`email-${fill.n}-${state.n}`}
          defaultValue={fill.email ?? state.email}
          required
          error={error?.fieldErrors?.email?.[0]}
        />
        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          key={`password-${fill.n}-${state.n}`}
          defaultValue={fill.password}
          required
          error={error?.fieldErrors?.password?.[0]}
        />
        <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />}
          {pending ? "Signing in" : "Sign in"}
        </Button>
      </form>
      {demo && (
        <section aria-labelledby="demo-heading" className="surface space-y-3 p-4">
          <div className="space-y-1">
            <h2 id="demo-heading" className="label-meta">
              Demo logins
            </h2>
            <p className="text-sm text-muted-foreground">Public test accounts for the Northwind Outfitters workspace.</p>
          </div>
          <ul className="space-y-1">
            {demo.accounts.map((a) => (
              <li key={a.email} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">{a.role}</p>
                  <p className="truncate font-mono text-sm" data-testid={`demo-${a.role.toLowerCase()}-email`}>
                    {a.email}
                  </p>
                </div>
                <CopyButton value={a.email} label={`${a.role} email`} />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => setFill((f) => ({ n: f.n + 1, email: a.email, password: demo.password }))}
                >
                  Fill form
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2 border-t pt-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">Password for both</p>
              <p className="font-mono text-sm" data-testid="demo-password">
                {demo.password}
              </p>
            </div>
            <CopyButton value={demo.password} label="demo password" />
          </div>
        </section>
      )}
      <p className="text-sm text-muted-foreground">
        New to Atlas?{" "}
        <Link href="/signup" className="font-medium text-primary underline-offset-4 hover:underline">
          Create a workspace
        </Link>
      </p>
    </div>
  );
}
