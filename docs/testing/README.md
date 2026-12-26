# Testing docs and test files

The index for everything test-related. The approach itself (tiers, what each one proves, what CI runs) lives in [TESTING_STRATEGY.md](TESTING_STRATEGY.md); this page says where things are.

---

## The docs in this folder

| Doc | What it is |
|---|---|
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md) | The current approach: component tests, Tiers 1 to 4, the CI job map, how to run each layer locally |
| [LIVE_BATTERY.md](LIVE_BATTERY.md) | Automated season played on previews and the live app by two TEST_ people: what it covers, why it is safe, set-up |
| [TENNIS_MODULE_TEST_PLAN.md](TENNIS_MODULE_TEST_PLAN.md) | Manual test plan for the tennis module (Player's Box, rosters, QF captain, ATP Finals) |
| [F1_MODULE_TEST_PLAN.md](F1_MODULE_TEST_PLAN.md) | Manual test plan for the F1 module (Paddock, race picks, season bets, scoring) |

Archived on 2026-11-22, kept as history: the June 2026 manual playbook and its session results, in [../archive/testing-2026-06/](../archive/testing-2026-06/). They describe screens that no longer exist.

---

## Where the tests are

| Folder | Runner | Command | What |
|---|---|---|---|
| `tests/components/` | Vitest, jsdom, React Testing Library | `npm run test:components` | React components and front-end helpers, no database. Config: `vitest.config.js` |
| `tests/unit/` | `node --test` | `npm run test:unit` | SQL functions and pure scoring/draft logic against a throwaway Postgres. Setup: `tests/unit/README.md` |
| `e2e/platform.spec.js` | Playwright against a local Supabase | `npm run test:e2e:local -- screens` | Every screen opens in demo mode and is not empty, desktop (1440×900) and phone (375×812). 69 tests × 2 = 138 |
| `e2e/season/` | Playwright with real sign-in against a local Supabase | `npm run test:e2e:local -- season` | A whole round: teams, captain, kick-off, live points, settlement by the real `calculate-scores`. Totals are worked out by hand in the spec |
| `e2e/*.spec.js` (the rest) | Playwright against a local Supabase | `npm run test:e2e:local -- journeys` | Sign-in, RLS, multi-user and Edge Function flows on seeded data |
| `e2e/live/` | Playwright on the real site | runs by itself after each deployment | A small season with real logins, see [LIVE_BATTERY.md](LIVE_BATTERY.md) |
| `scripts/rehearse-schema.sh` | psql | `bash scripts/rehearse-schema.sh <migration.sql>` | Does a new migration apply on top of production's schema |
| `scripts/test-league.mjs` | node | `npm run test:league -- status` | Makes or removes a `TEST_` clubhouse, league and three accounts for trying the app by hand. See [Testing on the live site](TESTING_STRATEGY.md#testing-on-the-live-site) |
| `scripts/TEST_pilot_gate.js` | node | `node scripts/TEST_pilot_gate.js` | Six read-only health checks against production. Never in CI |

### The local full-stack specs (`npm run test:e2e:local`)

`scripts/e2e-local.mjs` runs `npx supabase start` (a no-op if the stack is already up), loads `supabase/schema.sql` and `supabase/seed.sql`, applies the migrations listed in its `PENDING_MIGRATIONS`, and runs Playwright with the local URL and keys.

| Spec | Area |
|---|---|
| `auth-screen.spec.js` | Sign-in form rendering and validation |
| `autofill-draft-classic.spec.js` | Auto-fill on a classic EPL league |
| `bet-lifecycle.spec.js` | League bet: create, answer, resolve, RLS on creation |
| `challenge-screen.spec.js` | Challenge screen smoke |
| `draft-allocation-e2e.spec.js` | Draft league from creation to allocation |
| `draft-list.spec.js` | Draft player list |
| `draft-mode-complete.spec.js` | Draft lottery run as a commissioner |
| `erase-account.spec.js` | Account erasure against local Supabase Auth, `TEST_` users only |
| `f1-screens.spec.js` | F1 screens, race pick, Paddock join, `score-f1-race` |
| `p2p-challenge-lifecycle.spec.js` | Coin bet between two members: create, accept, declare, confirm |
| `scoring.spec.js` | Live Centre structure |
| `settings-screen.spec.js` | Settings screen smoke |
| `tennis-screens.spec.js` | Tennis screens, roster, QF captain, Player's Box join, `score-tennis-tournament` |
| `trophy-cabinet-screen.spec.js` | Trophy Cabinet smoke |
| `wallet-screen.spec.js` | Wallet, and the mock coin purchase |

Helpers: `e2e/screen.js` (opens a screen and fails if it is empty or crashed), `e2e/supabase-helpers.js` (clients and sign-in), `e2e/supabase-target.js` (refuses to run without an explicit target, so nothing hits production by default), `e2e/fixtures/` (older seed SQL and the My Team mock).

---

## Before you push

```bash
npm run lint
npm run test:components
npm run test:e2e:local -- screens   # needs Docker
npm run build          # the Rolldown TDZ check; see CLAUDE.md
```

CI runs all of these plus the unit tests, the schema rehearsal and the local full-stack specs on every PR. GitHub has no required checks on `main`; the rule is to merge only when every job is green.

---

## Related

- [TESTING_STRATEGY.md](TESTING_STRATEGY.md)
- [../deployment/DOCKER_LOCAL_DEV.md](../deployment/DOCKER_LOCAL_DEV.md) — Docker and Supabase CLI setup for the local stack
- [../../CLAUDE.md](../../CLAUDE.md) — test-before-push steps, DB approval rules
- [../../BACKLOG.md](../../BACKLOG.md) — open test gaps (CODE-4, TEST-P2P-1, DB-260)

Last Updated: 2026-12-26
