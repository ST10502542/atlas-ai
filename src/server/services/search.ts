import { z } from "zod";
import { citationHref } from "@/lib/citations";
import type { Ctx } from "@/server/context";
import { AppError, validation } from "@/server/errors";
import { bestQuote, toCitation } from "@/server/rag/answer";
import { queryWeights, retrieve } from "@/server/rag/retrieve";
import { highlightSnippet, terms } from "@/server/rag/text";
import { rateLimit } from "@/server/rate-limit";
import { permittedCollectionIds } from "./access";

export const searchSchema = z.object({
  q: z.string().trim().min(1, "Enter something to search for").max(500, "Searches can be at most 500 characters"),
  collectionId: z.string().max(64).nullish(),
});
export type SearchInput = z.input<typeof searchSchema>;

const LIMIT = 20;

export async function search(ctx: Ctx, raw: SearchInput) {
  const parsed = searchSchema.safeParse(raw);
  if (!parsed.success) throw validation(z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { q, collectionId } = parsed.data;
  try {
    rateLimit(`search:${ctx.userId}`, 30, 60_000);
  } catch {
    throw new AppError("RATE_LIMITED", "Too many requests, try again shortly.");
  }
  // A collection outside the permitted set gives the same empty result as no matches (no existence oracle).
  const permitted = permittedCollectionIds(ctx);
  const ids = collectionId ? permitted.filter((id) => id === collectionId) : permitted;
  const qTerms = terms(q);
  const w = queryWeights(ctx.workspaceId, ids, qTerms);
  const passages = await retrieve(ctx.workspaceId, ids, qTerms, q, w, LIMIT, true);
  return passages.map((p) => {
    const quote = bestQuote(p, qTerms, w);
    return {
      chunkId: p.chunkId,
      documentId: p.documentId,
      documentName: p.documentName,
      collectionName: p.collectionName,
      page: p.page,
      ord: p.ord,
      segments: highlightSnippet(p.text, qTerms),
      href: citationHref(toCitation(0, p, quote)),
    };
  });
}
