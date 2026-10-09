import { notFound } from "next/navigation";
import type { Ctx } from "@/server/context";
import { AppError } from "@/server/errors";
import { getForPreview } from "@/server/services/documents";
import { PdfViewer } from "./pdf-viewer";
import { TextViewer } from "./text-viewer";

type Search = { chunk?: string | string[]; page?: string | string[]; quote?: string | string[] };
const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

/** Server-side lookup shared by both preview pages. No access and missing are the same notFound(). */
export function loadPreview(ctx: Ctx, documentId: string, sp: Search) {
  const chunkParam = one(sp.chunk);
  let p: ReturnType<typeof getForPreview>;
  try {
    p = getForPreview(
      ctx,
      documentId,
      chunkParam ? Number(chunkParam) : undefined,
      one(sp.quote),
    );
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const q = Number(one(sp.page));
  const hinted =
    Number.isInteger(q) && q >= 1 && (!p.pageCount || q <= p.pageCount)
      ? q
      : null;
  return { ...p, page: p.chunk?.page ?? hinted };
}

export function locationLabel(p: {
  page: number | null;
  chunk: { page: number | null } | null;
}) {
  return p.page ? `p. ${p.page}` : p.chunk ? "Cited passage" : "";
}

export function SourceView({
  p,
  framed = false,
}: {
  p: ReturnType<typeof loadPreview>;
  framed?: boolean;
}) {
  if (p.status !== "ready") {
    return (
      <div className="max-w-prose space-y-2 py-8">
        <h2 className="font-heading text-2xl font-medium">
          This document is not ready yet
        </h2>
        <p className="text-base text-muted-foreground">
          {p.status === "failed"
            ? "Processing failed for this document."
            : "It is still being processed. Try again in a moment."}
        </p>
      </div>
    );
  }
  if (p.ext === "pdf")
    return (
      <PdfViewer documentId={p.id} name={p.name} page={p.page} framed={framed} />
    );
  if (p.textContent === null)
    return (
      <p className="text-sm text-muted-foreground">
        No text is available for this document.
      </p>
    );
  return (
    <TextViewer
      text={p.textContent}
      chunkStart={p.chunk?.charStart ?? null}
      chunkEnd={p.chunk?.charEnd ?? null}
      quoteStart={p.quoteStart}
      quoteEnd={p.quoteEnd}
      framed={framed}
    />
  );
}
