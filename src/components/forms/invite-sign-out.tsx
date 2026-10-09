"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/server/actions/auth";

/** Signs out and returns to the same invite link. */
export function InviteSignOut({ token }: { token: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending} onClick={() => start(async () => void (await signOut({ next: `/invite/${token}` })))}>
      Sign out and use another email
    </Button>
  );
}
