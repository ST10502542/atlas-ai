import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tenant } from "@/server/db/tenant";

const SRC = path.resolve(process.cwd(), "src");
const ALLOWED = [
  `server${path.sep}db${path.sep}`,
  `server${path.sep}auth.ts`,
  `server${path.sep}context.ts`,
  `server${path.sep}seed${path.sep}`,
];

// Any way to reach the raw handle: the alias (with or without /index), a relative path to db, or the driver.
const RAW_IMPORT =
  /(?:from|import\s*\(|require\s*\()\s*["'](?:@\/server\/db(?:\/index)?|(?:\.\.?\/)+(?:server\/)?db(?:\/index)?|better-sqlite3|drizzle-orm\/better-sqlite3(?:\/[\w-]+)?)["']/;

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

describe("tenant guard", () => {
  it('only allowed files import the raw db ("@/server/db")', () => {
    const offenders = walk(SRC).filter((f) => {
      const rel = path.relative(SRC, f);
      if (ALLOWED.some((a) => rel.startsWith(a))) return false;
      return RAW_IMPORT.test(fs.readFileSync(f, "utf8"));
    });
    expect(offenders).toEqual([]);
  });

  it("the raw-import pattern catches aliases, relative paths and the driver itself", () => {
    for (const bad of [
      'import { db } from "@/server/db";',
      "import { db } from '@/server/db/index';",
      'import { db } from "../db";',
      'import { db } from "../../server/db/index";',
      'const { db } = await import("@/server/db");',
      'const { db } = require("@/server/db");',
      'import Database from "better-sqlite3";',
      'import { drizzle } from "drizzle-orm/better-sqlite3";',
    ])
      expect(RAW_IMPORT.test(bad), bad).toBe(true);
    for (const ok of ['import { tenant } from "@/server/db/tenant";', 'import { project } from "@/server/db/schema";'])
      expect(RAW_IMPORT.test(ok), ok).toBe(false);
  });

  it("tenant() exposes no raw db, and unscopedDb / .db.<query> never appear outside server/db", () => {
    expect("db" in tenant({ workspaceId: "x" })).toBe(false);
    const offenders = walk(SRC).filter((f) => {
      const rel = path.relative(SRC, f);
      if (rel.startsWith(`server${path.sep}db${path.sep}`)) return false;
      const code = fs.readFileSync(f, "utf8");
      return /\bunscopedDb\b/.test(code) || /\.db\s*\.\s*(select|insert|update|delete|transaction|run|all|get)\b/.test(code);
    });
    expect(offenders).toEqual([]);
  });
});
