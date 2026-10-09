import { requireCtx } from "@/server/context";
import { readDocumentFile } from "@/server/services/documents";
import { sniffOk } from "@/server/storage";

const notFound = () => new Response(null, { status: 404 });

/** Same 404 for unauthenticated, foreign, unpermitted, unknown and missing-file. */
export async function GET(_req: Request, { params }: { params: Promise<{ documentId: string }> }) {
  try {
    const ctx = await requireCtx();
    const { documentId } = await params;
    const { doc, bytes } = readDocumentFile(ctx, documentId);
    // Re-check the magic bytes at serve time: only a real PDF goes inline.
    const pdf = doc.ext === "pdf" && sniffOk("pdf", bytes);
    // PDFs are served inline for the in-app viewer (upload-time magic check + nosniff); a sandbox CSP would blank Chrome's PDF viewer.
    const encoded = encodeURIComponent(doc.originalName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    const headers: Record<string, string> = {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `${pdf ? "inline" : "attachment"}; filename*=UTF-8''${encoded}`,
      "Content-Length": String(bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    };
    // Complete CSP per branch; next.config.ts excludes this route from the global one.
    headers["Content-Security-Policy"] = pdf ? "frame-ancestors 'self'" : "default-src 'none'; sandbox; frame-ancestors 'none'";
    return new Response(new Uint8Array(bytes), { headers });
  } catch {
    return notFound();
  }
}
