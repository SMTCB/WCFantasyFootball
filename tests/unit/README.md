# Unit / Integration Test Harness (B2 — TEST-1)

**Purpose:** The database functions, access rules and calculations. Run against an ephemeral local Postgres — no production reads.

---

## Quick start

```bash
# 1. Start the local Postgres (defined in docker-compose.yml)
docker compose up -d db

# 2. Load the schema, the newer migrations and the test data
node tests/unit/setup.js

# 3. Run the tests
npm run test:unit
```

---

## The files

| File | What |
|---|---|
| `*.test.js` | One file per subject, named after it |
| `setup.js` | Loads the structure, the newer migrations and the test data. GitHub uses it too |
| `bootstrap.sql` | Stands in for the parts of Supabase that plain Postgres lacks |
| `seed.sql` | The test data: 2 leagues, 4 teams, matches, a bet, an auction, coins |
| `helpers.js` | The connection, signing in as someone, calling a function |

---

## Design decisions

- **Node built-in test runner** (`node:test` + `node:assert`) — zero new dependencies.
- **`pg` client** (already a transitive dep via `@supabase/supabase-js`) — raw SQL calls to exercise real RPC/RLS semantics, not a mocked client.
- **Ephemeral DB** — each test file runs inside a transaction that is rolled back after the file completes, so tests are fully isolated and the seed state is restored between files.
- **`--test-concurrency=1`** — Node's test runner parallelizes across files by default. Because every file's transactions operate on the same fixed seed row IDs (e.g. `SQUAD_A`/`SQUAD_B`), two files updating those rows at the same time can deadlock (Postgres error `40P01`) even though each file is internally correct. Running files serially avoids this; it costs ~1.5s total, not worth trading for parallel speed.
- **No Supabase CLI required** — the docker-compose Postgres is vanilla `postgres:15-alpine`. Extensions that Supabase adds (pgcron, pg_net, auth schema) are either stubbed in `bootstrap.sql` or skipped for tests that don't need them. SECURITY DEFINER functions that need `auth.uid()` are tested via a `SET LOCAL role` session variable set in `helpers.js`.
- **Vitest is only for the app's own parts** (`tests/components/`), which need a browser-like page.

---

## In GitHub

The `Unit Tests` job in `.github/workflows/ci.yml`, on every pull request. What belongs here and what does not: [TESTING_STRATEGY.md](../../docs/testing/TESTING_STRATEGY.md).

Last Updated: 2026-12-27
