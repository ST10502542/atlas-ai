"use client";

import { useEffect } from "react";

/** Keydown inside an iframe does not reach the parent, so ask the source panel to close. */
export function EscapeRelay() {
  useEffect(() => {
    const on = (e: KeyboardEvent) =>
      e.key === "Escape" &&
      window.parent !== window &&
      window.parent.postMessage({ type: "atlas:close-source" }, location.origin);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  return null;
}
