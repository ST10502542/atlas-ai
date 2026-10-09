import { describe, expect, it } from "vitest";
import { extract, failureReason } from "@/server/rag/extract";
import { makeDocx, makePdf } from "@/server/seed/files";

const reason = async (ext: string, bytes: Buffer) => {
  try {
    await extract(ext, bytes);
  } catch (e) {
    return failureReason(e as Error, ext);
  }
  return null;
};

describe("extract", () => {
  it("PDF: one segment per page with page numbers; lines keep single newlines, headings get a blank line", async () => {
    const segs = await extract("pdf", makePdf([["Alpha page one", "continues here"], ["Beta page two text"], ["Gamma page three text (with) \\ chars"]]));
    expect(segs.map((s) => s.page)).toEqual([1, 2, 3]);
    expect(segs[0].text).toBe("Alpha page one\ncontinues here");
    expect(segs[2].text).toContain("(with)");
  });
  it("PDF: a blank line in the layout becomes a paragraph break", async () => {
    const segs = await extract("pdf", makePdf([["Heading line", "", "Body one", "body two"]]));
    expect(segs[0].text).toBe("Heading line\n\nBody one\nbody two");
  });
  it("DOCX: paragraph text, XML-escaped content round-trips", async () => {
    const segs = await extract("docx", makeDocx(["First paragraph here.", "Fish & <chips> second."]));
    expect(segs).toHaveLength(1);
    expect(segs[0].page).toBeNull();
    expect(segs[0].text).toBe("First paragraph here.\n\nFish & <chips> second.");
  });
  it("TXT/MD: strips BOM and normalises CRLF", async () => {
    const segs = await extract("txt", Buffer.from("﻿Line one\r\nLine two is here"));
    expect(segs[0].text).toBe("Line one\nLine two is here");
  });
  it("maps failures to user-facing reasons", async () => {
    expect(await reason("pdf", makePdf([[]]))).toBe("No readable text found (scanned PDFs are not supported)");
    expect(await reason("docx", makeDocx([]))).toBe("No readable text found");
    expect(await reason("txt", Buffer.from("  \n ."))).toBe("No readable text found");
    expect(await reason("pdf", Buffer.from("%PDF-1.4 garbage garbage"))).toBe("This file could not be read");
    expect(await reason("docx", Buffer.from("PK\u0003\u0004 not a zip"))).toBe("This file could not be read");
    expect(await reason("txt", Buffer.from("word ".repeat(450_000)))).toBe("Document is too large to index");
    expect(failureReason({ name: "PasswordException" }, "pdf")).toBe("Protected files are not supported");
  });
});
