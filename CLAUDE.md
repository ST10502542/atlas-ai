# CLAUDE.md
<!-- Software Factory rulebook. Keep 100-300 lines. Every time an agent makes a surprising mistake, add the rule that would have prevented it. -->

## Product
[one sentence: what this is and who it's for]

## Stack
[filled by the factory from .pipeline/stack.md]

## Commands
dev: [ ]
build: [ ]
typecheck: [ ]
lint: [ ]
test: [ ]
migrate: [ ]

## Architecture rules
- Business logic lives in services. API routes stay thin.
- Backend dirs: [ ]   Frontend dirs: [ ]   Tests: [ ]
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

## Deeper docs
- docs/architecture.md
