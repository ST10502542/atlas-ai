"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-fetches server data every 2 s while `active` (some document is processing). Paused in background tabs. */
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 2000);
    return () => {
      clearInterval(t);
    };
  }, [active, router]);
  return null;
}
