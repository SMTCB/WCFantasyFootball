# How the app is tested

**The goal:** every promise the app makes to people has a test that fails when the promise is broken, and the important ones are tested the way people use the app. The list of promises is the [blueprint](../architecture/BLUEPRINT.html). A picture of the whole approach, in plain words: [QUALITY_GUIDE.html](../architecture/QUALITY_GUIDE.html).

---

## What runs when

| When | What | About |
|---|---|---|
| Every pull request | All the kinds below, in Chrome, on throwaway databases. Then the live battery on the preview site | 5 to 10 min |
| Every release | The live battery on the live site | 4 to 9 min |
| Every Monday, 03:17 UTC | `weekly.yml`: the browser tests in Safari's engine at iPhone size, the season on the live site the same way, and the Chrome tests without second chances, so a test that only sometimes passes shows up. Also known holes in packages. A failure opens an issue in GitHub | up to an hour |

After a merge, nothing runs twice: a job is skipped when the merged files are exactly the ones its pull request was tested with.

---

## The kinds of tests

| Kind | Where | What it proves | Command | Check in GitHub |
|---|---|---|---|---|
| Small parts | `tests/components/` | A part of a page, or a rule in `src/lib/`, by itself. No database | `npm run test:components` | Lint |
| Database and calculations | `tests/unit/` | The database functions, access rules and points, on a real empty Postgres | `npm run test:unit` | Unit Tests |
| Screens | `e2e/platform*.spec.js` | Every page opens with something on it and works, on a computer and at 375 pixels, as a made-up user | `npm run test:e2e:local -- screens` | E2E Tests (screens) |
| Journeys | the other files in `e2e/` | Sign-in, bets, drafts, F1 and tennis screens with sample data | `npm run test:e2e:local -- journeys` | E2E Tests (journeys) |
| A season | `e2e/season/` | Several people with real sign-in play whole rounds with the real server programs. Every total is worked out by hand in the test | `npm run test:e2e:local -- season` | E2E Tests (season) |
| Migrations | `scripts/rehearse-schema.sh` | A new migration applies on top of the live structure | `bash scripts/rehearse-schema.sh <file>` | Schema Rehearsal |
| Live battery | `e2e/live/` | A small season on the real site ([LIVE_BATTERY.md](LIVE_BATTERY.md)) | runs by itself | Play a season |

Three more checks are not tests but block mistakes: **Blueprint** (code, tests, blueprint, documents and migration list moved along, see [the playbook](../playbook/CHANGE.md#3-before-sending-it); a comment on the pull request says what the change touches), **Build** and **Security** (known holes in packages, circular imports, live functions equal to the code).

GitHub does not stop a merge when a check is red until the owner switches that on (CI-GATE-1 in [BACKLOG.md](../../BACKLOG.md)). Until then the rule is: merge only when everything is green.

### Which kind for a new test

Take the smallest one that would really fail if people lost something:

1. A calculation or a rule: a small test.
2. A database function or access rule: a database test.
3. Something a person does on a page: screens, with answers from the server that the test chooses, also the bad ones (refused, slow, unreadable).
4. Something between two people, or between the app and a server program: the season.

What a smaller test proves already is not checked again in a bigger one.

---

## Rules for tests

1. **A test must be able to fail.** On 2026-12-26 the browser tests were pointed at a blank page and 42 of the 46 in three files still passed. So no `if (visible)`, no `.catch(() => {})` around a check, no "or nothing is shown". Open pages with `openScreen` (`e2e/screen.js`), which fails on an empty or crashed page. Before merging a new test, break the feature on purpose and see it fail.
2. **A bug gets its failing test first**, then the fix.
3. **Never switch a test off to get green.** A test that sometimes fails has a cause: find it.
4. **Names are sentences** about what a person can count on. The blueprint links to the beginning of the name, so changing a name means changing the link.
5. **The live database is for the live battery only.** The other tests refuse to run without an address you name (`e2e/supabase-target.js`), and must never be pointed at it.
6. **Test people and leagues start with `TEST_`**, everywhere.
7. **When a new way replaces an old one, test the new one in full.** What people do with it goes in the new tests before the old ones are taken out.
8. **Players in test data have a price.** A player without one skips the budget rule, and the test would pass for the wrong reason.

---

## How the throwaway database is made

`scripts/e2e-local.mjs` starts Supabase in Docker and loads `supabase/schema.sql`, then the newer migrations in its list `PENDING_MIGRATIONS`, then the sample data. The database tests read the same list (`tests/unit/setup.js`). **A new migration must be added to that list**, or the tests run on an older database than the app's.

The server programs in the season tests are the real ones. Only the outside world is made up: match data, F1 and tennis results and the newspaper's AI come from the test (`e2e/season/run-function.mjs`).

---

## Trying something by hand on the live site

Use this to try something as real people would. The live app and the preview sites have the real login and the same live database, so everything made there must start with `TEST_`.

`scripts/test-league.mjs` makes three accounts (TEST_Ana, TEST_Ben, TEST_Cleo) with one password, a `TEST_Clubhouse` and a `TEST_League`. It prints an invite link, so you can join with your own account.

```bash
npm run test:league -- status                              # what exists, and which tournaments are open
npm run test:league -- setup --tournament <id> [--draft]   # says what it would make; add --yes to make it
npm run test:league -- remove                              # says what it would delete; add --yes to delete it
```

It needs `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, and has no default target. On the live site `--yes` needs the owner's approval each time. The live battery uses the same accounts: do not run `remove` while it is in use.

`node scripts/TEST_pilot_gate.js` is a read-only health check of the live database: failing jobs, matches stuck before kick-off, players without a price, server errors of the last day.

---

## Related

- [README.md](README.md): what each test file is about
- [../deployment/DOCKER_LOCAL_DEV.md](../deployment/DOCKER_LOCAL_DEV.md): Docker and the local Supabase
- [TENNIS_MODULE_TEST_PLAN.md](TENNIS_MODULE_TEST_PLAN.md), [F1_MODULE_TEST_PLAN.md](F1_MODULE_TEST_PLAN.md): lists for testing by hand

Last Updated: 2027-01-01
