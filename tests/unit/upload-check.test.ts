import { describe, expect, it } from "vitest";
import { checkUpload, MAX_UPLOAD_BYTES, SIZE_ERROR, UNSUPPORTED_TYPE } from "@/lib/upload";
import { sniffOk } from "@/server/storage";

describe("checkUpload", () => {
  it("allows pdf/docx/txt/md case-insensitively", () => {
    for (const n of ["a.pdf", "a.DOCX", "a.txt", "a.MD", "a.PDF"]) expect(checkUpload({ name: n, size: 10 })).toBeNull();
  });
  it("rejects other types and extensionless names", () => {
    for (const n of ["a.exe", "a.xlsx", "a.png", "a", "pdf"]) expect(checkUpload({ name: n, size: 10 })).toBe(UNSUPPORTED_TYPE);
  });
  it("enforces 1 byte .. 25 MB", () => {
    expect(checkUpload({ name: "a.txt", size: 0 })).toBe(SIZE_ERROR);
    expect(checkUpload({ name: "a.txt", size: MAX_UPLOAD_BYTES })).toBeNull();
    expect(checkUpload({ name: "a.txt", size: MAX_UPLOAD_BYTES + 1 })).toBe(SIZE_ERROR);
  });
});

describe("sniffOk (magic bytes)", () => {
  it("matches content to extension", () => {
    expect(sniffOk("pdf", Buffer.from("%PDF-1.4"))).toBe(true);
    expect(sniffOk("pdf", Buffer.from("MZ......"))).toBe(false);
    expect(sniffOk("docx", Buffer.from([0x50, 0x4b, 3, 4, 0]))).toBe(true);
    expect(sniffOk("docx", Buffer.from("%PDF-"))).toBe(false);
    expect(sniffOk("txt", Buffer.from("hello é"))).toBe(true);
    expect(sniffOk("md", Buffer.from([0xff, 0xfe, 0x00]))).toBe(false); // invalid UTF-8
    expect(sniffOk("txt", Buffer.from("a\u0000b"))).toBe(false);
    expect(sniffOk("exe", Buffer.from("x"))).toBe(false);
  });
});
