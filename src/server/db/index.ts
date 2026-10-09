import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { env } from "@/server/env";
import * as schema from "./schema";

export function createDb(url: string) {
  let file = url;
  if (url !== ":memory:") {
    file = path.resolve(/*turbopackIgnore: true*/ process.cwd(), url);
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

export type Db = ReturnType<typeof createDb>;

// Reuse one connection across dev hot reloads.
const g = globalThis as unknown as { __atlasDb?: Db };
export const db = (g.__atlasDb ??= createDb(env.DATABASE_URL));

export function runMigrations(target: Db) {
  migrate(target, { migrationsFolder: path.resolve(/*turbopackIgnore: true*/ process.cwd(), "drizzle") });
}
