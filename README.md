# Atlas AI

Atlas AI is a private, multi-workspace company knowledge system. Teams upload PDF, DOCX, TXT and Markdown documents into permissioned collections. Employees ask questions in a chat UI, optionally through HR, Legal, Support or Technical agents, and get answers with citations that open the source passage. It is for small and mid-size companies that want an internal question-and-answer tool without sending documents to a paid service.

Portfolio project. All data is fictional demo data.

![Atlas AI chat with cited answer](docs/screenshots/home.png)

## Live demo

https://ldi-atlas-ai.onrender.com

It runs on a free Render instance, so the first load can take up to a minute while the instance wakes. The demo data resets each time it wakes.

Demo logins (from `src/server/seed/constants.ts`):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@atlas-demo.example` | `atlas-demo-2026` |
| Member | `member@atlas-demo.example` | `atlas-demo-2026` |

The password is public by design. The demo workspace is a fictional company, Northwind Outfitters, with four collections (HR Policies, Legal Contracts, Customer Support, Engineering) and five sample documents.

## Stack

- Next.js 16 (App Router) with React 19 and TypeScript
- Tailwind 4 and shadcn/ui (base-nova, on `@base-ui/react`)
- SQLite through better-sqlite3 and Drizzle
- Better Auth for email and password sign-in; workspaces, roles, invites and collection access are own tables
- SQLite FTS5 plus brute-force cosine search over stored vectors
- unpdf for PDF (per page), mammoth for DOCX, plain reads for TXT and Markdown
- Ollama over `fetch`, optional
- Vitest for unit tests, Playwright for end-to-end tests

## Run it locally

Developed on Node 24 (the `package.json` allows scripts for `better-sqlite3` ^12; do not use 13).

```bash
npm install
npm run setup     # runs migrations and seeds the demo workspace into data/atlas.db
npm run dev       # http://localhost:3000
```

Other commands: `npm run build`, `npm start`, `npm run typecheck`, `npm run lint`, `npm run db:generate` after a schema change, `npm run db:migrate`, `npm run db:seed`.

Optional: copy `.env.example` to `.env.local`. Every variable has a default for local use, except that `BETTER_AUTH_SECRET` must be at least 32 characters in production (the server refuses to start otherwise, and also rejects the `.env.example` placeholder).

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | SQLite file, default `./data/atlas.db` |
| `UPLOAD_DIR` | Where uploaded files are stored, default `./data/uploads` |
| `BETTER_AUTH_SECRET` | Session signing secret, 32+ characters in production |
| `BETTER_AUTH_URL` | Base URL, default `http://localhost:3000` |
| `ATLAS_LLM` | `auto` uses a local Ollama when reachable; `extractive` never calls Ollama |
| `OLLAMA_URL` | Ollama address, default `http://localhost:11434` |
| `OLLAMA_CHAT_MODEL` | Chat model, default `qwen3.5:9b-64k` |
| `OLLAMA_EMBED_MODEL` | Embedding model, default `nomic-embed-text` |
| `TRUST_PROXY` | `true` only behind exactly one reverse proxy that sets `x-forwarded-for`; otherwise rate limits share one key per action |

## How it works

- **Hybrid retrieval.** Each question runs an FTS5 keyword search (BM25) and a cosine search over stored vectors. The two ranked lists are fused with reciprocal rank fusion, then pass a relevance gate. See `src/server/rag/retrieve.ts`.
- **Permissions before ranking.** Retrieval filters by workspace and by the collections the user may read (intersected with the agent's collections) before anything is ranked. All retrieval SQL lives in `src/server/db/retrieval.ts`.
- **Citations.** Answers cite numbered sources. Quotes shown as citations are verbatim substrings of the document, and a citation opens the source at the cited page or passage.
- **Agents.** HR, Legal, Support and Technical presets are each bound to a collection. Their instructions only set tone; they are appended after fixed answer rules and cannot change them (`src/server/agents/presets.ts`).
- **Tenant isolation.** Workspace data is read and written through `tenant(ctx)`. `tests/unit/tenant-guard.test.ts` scans `src` and fails if code outside `src/server/db/` and a few allowed files imports the raw database.
- **Runs without a model.** With `ATLAS_LLM=extractive`, or when Ollama is not reachable, answers are extracted from the retrieved passages and embeddings come from a deterministic hashing embedder (256 buckets).
- **Optional Ollama.** When reachable, a local model writes the answer and creates embeddings. If the model returns nothing usable, such as no valid source reference, the extractive answer is used.
- **Other pieces.** Roles, invites and members, document summaries, a search page, chat history and a usage page are in `src/app/(app)` and `src/server/services`.

## Tests

```bash
npm test            # Vitest, unit tests, in-memory SQLite
npm run test:e2e    # Playwright (Chromium)
```

The end-to-end run starts its own server on port 3100 with its own database (`data/e2e.db`) and `ATLAS_LLM=extractive`. Run `npx playwright install chromium` once first.

Counts, by `grep -rnE "^\s*(it|test)\(" tests/unit` and `tests/e2e`: 256 unit and 93 end-to-end test cases. The grep matches `it(` and `test(` at the start of a line, so tests generated in loops are counted once.

## Limitations

- **Single process.** The rate limiter is an in-memory fixed window per process (a code comment says to move it to a shared store for multiple instances). Run one server process.
- **SQLite on one disk.** There is no separate database server. On the free demo host the data resets whenever the instance wakes.
- **Brute-force vector search.** Every permitted chunk's embedding is loaded and compared with cosine. This is fine for a small knowledge base and will not scale to very large ones.
- **Hashing embedder is weak.** Without Ollama, semantic matching is limited to term overlap in 256 hashed buckets, so paraphrased questions can miss.
- **Upload limit.** Files are capped at 25 MB each, in the four supported formats.
- **No separate file service.** Uploads are stored on local disk under `UPLOAD_DIR`.

## License

All rights reserved, view only. See [LICENSE](LICENSE).
