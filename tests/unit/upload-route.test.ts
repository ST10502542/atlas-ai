import { describe, expect, it, vi } from "vitest";
import { addMember, makeCollection, makeWorkspace } from "../helpers";

let current: unknown;
const ingest = vi.fn();
vi.mock("@/server/context", () => ({ requireCtx: async () => current }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => void) => fn() }));
vi.mock("@/server/rag/ingest", () => ({ enqueueIngest: (...a: unknown[]) => ingest(...a) }));

const post = async (collectionId: string, body: BodyInit | null, headers: Record<string, string> = {}) => {
  const { POST } = await import("@/app/api/documents/route");
  return POST(new Request(`http://x/api/documents?collectionId=${collectionId}`, { method: "POST", body, headers, ...(body ? { duplex: "half" } : {}) } as RequestInit));
};
const form = (name: string, content: string) => {
  const f = new FormData();
  f.set("file", new File([content], name));
  return f;
};

describe("POST /api/documents", () => {
  it("201 and enqueues ingest with the session workspace", async () => {
    const ws = makeWorkspace();
    current = ws.ctx;
    const col = makeCollection(ws);
    const res = await post(col.id, form("a.txt", "hello upload route"));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ name: "a.txt", status: "processing" });
    expect(ingest).toHaveBeenCalledWith(ws.ctx.workspaceId, body.id);
  });

  it("403 for members, 404 for foreign collection, 409 duplicate, 400 bad type", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    current = addMember(ws, "member").ctx;
    expect((await post(col.id, form("a.txt", "x"))).status).toBe(403);
    current = makeWorkspace().ctx;
    expect((await post(col.id, form("a.txt", "x"))).status).toBe(404);
    current = ws.ctx;
    expect((await post(col.id, form("a.txt", "same content"))).status).toBe(201);
    expect((await post(col.id, form("a.txt", "same content"))).status).toBe(409);
    expect((await post(col.id, form("a.exe", "x"))).status).toBe(400);
  });

  it("403 for a cross-origin or opaque Origin, 201 for same-origin", async () => {
    const ws = makeWorkspace();
    current = ws.ctx;
    const col = makeCollection(ws);
    expect((await post(col.id, form("o.txt", "evil"), { origin: "https://evil.example" })).status).toBe(403);
    expect((await post(col.id, form("o.txt", "evil"), { origin: "null" })).status).toBe(403);
    expect((await post(col.id, form("o.txt", "same origin"), { origin: "http://x" })).status).toBe(201);
  });

  it("rejects an oversized body while streaming (no content-length), before buffering it all", async () => {
    const ws = makeWorkspace();
    current = ws.ctx;
    const col = makeCollection(ws);
    let pulled = 0;
    const chunk = new Uint8Array(1024 * 1024);
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (pulled++ >= 40) return c.close();
        c.enqueue(chunk);
      },
    });
    const res = await post(col.id, stream, { "content-type": "multipart/form-data; boundary=x" });
    expect(res.status).toBe(400);
    expect(pulled).toBeLessThan(30);
  });
});

describe("GET /api/documents/[id]/file serve-time PDF check", () => {
  it("non-PDF bytes under a .pdf name are served as attachment with sandbox CSP", async () => {
    const { makePdf } = await import("@/server/seed/files");
    const { upload, readDocumentFile } = await import("@/server/services/documents");
    const { storedPath } = await import("@/server/storage");
    const fs = await import("node:fs");
    const { GET } = await import("@/app/api/documents/[documentId]/file/route");
    const ws = makeWorkspace();
    current = ws.ctx;
    const col = makeCollection(ws);
    const pdf = Buffer.from(makePdf([["Hello page"]]));
    const { id } = await upload(ws.ctx, col.id, { name: "a.pdf", size: pdf.length, arrayBuffer: async () => pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.length) as ArrayBuffer });
    const ok = await GET(new Request("http://x"), { params: Promise.resolve({ documentId: id }) });
    expect(ok.headers.get("content-disposition")).toMatch(/^inline/);
    fs.writeFileSync(storedPath(readDocumentFile(ws.ctx, id).doc.storedName), Buffer.from("<html>not a pdf</html>"));
    const bad = await GET(new Request("http://x"), { params: Promise.resolve({ documentId: id }) });
    expect(bad.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(bad.headers.get("content-security-policy")).toContain("sandbox");
  });
});
