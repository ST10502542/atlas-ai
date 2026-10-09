// Shared by the upload dialog (client) and the server. No fs imports: the server stays authoritative.
export const ALLOWED_EXT = ["pdf", "docx", "txt", "md"] as const;
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const UNSUPPORTED_TYPE = "Unsupported file type";
export const SIZE_ERROR = "Files must be between 1 byte and 25 MB";

/** Returns an error message, or null when the file looks acceptable. */
export function checkUpload(file: { name: string; size: number }): string | null {
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (!(ALLOWED_EXT as readonly string[]).includes(ext)) return UNSUPPORTED_TYPE;
  return file.size > 0 && file.size <= MAX_UPLOAD_BYTES ? null : SIZE_ERROR;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
