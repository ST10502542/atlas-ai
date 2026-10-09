import fs from "node:fs";
import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { chunk, collection, document, workspace } from "@/server/db/schema";
import { ingestDocument } from "@/server/rag/ingest";
import { DEMO_DOMAIN, DEMO_SLUG } from "@/server/seed/constants";
import { seedDemo } from "@/server/seed/demo";
import { makeDocx, makePdf } from "@/server/seed/files";
import { upload } from "@/server/services/documents";
import { uploadDir } from "@/server/storage";
import { fileOf, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

const row = (id: string) => db.select().from(document).where(eq(document.id, id)).get()!;
const chunksOf = (id: string) => db.select().from(chunk).where(eq(chunk.documentId, id)).orderBy(chunk.ord).all();
const ftsHits = (q: string, ws?: string) =>
  (db.$client
    .prepare(`SELECT c.id FROM chunk_fts JOIN chunk c ON c.id = chunk_fts.rowid WHERE chunk_fts MATCH ? ${ws ? "AND c.workspace_id = ?" : ""}`)
    .all(...(ws ? [q, ws] : [q])) as unknown[]).length;
const storedFiles = () => (fs.existsSync(uploadDir()) ? fs.readdirSync(uploadDir()).length : 0);
const PARAS = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} describes quokka logistics for team ${i}.`);
const LONG = PARAS.join("\n\n");

describe("SLICE-2 acceptance", () => {
  it("AC-S1-1/S1-2: uploaded doc is processing and unsearchable until ingest makes it ready", async () => {
    const ws = makeWorkspace();
    const res = await upload(ws.ctx, makeCollection(ws).id, fileOf("w.txt", "Axolotl husbandry guidelines for staff."));
    expect(res.status).toBe("processing");
    expect(ftsHits('"axolotl"')).toBe(0);
    await ingestDocument(ws.ctx.workspaceId, res.id);
    expect(row(res.id).status).toBe("ready");
    expect(ftsHits('"axolotl"')).toBe(1);
  });

  it("AC-S1-1: a file of exactly 25 MB is accepted", async () => {
    const ws = makeWorkspace();
    const bytes = Buffer.alloc(25 * 1024 * 1024, "a");
    await expect(upload(ws.ctx, makeCollection(ws).id, fileOf("max.txt", bytes))).resolves.toMatchObject({ status: "processing" });
  });

  it("AC-S1-3: PDF chunks record the 1-based page they came from", async () => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "m.pdf", makePdf([["Alpha only on page one"], ["Bravo only on page two"], ["Charlie only on page three"]]));
    const cs = chunksOf(id);
    expect(cs.map((c) => c.page)).toEqual([1, 2, 3]);
    expect(cs[1].text).toContain("Bravo");
    expect(cs[1].text).not.toContain("Alpha");
  });

  it.each([
    ["txt", "notes.txt", () => Buffer.from(LONG)],
    ["md", "notes.md", () => Buffer.from(`# Title\n\n${LONG}`)],
    ["docx", "notes.docx", () => makeDocx(PARAS)],
  ])("AC-S1-3: %s chunks have null page and offsets that point at their text", async (ext, name, bytes) => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, name, bytes());
    const doc = row(id);
    expect(doc).toMatchObject({ status: "ready", ext, pageCount: null });
    const cs = chunksOf(id);
    expect(cs.length).toBeGreaterThan(1);
    for (const c of cs) {
      expect(c.page).toBeNull();
      expect(doc.textContent!.slice(c.charStart, c.charEnd)).toBe(c.text);
    }
    expect(cs.map((c) => c.ord)).toEqual(cs.map((_, i) => i));
  });

  it("AC-S1-4: disallowed types are rejected with 'Unsupported file type', no row, no stored file", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    const before = storedFiles();
    for (const name of ["a.exe", "a.xlsx", "noext", "a.pdf.exe"]) {
      await expect(upload(ws.ctx, col.id, fileOf(name, "PK\x03\x04xx"))).rejects.toMatchObject({ code: "VALIDATION", message: "Unsupported file type" });
    }
    // right extension, wrong content
    await expect(upload(ws.ctx, col.id, fileOf("fake.pdf", "MZ binary"))).rejects.toMatchObject({ message: "Unsupported file type" });
    expect(db.select().from(document).where(eq(document.workspaceId, ws.ctx.workspaceId)).all()).toHaveLength(0);
    expect(storedFiles()).toBe(before);
  });

  it("AC-S1-5: empty and 25MB+1 files are rejected with the size message, no row", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    const huge = { name: "huge.pdf", size: 25 * 1024 * 1024 + 1, arrayBuffer: async () => new ArrayBuffer(0) };
    for (const f of [fileOf("empty.txt", ""), huge]) {
      await expect(upload(ws.ctx, col.id, f)).rejects.toMatchObject({ code: "VALIDATION", message: "Files must be between 1 byte and 25 MB" });
    }
    expect(db.select().from(document).where(eq(document.workspaceId, ws.ctx.workspaceId)).all()).toHaveLength(0);
  });

  it("AC-S1-6: a scanned (text-less) PDF ends failed with the scanned-PDF reason and no chunks", async () => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "scan.pdf", makePdf([[], []]));
    expect(row(id)).toMatchObject({ status: "failed", failureReason: "No readable text found (scanned PDFs are not supported)" });
    expect(chunksOf(id)).toHaveLength(0);
  });

  it("AC-S1-7: corrupt PDF/DOCX end failed with a generic reason (no stack/error text); others unaffected", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    const bad1 = await uploadAndIngest(ws.ctx, col.id, "bad.pdf", "%PDF-1.4 total garbage");
    const bad2 = await uploadAndIngest(ws.ctx, col.id, "bad.docx", "PK\x03\x04 not really a zip");
    const ok = await uploadAndIngest(ws.ctx, col.id, "ok.txt", "Perfectly fine pelican feeding schedule.");
    for (const id of [bad1, bad2]) {
      const d = row(id);
      expect(d.status).toBe("failed");
      expect(d.failureReason).toBe("This file could not be read");
      expect(d.failureReason).not.toMatch(/Error|at \w+|\.js|\.ts|node_modules/);
      expect(chunksOf(id)).toHaveLength(0);
    }
    expect(row(ok).status).toBe("ready");
    expect(ftsHits('"pelican"')).toBe(1);
  });

  it("AC-S1-2 (failure): a failed document never reaches FTS", async () => {
    const ws = makeWorkspace();
    await uploadAndIngest(ws.ctx, makeCollection(ws).id, "x.pdf", "%PDF-1.4 zebra garbage");
    expect(ftsHits('"zebra"')).toBe(0);
  });

  it("AC-S1-8: identical bytes under another name in the same collection -> CONFLICT, nothing stored; other collection and other workspace ok", async () => {
    const a = makeWorkspace();
    const colA = makeCollection(a);
    const bytes = "Identical content about narwhal migration routes.";
    await upload(a.ctx, colA.id, fileOf("first.txt", bytes));
    const before = storedFiles();
    await expect(upload(a.ctx, colA.id, fileOf("renamed.md", bytes))).rejects.toMatchObject({ code: "CONFLICT", message: "Already uploaded in this collection" });
    expect(storedFiles()).toBe(before);
    await expect(upload(a.ctx, makeCollection(a).id, fileOf("first.txt", bytes))).resolves.toBeDefined();
    const b = makeWorkspace();
    await expect(upload(b.ctx, makeCollection(b).id, fileOf("first.txt", bytes))).resolves.toBeDefined();
  });

  it("AC-S12-2: re-processing a ready doc replaces its chunks, no duplicates in chunk table or FTS; failed -> ready works", async () => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "r.txt", "Capybara enclosure maintenance routine.\n\nSecond paragraph about capybara food.");
    const ids1 = chunksOf(id).map((c) => c.id);
    for (let i = 0; i < 2; i++) {
      db.update(document).set({ status: "processing", ingestId: `re-${i}` }).where(eq(document.id, id)).run();
      await ingestDocument(ws.ctx.workspaceId, id);
    }
    const after = chunksOf(id);
    expect(after).toHaveLength(ids1.length);
    expect(after.map((c) => c.id).some((x) => ids1.includes(x))).toBe(false); // replaced, not appended
    expect(row(id).status).toBe("ready");
    expect(ftsHits('"capybara"')).toBe(after.length);
    // a failed doc whose file is valid recovers
    db.update(document).set({ status: "failed", failureReason: "x", ingestId: "re-f" }).where(eq(document.id, id)).run();
    await ingestDocument(ws.ctx.workspaceId, id);
    expect(row(id)).toMatchObject({ status: "ready", failureReason: null });
  });

  it("FTS cleanup: deleting one workspace's document removes only its chunks from FTS", async () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const text = "Pangolin conservation handbook chapter.";
    const idA = await uploadAndIngest(a.ctx, makeCollection(a).id, "p.txt", text);
    const idB = await uploadAndIngest(b.ctx, makeCollection(b).id, "p.txt", text);
    expect(ftsHits('"pangolin"')).toBe(2);
    db.delete(document).where(eq(document.id, idA)).run();
    expect(chunksOf(idA)).toHaveLength(0);
    expect(ftsHits('"pangolin"')).toBe(1);
    expect(ftsHits('"pangolin"', b.ctx.workspaceId)).toBe(1);
    expect(chunksOf(idB)).toHaveLength(1);
  });

  it("tenant/collection isolation: chunks carry their own workspace id and document/collection", async () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const colA1 = makeCollection(a);
    const colA2 = makeCollection(a);
    const idA1 = await uploadAndIngest(a.ctx, colA1.id, "d.txt", "Ocelot tracking notes alpha.");
    const idA2 = await uploadAndIngest(a.ctx, colA2.id, "d.txt", "Ocelot tracking notes beta.");
    const idB = await uploadAndIngest(b.ctx, makeCollection(b).id, "d.txt", "Ocelot tracking notes gamma.");
    for (const [id, wsId] of [[idA1, a.ctx.workspaceId], [idA2, a.ctx.workspaceId], [idB, b.ctx.workspaceId]] as const) {
      const cs = chunksOf(id);
      expect(cs.length).toBeGreaterThan(0);
      expect(cs.every((c) => c.workspaceId === wsId)).toBe(true);
    }
    expect(ftsHits('"ocelot"', a.ctx.workspaceId)).toBe(2);
    expect(ftsHits('"ocelot"', b.ctx.workspaceId)).toBe(1);
    const aCols = db.select({ c: document.collectionId }).from(chunk).innerJoin(document, eq(document.id, chunk.documentId)).where(eq(chunk.workspaceId, a.ctx.workspaceId)).all();
    expect(new Set(aCols.map((x) => x.c))).toEqual(new Set([colA1.id, colA2.id]));
    // cross-workspace ingest call cannot touch another tenant's document
    db.update(document).set({ status: "processing", ingestId: "x" }).where(eq(document.id, idB)).run();
    await ingestDocument(a.ctx.workspaceId, idB);
    expect(row(idB).status).toBe("processing");
  });

  it("AC-S4-2/3/6/7: demo seed gives 5 ready docs over 4 collections, no Ollama calls, re-seed leaves no duplicate chunks", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const demo = () => db.select().from(workspace).where(eq(workspace.slug, DEMO_SLUG)).get()!;
    const counts = () => {
      const id = demo().id;
      return {
        docs: db.select().from(document).where(eq(document.workspaceId, id)).all(),
        chunks: db.select().from(chunk).where(eq(chunk.workspaceId, id)).all().length,
      };
    };
    await seedDemo({ name: "Northwind Outfitters", slug: DEMO_SLUG, emailDomain: DEMO_DOMAIN });
    const first = counts();
    await seedDemo({ name: "Northwind Outfitters", slug: DEMO_SLUG, emailDomain: DEMO_DOMAIN });
    const second = counts();
    expect(db.select().from(workspace).where(eq(workspace.slug, DEMO_SLUG)).all()).toHaveLength(1);
    expect(second.docs).toHaveLength(5);
    expect(second.docs.every((d) => d.status === "ready" && d.embedModel === "hash-v1")).toBe(true);
    expect(second.chunks).toBe(first.chunks);
    expect(second.chunks).toBeGreaterThanOrEqual(5);
    // every collection has at least one ready doc
    const cols = db.select().from(collection).where(eq(collection.workspaceId, demo().id)).all();
    expect(cols).toHaveLength(4);
    for (const c of cols) expect(second.docs.filter((d) => d.collectionId === c.id && d.status === "ready").length).toBeGreaterThanOrEqual(1);
    // variety: multi-page PDF, DOCX, MD/TXT
    expect(second.docs.some((d) => d.ext === "pdf" && (d.pageCount ?? 0) > 1)).toBe(true);
    expect(second.docs.some((d) => d.ext === "docx")).toBe(true);
    expect(second.docs.some((d) => d.ext === "md" || d.ext === "txt")).toBe(true);
    // refund facts are findable, with page numbers, in the right workspace
    const refund = second.docs.find((d) => d.originalName === "Refund Policy.pdf")!;
    const p3 = and(eq(chunk.documentId, refund.id), eq(chunk.page, 3));
    expect(db.select().from(chunk).where(p3).all().map((c) => c.text).join(" ")).toContain("Gift cards are not refundable");
    expect(ftsHits('"refund"', demo().id)).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
