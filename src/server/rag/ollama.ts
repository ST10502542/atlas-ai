// Optional local Ollama over plain fetch (no package, no key). Every failure returns null and the caller falls back.
// Security: OLLAMA_URL is env-only; http(s) without credentials, no redirects, bounded time, size and concurrency.
// ATLAS_LLM=extractive never reaches fetch.
import { env } from "@/server/env";

const TAGS_TIMEOUT_MS = 2_000;
const CHAT_TIMEOUT_MS = 60_000;
const EMBED_TIMEOUT_MS = 30_000;
const SMALL_CAP = 256 * 1024; // chat + tags
const TAGS_CAP = 64 * 1024;
const EMBED_CAP = 8 * 1024 * 1024;
export const EMBED_BATCH = 32;
const MAX_IN_FLIGHT = 2; // a local model serves ~1 request at a time; extra askers get the extractive answer instead of queueing
const STATUS_TTL_MS = 30_000;

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type AiStatus = { mode: "local-ai" | "extractive"; reachable: boolean; chat: boolean; embed: boolean; off: boolean; hint: string | null };

const off = () => env.ATLAS_LLM === "extractive";

function url(path: string): string | null {
  try {
    const u = new URL(env.OLLAMA_URL);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) return null;
    return `${env.OLLAMA_URL.replace(/\/+$/, "")}${path}`;
  } catch {
    return null;
  }
}

async function readCapped(res: Response, cap: number): Promise<string | null> {
  if (Number(res.headers.get("content-length") ?? 0) > cap || !res.body) return null;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

/** One bounded request; parsed JSON object or null on any failure. */
async function call(path: string, body: unknown, timeoutMs: number, cap: number): Promise<Record<string, unknown> | null> {
  const u = url(path);
  if (!u) return null;
  try {
    const res = await fetch(u, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json" },
      redirect: "error",
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const raw = await readCapped(res, cap);
    const json: unknown = raw === null ? null : JSON.parse(raw);
    return typeof json === "object" && json && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const listed = (names: string[], model: string) => names.includes(model) || names.includes(`${model}:latest`);

let cached: { at: number; value: AiStatus } | null = null;
/** Test hook. */
export const resetAiStatus = () => {
  cached = null;
};

const origin = () => {
  try {
    return new URL(env.OLLAMA_URL).origin; // origin drops any credentials/path
  } catch {
    return null;
  }
};

export async function aiStatus(): Promise<AiStatus> {
  if (off()) return { mode: "extractive", reachable: false, chat: false, embed: false, off: true, hint: null };
  if (cached && Date.now() - cached.at < STATUS_TTL_MS) return cached.value;
  const tags = await call("/api/tags", undefined, TAGS_TIMEOUT_MS, TAGS_CAP);
  const models = Array.isArray(tags?.models) ? tags.models : [];
  const names = models.flatMap((m) => (m && typeof m === "object" && typeof (m as { name?: unknown }).name === "string" ? [(m as { name: string }).name] : []));
  const chat = listed(names, env.OLLAMA_CHAT_MODEL);
  const embed = listed(names, env.OLLAMA_EMBED_MODEL);
  const reachable = tags !== null;
  const value: AiStatus = { mode: chat ? "local-ai" : "extractive", reachable, chat, embed, off: false, hint: !reachable ? `Start Ollama at ${origin() ?? "OLLAMA_URL"}` : !embed ? `run \`ollama pull ${env.OLLAMA_EMBED_MODEL}\`` : null };
  cached = { at: Date.now(), value };
  return value;
}

let inFlight = 0;

/** Raw model text, or null (off, busy, error, timeout, over cap). */
export async function ollamaChat(messages: ChatMessage[]): Promise<string | null> {
  if (off() || inFlight >= MAX_IN_FLIGHT) return null;
  inFlight++;
  try {
    const out = await call("/api/chat", { model: env.OLLAMA_CHAT_MODEL, messages, stream: false, think: false, options: { temperature: 0.2 } }, CHAT_TIMEOUT_MS, SMALL_CAP);
    const content = (out?.message as { content?: unknown } | undefined)?.content;
    return typeof content === "string" ? content : null;
  } finally {
    inFlight--;
  }
}

/** One vector per text (batches of 32), or null if anything is off: the caller then uses the hash embedder for the whole set. */
export async function ollamaEmbed(texts: string[]): Promise<Float32Array[] | null> {
  if (off() || !texts.length) return null;
  const out: Float32Array[] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH);
    const res = await call("/api/embed", { model: env.OLLAMA_EMBED_MODEL, input: batch }, EMBED_TIMEOUT_MS, EMBED_CAP);
    const rows = res?.embeddings;
    if (!Array.isArray(rows) || rows.length !== batch.length) return null;
    for (const r of rows) {
      if (!Array.isArray(r) || !r.length || !r.every((x) => typeof x === "number" && Number.isFinite(x))) return null;
      const v = Float32Array.from(r as number[]);
      if (out.length && v.length !== out[0].length) return null;
      out.push(v);
    }
  }
  return out;
}
