import { z } from "zod";

const DEV_SECRET = "dev-only-insecure-secret-change-me-0000000000";
// `next build` runs with NODE_ENV=production but has no runtime secret; only enforce at real startup.
const enforceSecret =
  process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";

const schema = z.object({
  DATABASE_URL: z.string().min(1).default("./data/atlas.db"),
  UPLOAD_DIR: z.string().min(1).default("./data/uploads"),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().min(1).default("http://localhost:3000"),
  ATLAS_LLM: z.enum(["auto", "extractive"]).default("auto"),
  OLLAMA_URL: z.string().min(1).default("http://localhost:11434"),
  OLLAMA_CHAT_MODEL: z.string().min(1).default("qwen3.5:9b-64k"),
  OLLAMA_EMBED_MODEL: z.string().min(1).default("nomic-embed-text"),
  TRUST_PROXY: z.stringbool().default(false),
});

const raw = { ...process.env };
// On Render the public URL is provided as RENDER_EXTERNAL_URL; use it unless BETTER_AUTH_URL is set explicitly.
if (!raw.BETTER_AUTH_URL && raw.RENDER_EXTERNAL_URL) raw.BETTER_AUTH_URL = raw.RENDER_EXTERNAL_URL;
if (!raw.BETTER_AUTH_SECRET && !enforceSecret) raw.BETTER_AUTH_SECRET = DEV_SECRET;
if (!raw.BETTER_AUTH_SECRET) {
  throw new Error("BETTER_AUTH_SECRET is required in production (min 32 characters)");
}
if (enforceSecret && raw.BETTER_AUTH_SECRET.startsWith("replace-with-")) {
  throw new Error("BETTER_AUTH_SECRET is still the .env.example placeholder; generate a random one");
}

export const env = schema.parse(raw);
