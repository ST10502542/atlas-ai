// Parser DoS guards: DOCX zip bombs and PDF page-count bombs fail fast as "too large" instead of exhausting memory.
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { assertDocxWithinBudget, extract, failureReason, MAX_PDF_PAGES } from "@/server/rag/extract";
import { makeDocx, makePdf } from "@/server/seed/files";

/** Deflate zip of named entries. `lie` writes a tiny uncompressed size into the headers; `count` overrides the EOCD entry count. */
function zipOf(entries: [string, Buffer][] | string, content?: Buffer, lie = false, count?: number) {
  const list: [string, Buffer][] = typeof entries === "string" ? [[entries, content!]] : entries;
  const locals: Buffer[] = [];
  const cds: Buffer[] = [];
  let offset = 0;
  for (const [name, body] of list) {
    const data = deflateRawSync(body);
    const n = Buffer.from(name);
    const size = lie ? 10 : body.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(n.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(size, 24);
    cd.writeUInt16LE(n.length, 28);
    cd.writeUInt32LE(offset, 42);
    const part = Buffer.concat([local, n, data]);
    locals.push(part);
    cds.push(Buffer.concat([cd, n]));
    offset += part.length;
  }
  const cdBuf = Buffer.concat(cds);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(count ?? list.length, 8);
  eocd.writeUInt16LE(count ?? list.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

const reason = (ext: string, bytes: Buffer) => extract(ext, bytes).then(() => null, (e) => failureReason(e, ext));

describe("parser DoS guards", () => {
  it("DOCX inflation budget counts real output, not declared sizes", async () => {
    const bomb = zipOf("word/document.xml", Buffer.alloc(10_000), true);
    await expect(assertDocxWithinBudget(bomb, 1_000)).rejects.toMatchObject({ name: "ExtractError", kind: "too-large" });
    await expect(assertDocxWithinBudget(zipOf("word/document.xml", Buffer.alloc(10_000)), 20_000)).resolves.toBeUndefined();
    await expect(assertDocxWithinBudget(makeDocx(["Real document text here."]))).resolves.toBeUndefined();
  });
  it("DOCX guard ignores the EOCD entry count (0, or 1 with 2 real entries)", async () => {
    const big = Buffer.alloc(10_000);
    const entries: [string, Buffer][] = [["a.xml", Buffer.from("small")], ["word/document.xml", big]];
    for (const count of [0, 1]) {
      await expect(assertDocxWithinBudget(zipOf(entries, undefined, false, count), 1_000)).rejects.toMatchObject({ kind: "too-large" });
    }
    expect(await reason("docx", zipOf("word/document.xml", Buffer.alloc(101 * 1024 * 1024), true, 0))).toBe("Document is too large to index");
  });
  it("DOCX zip bomb -> 'Document is too large to index' (mammoth never sees it)", async () => {
    expect(await reason("docx", zipOf("word/document.xml", Buffer.alloc(101 * 1024 * 1024), true))).toBe("Document is too large to index");
  });
  it("PDF with more than MAX_PDF_PAGES pages -> too large", async () => {
    const pages = Array.from({ length: MAX_PDF_PAGES + 1 }, () => ["x"]);
    expect(await reason("pdf", makePdf(pages))).toBe("Document is too large to index");
  });
});
