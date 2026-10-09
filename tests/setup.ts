import os from "node:os";
import path from "node:path";

// Must run before anything imports the DB: each test file gets a fresh in-memory DB.
process.env.DATABASE_URL = ":memory:";
process.env.ATLAS_LLM = "extractive";
process.env.UPLOAD_DIR = path.join(os.tmpdir(), `atlas-test-${process.pid}`);
process.env.BETTER_AUTH_SECRET = "test-secret-at-least-32-characters-long";

const { db, runMigrations } = await import("@/server/db");
runMigrations(db);
