import { NextResponse, after } from "next/server";
import { MAX_UPLOAD_BYTES, SIZE_ERROR } from "@/lib/upload";
import { requireCtx } from "@/server/context";
import { AppError } from "@/server/errors";
import { enqueueIngest } from "@/server/rag/ingest";
import { assertCollection } from "@/server/services/access";
import { upload } from "@/server/services/documents";
import { assertCan } from "@/server/rbac";

export const dynamic = "force-dynamic";

const STATUS = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 400, CONFLICT: 409, RATE_LIMITED: 429 } as const;
const fail = (code: string, message: string, status: number, fieldErrors?: Record<string, string[]>) =>
  NextResponse.json({ error: { code, message, fieldErrors } }, { status });
const LIMIT = MAX_UPLOAD_BYTES + 64 * 1024; // file + multipart overhead

/** Reads at most LIMIT bytes while streaming (chunked bodies have no content-length to trust); null when over the cap or not multipart. */
async function cappedFormData(req: Request) {
  if (!req.body) return null;
  const chunks: Uint8Array[] = [];
  let n = 0;
  for await (const c of req.body as unknown as AsyncIterable<Uint8Array>) {
    if ((n += c.byteLength) > LIMIT) return null; // leaving the loop cancels the stream
    chunks.push(c);
  }
  return new Response(Buffer.concat(chunks), { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData().catch(() => null);
}

/** Next's server-action origin check, which route handlers lack. Lax cookies already stop cross-site posts; this also stops same-site (sibling subdomain) ones. */
function crossOrigin(req: Request) {
  const o = req.headers.get("origin");
  if (!o) return false; // non-browser client; browsers always send Origin on POST
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  return !URL.canParse(o) || new URL(o).host !== host;
}

export async function POST(req: Request) {
  try {
    if (crossOrigin(req)) return fail("FORBIDDEN", "Forbidden", 403);
    const ctx = await requireCtx();
    assertCan(ctx, "document.manage");
    const collectionId = new URL(req.url).searchParams.get("collectionId") ?? "";
    assertCollection(ctx, collectionId); // 404 before any body is buffered
    if (Number(req.headers.get("content-length") ?? 0) > LIMIT) return fail("VALIDATION", SIZE_ERROR, 400, { file: [SIZE_ERROR] });
    const file = (await cappedFormData(req))?.get("file");
    if (!(file instanceof File)) return fail("VALIDATION", SIZE_ERROR, 400, { file: [SIZE_ERROR] });
    const doc = await upload(ctx, collectionId, file);
    after(() => enqueueIngest(ctx.workspaceId, doc.id));
    return NextResponse.json(doc, { status: 201 });
  } catch (e) {
    if (e instanceof AppError) return fail(e.code, e.message, STATUS[e.code], e.fieldErrors);
    console.error("[api/documents] unexpected error:", e instanceof Error ? e.name : typeof e);
    return fail("INTERNAL", "Something went wrong. Please try again.", 500);
  }
}
