"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { AnswerCard } from "@/components/chat/answer-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { AnswerMode, Citation } from "@/lib/citations";
import { summarizeDocument } from "@/server/actions/summaries";

type Summary = { content: string; mode: AnswerMode; citations: Citation[] };

// Mounted only while generating, so it resets per request.
function SlowHint() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, []);
  return slow ? (
    <p aria-live="polite" className="text-sm text-muted-foreground">
      Still working. With a local AI model a summary can take up to a minute.
    </p>
  ) : null;
}

export function SummaryPanel({
  documentId,
  canRegenerate,
  initialSummary = null,
}: {
  documentId: string;
  canRegenerate: boolean;
  initialSummary?: Summary | null;
}) {
  const [summary, setSummary] = useState<Summary | null>(initialSummary);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const headRef = useRef<HTMLHeadingElement>(null);

  function run(regenerate: boolean) {
    if (pending) return;
    setError(null);
    start(async () => {
      const r = await summarizeDocument({ documentId, regenerate });
      // Buttons stay focusable (aria-disabled); on completion move focus to the heading.
      setTimeout(() => headRef.current?.focus(), 0);
      if (r.ok) setSummary(r.data);
      else
        setError(
          r.error.code === "RATE_LIMITED"
            ? "You have summarized a lot in the last minute. Wait a moment and try again."
            : r.error.code === "CONFLICT"
              ? "The document changed while summarizing. Try again."
              : r.error.code === "VALIDATION"
                ? "This document is not ready yet. Try again in a moment."
                : r.error.message,
        );
    });
  }

  return (
    <section aria-labelledby="summary-h" className="surface space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="summary-h" ref={headRef} tabIndex={-1} className="font-heading text-xl font-medium outline-none">
          Summary
        </h2>
        {!summary ? (
          <Button type="button" size="sm" onClick={() => run(false)} aria-disabled={pending}>
            {pending ? "Summarizing..." : "Summarize"}
          </Button>
        ) : (
          canRegenerate && (
            <Button type="button" size="sm" variant="outline" onClick={() => run(true)} aria-disabled={pending}>
              {pending ? "Regenerating..." : "Regenerate"}
            </Button>
          )
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {pending && (
        <div className="space-y-3">
          <p className="label-meta">Reading the document</p>
          <SlowHint />
          {!summary && <><Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-[92%]" />
          <Skeleton className="h-4 w-[64%]" /></>}
        </div>
      )}
      {summary && (
        <div aria-busy={pending} className={pending ? "opacity-60 transition-opacity motion-reduce:transition-none" : undefined}>
          <AnswerCard message={{ ...summary, answered: true, citations: summary.citations.map((c) => ({ ...c, available: true as const })) }} />
        </div>
      )}
      {!summary && !pending && !error && (
        <p className="text-sm text-muted-foreground">
          A short summary of this document, with each point linked to the passage it came from. Saved for everyone with access.
        </p>
      )}
    </section>
  );
}
