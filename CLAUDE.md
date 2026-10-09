# CLAUDE.md
<!-- Software Factory rulebook. Keep 100-300 lines. Every time an agent makes a surprising mistake, add the rule that would have prevented it. -->

## Product
Atlas AI: a private, multi-workspace company knowledge system. Teams upload PDF/DOCX/TXT/MD documents into permissioned collections; employees ask questions in a chat UI (optionally via HR/Legal/Support/Technical agents) and get answers with citations that open the source at the cited page/passage. Runs fully local and free (Ollama optional; extractive + hashing-embedder fallback).

## Stack
- Next.js 16.4.0 App Router + React 19.3.0 + TypeScript 5, Tailwind 4 + shadcn/ui (base-nova, @base-ui/react)
- SQLite via better-sqlite3 ^12 (never 13) + drizzle-orm; DB at ./data/atlas.db
- better-auth (email+password); workspaces/roles/invites/collection ACLs are own tables
- Retrieval: SQLite FTS5 + brute-force cosine over Float32 BLOBs, fused with RRF
- Parsing: unpdf (PDF per page), mammoth (DOCX), fs for TXT/MD
- LLM: Ollama via fetch (optional). ATLAS_LLM=extractive => never calls Ollama (tests/e2e)
- Tests: vitest (unit, in-memory SQLite), Playwright (e2e on port 3100)
- Patterns copied from ../nexusflow: tenant scoping + tenant-guard test, defineAction/useRunAction, storage, requireCtx

## Commands
dev: npm run dev
build: npm run build
typecheck: npm run typecheck
lint: npm run lint
test: npm test   (e2e: npm run test:e2e)
migrate: npm run db:migrate   (seed: npm run db:seed; both: npm run setup)
first run: npm install && npm run setup && npm run dev

## Architecture rules
- Business logic lives in services. API routes stay thin.
- Backend dirs: src/server/**, src/app/api/**, scripts/**, drizzle/**   Frontend dirs: src/app/** (not api), src/components/**, src/hooks/**, src/lib/**   Tests: tests/unit/** (backend), tests/e2e/** (frontend)
- Retrieval filters by workspace AND permitted collections (∩ agent collections) BEFORE ranking. All retrieval SQL lives in src/server/db/retrieval.ts.
- unscopedDb only under src/server/db/** (enforced by tests/unit/tenant-guard.test.ts).
- Reuse existing helpers before writing new ones.
- Every query that touches user data is scoped by user/tenant id.
- Store timestamps in UTC; convert at the edge.

## Do not
- Do not create, read, or commit .env, *.key, *.pem, or secrets.json. Use .env.example with placeholder values.
- Do not add paid services, paid API keys, or anything that needs a credit card. Free, open-source only.
- Do not add a dependency that isn't in the approved spec.
- Do not log secrets, tokens, or raw payment/PII payloads.
- Do not commit directly to main. Do not push or merge: the human does that.
- Do not expose raw errors or stack traces to clients.

## Lessons learned (append-only)
<!-- - YYYY-MM-DD: <rule> (why: <what went wrong>) -->
- 2026-10-09: Write files containing apostrophes/backticks with the Write/Edit tools, never Bash heredocs (why: heredocs with `'` abort the whole command in this harness; hit in nearly every slice).
- 2026-10-09: Source files are CRLF; do multi-line replacements with the Edit tool, not sed/node string scripts (why: scripted replaces silently missed or duplicated code).
- 2026-10-09: Run `npm run build`, not just typecheck, after touching server modules (why: `createRequire(import.meta.url)` passed vitest but broke the Turbopack bundle; resolve from `process.cwd()` instead).
- 2026-10-09: `useEffect` callbacks use block bodies, never return a call's result (why: `scrollIntoView` returns a Promise in current Chrome → "destroy is not a function" crashed /chat).
- 2026-10-09: Quotes shown as citations must be verbatim substrings of the source; never trim/strip words inside a quote (why: a heading-strip heuristic turned "No Employee may…" into "Employee may…").
- 2026-10-09: One term-matching rule (`termMatches` + IDF weights) for FTS candidates, relevance gate, sentence selection and highlighting (why: mismatched stem/prefix rules made search drop "refunded" and chat quote the wrong sentences).
- 2026-10-09: Anything snapshotted into stored JSON (citations, summaries) must be re-derived or cleared when its source (collection, location, content) can change (why: moving documents left stale collection names and summaries).
- 2026-10-09: Pages read data only through services, never `tenant()` directly; every page/action/route calls the ctx check itself (why: layout-only auth and direct reads crept in).
- 2026-10-09: When a spec says "cached result shown immediately", the backend contract must include a read-only getter (why: summaries needed `getSummary` added after the fact).
- 2026-10-09: Menus that open dialogs: disable the menu's focus return for those items and place focus after the dialog/row settles (why: menu focus return blurred inputs/dialogs and focus fell to `<body>`).
- 2026-10-09: After `npx shadcn add`, diff package.json — it may add unapproved packages (e.g. `cn`); `cn` lives in `src/lib/utils.ts`.
- 2026-10-09: e2e: import `test`/`expect` from `tests/e2e/fixtures.ts` (per-test client IP); wait for `/chat/<id>` after a first answer before navigating; use unique names or fresh signup workspaces; never kill processes you didn't start.
