// Shared by server and client: citation shapes and the preview link.
export type Citation = { n: number; chunkId: number; documentId: string; documentName: string; collectionName?: string; page: number | null; ord: number; quoteStart?: number; quoteEnd?: number };
export type ViewCitation = (Citation & { available: true }) | { n: number; available: false };
export type AnswerMode = "extractive" | "local-ai";
export const citationHref = (c: Citation) => `/documents/${c.documentId}?chunk=${c.chunkId}${c.page ? `&page=${c.page}` : ""}${c.quoteStart !== undefined ? `&quote=${c.quoteStart}-${c.quoteEnd}` : ""}`;
