import { createRequire } from "node:module";
import type { Readable } from "node:stream";
import type JSZip from "jszip";
import mammoth from "mammoth";
import { getDocumentProxy } from "unpdf";
import type { Segment } from "./chunk";

export const MIN_TEXT_CHARS = 10;
export const MAX_TEXT_CHARS = 2_000_000;
export const MAX_PDF_PAGES = 2_000;
// A 25 MB upload of real Word content stays far below this; zip bombs blow past it.
export const MAX_DOCX_INFLATED = 100 * 1024 * 1024;

/** Thrown for documents that parse but hold no (or too much) text. */
export class ExtractError extends Error {
  constructor(public kind: "empty" | "too-large") {
    super(kind);
    this.name = "ExtractError";
  }
}

// Resolve the jszip that mammoth itself loads (transitive dep, not a new package.json entry),
// so the guard and the parser read zips identically. Anchored at cwd (project root): bundlers rewrite import.meta.url/require.resolve.
const JSZipLib = createRequire(createRequire(`${process.cwd()}/package.json`).resolve("mammoth"))("jszip") as typeof JSZip;

/**
 * Zip-bomb guard run before mammoth (jszip inflates entries without any output cap).
 * Parses with mammoth's own jszip (so entry lists cannot disagree), then streams every entry
 * through a hard output budget; declared sizes and the EOCD entry count are never trusted.
 */
export async function assertDocxWithinBudget(b: Buffer, budget = MAX_DOCX_INFLATED) {
  const zip = await JSZipLib.loadAsync(b);
  for (const f of Object.values(zip.files)) {
    if (f.dir) continue;
    const stream = f.nodeStream() as unknown as Readable;
    // jszip's stream predates async iteration, so use events.
    await new Promise<void>((resolve, reject) => {
      stream.on("data", (chunk: Buffer) => {
        budget -= chunk.length;
        if (budget < 0) {
          stream.pause();
          stream.removeAllListeners("data");
          reject(new ExtractError("too-large"));
        }
      });
      stream.on("end", resolve);
      stream.on("error", reject);
    });
  }
}

const normalise = (s: string) => s.replace(/\r\n?/g, "\n");
type PdfItem = { str?: string; hasEOL?: boolean; transform?: number[] };

/** One page's text items -> text lines; a newline between lines, a blank line where the vertical gap or font size jumps (headings, paragraphs). */
export function pageText(items: PdfItem[]): string {
  const lines: { text: string; y: number; h: number }[] = [];
  let cur: { text: string; y: number; h: number } | null = null;
  for (const it of items) {
    if (typeof it.str !== "string" || !it.transform) continue;
    cur ??= { text: "", y: it.transform[5], h: Math.abs(it.transform[3]) };
    cur.text += it.str;
    if (it.hasEOL) {
      lines.push(cur);
      cur = null;
    }
  }
  if (cur) lines.push(cur);
  const kept = lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() })).filter((l) => l.text);
  const gaps = kept.slice(1).map((l, i) => kept[i].y - l.y).filter((g) => g > 0.5);
  let unit = 0;
  for (const g of gaps) if (!unit || g < unit) unit = g;
  return kept
    .map((l, i) => {
      if (!i) return l.text;
      const prev = kept[i - 1];
      const para = (unit && prev.y - l.y > unit * 1.4) || Math.abs(l.h - prev.h) > prev.h * 0.1;
      return (para ? "\n\n" : "\n") + l.text;
    })
    .join("");
}

const countAlnum = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).length;

/** Bytes -> text segments (one per PDF page, one for everything else). Throws on unreadable or empty files. */
export async function extract(ext: string, bytes: Buffer): Promise<Segment[]> {
  let segments: Segment[];
  if (ext === "pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    if (pdf.numPages > MAX_PDF_PAGES) throw new ExtractError("too-large");
    segments = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      segments.push({ page: n, text: pageText(items as PdfItem[]) });
    }
  } else if (ext === "docx") {
    await assertDocxWithinBudget(bytes);
    const { value } = await mammoth.extractRawText({ buffer: bytes });
    segments = [{ page: null, text: normalise(value).trimEnd() }];
  } else if (ext === "txt" || ext === "md") {
    segments = [{ page: null, text: normalise(new TextDecoder("utf-8").decode(bytes)) }];
  } else {
    throw new Error("Unsupported extension");
  }
  const total = segments.reduce((n, s) => n + s.text.length, 0);
  if (total > MAX_TEXT_CHARS) throw new ExtractError("too-large");
  if (countAlnum(segments.map((s) => s.text).join(" ")) < MIN_TEXT_CHARS) throw new ExtractError("empty");
  return segments;
}

/** User-facing failure text. Takes `{name}` only so it is easy to test; never exposes the raw error. */
export function failureReason(err: { name?: string; kind?: string }, ext: string): string {
  if (err.name === "PasswordException") return "Protected files are not supported";
  if (err.name === "ExtractError") {
    if (err.kind === "too-large") return "Document is too large to index";
    return ext === "pdf" ? "No readable text found (scanned PDFs are not supported)" : "No readable text found";
  }
  return "This file could not be read";
}
