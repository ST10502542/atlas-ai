// Local-disk upload storage. Files are only ever addressed by a generated name; user filenames are display-only.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { env } from "@/server/env";

export const ALLOWED: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
export const MAX_BYTES = 10 * 1024 * 1024;
export const UPLOAD_ERROR = "Only images, PDF, TXT, CSV, DOCX and XLSX files up to 10 MB are allowed";
// Browsers report csv as excel on Windows and unknown types as octet-stream/empty; the extension decides the stored mime.
const EXTRA_MIMES = ["", "application/octet-stream", "application/vnd.ms-excel"];

export const uploadDir = () => path.resolve(env.UPLOAD_DIR);

export function safeDisplayName(name: string) {
  const base = path.posix
    .basename(name.replace(/\\/g, "/"))
    .replace(/[^\w.\- ()]/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 200);
  return base || "file";
}

export const extensionOf = (name: string) => path.extname(name).slice(1).toLowerCase();

/** Returns the stored mime if (name, claimed mime) is allowed, else null. */
export function allowedMime(name: string, claimed: string): string | null {
  const mime = ALLOWED[extensionOf(name)];
  if (!mime) return null;
  return Object.values(ALLOWED).includes(claimed) || EXTRA_MIMES.includes(claimed) ? mime : null;
}

export const newStoredName = (ext: string) => `${randomUUID()}.${ext}`;

const STORED = /^[0-9a-f-]{36}\.[a-z0-9]{1,5}$/;
/** Resolves a stored name inside the upload dir; throws on anything else (traversal, separators, odd names). */
export function storedPath(storedName: string) {
  const dir = uploadDir();
  const p = path.resolve(dir, storedName);
  if (!STORED.test(storedName) || !p.startsWith(dir + path.sep)) throw new Error("Invalid stored name");
  return p;
}

export function writeStored(storedName: string, bytes: Buffer) {
  const p = storedPath(storedName);
  fs.mkdirSync(uploadDir(), { recursive: true });
  fs.writeFileSync(p, bytes, { flag: "wx" });
}

/** Best-effort unlink after the DB commit; a missing file is fine. */
export function removeStored(storedNames: string[]) {
  for (const n of storedNames) {
    try {
      fs.unlinkSync(storedPath(n));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.error("[storage] unlink failed:", (e as NodeJS.ErrnoException).code);
    }
  }
}

export const readStored = (storedName: string) => fs.readFileSync(storedPath(storedName));
