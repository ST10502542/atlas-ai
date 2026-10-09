// Local-disk upload storage. Files are only ever addressed by a generated name; user filenames are display-only.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { env } from "@/server/env";

export const ALLOWED: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
};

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

/** Upload-time content check: the bytes must match the claimed extension. */
export function sniffOk(ext: string, bytes: Buffer): boolean {
  if (ext === "pdf") return bytes.subarray(0, 5).toString("latin1") === "%PDF-";
  if (ext === "docx") return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  if (ext === "txt" || ext === "md") {
    try {
      return !new TextDecoder("utf-8", { fatal: true }).decode(bytes).includes("\u0000");
    } catch {
      return false;
    }
  }
  return false;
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
