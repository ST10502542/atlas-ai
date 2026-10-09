import { env } from "@/server/env";
import { aiStatus, ollamaEmbed } from "./ollama";
import { terms } from "./text";

export const HASH_MODEL = "hash-v1";
export const ollamaModelId = () => `ollama:${env.OLLAMA_EMBED_MODEL}`;
const DIM = 256;

/** FNV-1a 32-bit. */
function fnv(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Deterministic hashing embedder: signed term counts in 256 buckets, L2-normalised. Zero vector when there are no terms. */
export function embedHash(text: string): Float32Array {
  const v = new Float32Array(DIM);
  for (const t of terms(text)) {
    const h = fnv(t);
    v[h % DIM] += (h >>> 16) & 1 ? 1 : -1;
  }
  const norm = Math.hypot(...v);
  if (norm) for (let i = 0; i < DIM; i++) v[i] /= norm;
  return v;
}

export function cosine(a: Float32Array, b: Float32Array) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Float32 LE bytes for the chunk.embedding BLOB. */
export const toBlob = (v: Float32Array) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
/** Copies first: a Buffer's byteOffset may be unaligned for Float32Array. null for an empty or corrupt (not 4-byte aligned) blob. */
export const fromBlob = (b: Buffer | null) => (b?.byteLength && b.byteLength % 4 === 0 ? new Float32Array(new Uint8Array(b).buffer) : null);

/** Ollama batch if its embed model is installed, else the hashing embedder for the whole document (never mixed within a document). */
export async function embedTexts(texts: string[]): Promise<{ model: string; vectors: Float32Array[] }> {
  const o = (await aiStatus()).embed ? await ollamaEmbed(texts) : null;
  return o ? { model: ollamaModelId(), vectors: o } : { model: HASH_MODEL, vectors: texts.map(embedHash) };
}
