# Playbook: database, server programs and live data

There is one database, and it is the live one. Nothing here happens without the owner's yes **for that exact step, in this session** (see the safeguards in [CLAUDE.md](../../CLAUDE.md)).

## A migration

1. Write a new file `supabase/migrations/<next number>_<what>.sql`. `ls supabase/migrations | sort -n | tail` gives the number. Never edit an applied one.
2. Add it to `PENDING_MIGRATIONS` in `scripts/e2e-local.mjs`, so every test runs with it, and write its test.
3. Rehearse: `bash scripts/rehearse-schema.sh <file>`. The **Schema Rehearsal** check does the same.
4. Write the way back (the old function, the old rows), keep it in `supabase/way-back/` under the same name, and try it on the test database.
5. Ask the owner: what it does, which rows it touches, how to undo it.
6. After the yes, make a backup: `npx supabase db dump --linked > backups/pre_migration_$(date +%Y%m%d_%H%M%S).sql`. If that cannot run, stop and tell the owner. They may accept, for that migration, today's automatic backup plus a saved copy of the rows it touches plus the tried way back. From Claude's cloud environment the dump does not run (seen on 2027-01-01), so there ask for that replacement in the same question as the yes of step 5.
7. Apply it, then read back that it did what it should.
8. Add it to [MIGRATION_LOG.md](../architecture/MIGRATION_LOG.md) with the date. If it is on an open pull request, merge that soon: the live database is now ahead of `main`.

Good to know:

- Changing the default values of a function's parameters means dropping and making it again, with its `GRANT`s. A drop needs its own yes.
- A new function is open to everybody until you close it: `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated`.
- A new table needs access rules (row level security) in the same migration.

## The leagues stay as they are

Until the Champions League season is over, work on the bets between friends changes nothing in the leagues (the owner, 2027-01-01). So for every step of that work on the live database:

1. Not on a day with matches.
2. Right before it: `node scripts/league-guard.mjs save`. It only reads. It keeps a fingerprint of every function, trigger, access rule, table and timed job, and of the points, budgets, teams and league bets.
3. Right after it: `node scripts/league-guard.mjs compare`. It must end with **CHANGED OUTSIDE THE BETS BETWEEN FRIENDS: none**, or name only what you told the owner beforehand that the step would change. Anything else: take the step back, then look.
4. Data of people may differ because somebody made a transfer in those minutes. Check that it was that.

It needs `SUPABASE_ACCESS_TOKEN`, like every `supabase` command.

## A server program

`supabase/functions/` is not deployed by a merge.

1. Test it in the season tests, which run the real program.
2. Ask the owner, naming the program.
3. `npx supabase functions deploy <name> --project-ref sssmvihxtqtohisghjet`. A change in `_shared/` means every program that uses it.
4. `npm run update:checksums` and commit. **The Security check is red until the live program and the code are the same.**
5. Look in the logs that the first real run went well.

One program that calls another has to pass its key itself, in an `Authorization` header: the newest library does not do that for the newer kind of key. A test only shows this when it runs the program through `runFeed` or `runFor` in `e2e/season/football.js`.

Deploy before the merge when the new app needs it and the old app can live with it; otherwise right after.

## Changing live data by hand

1. `SELECT` the exact rows and show them to the owner. Wait for the yes.
2. Save those rows to `backups/` (never committed).
3. Change them, in one transaction, and read them back.

Reading is free: `npx supabase db query --linked "SELECT …"`. Test data on the live site always starts with `TEST_`.

## Settings outside the code

- Secrets of the server programs: in Supabase, never in Vercel and never in a chat.
- In Vercel only `VITE_…` values, which everybody can read. A change there needs a new deployment.
- `MAINTENANCE_MODE`: only when the owner asks.

## Every year

New tournament: [ADDING_A_NEW_TOURNAMENT.md](../deployment/ADDING_A_NEW_TOURNAMENT.md). Formula 1 season: [ADDING_A_NEW_F1_SEASON.md](../deployment/ADDING_A_NEW_F1_SEASON.md). Tennis: [ADDING_A_NEW_TENNIS_TOURNAMENT.md](../deployment/ADDING_A_NEW_TENNIS_TOURNAMENT.md). The feeds and jobs: [DATA_PIPELINE_RUNBOOK.md](../deployment/DATA_PIPELINE_RUNBOOK.md).

Last Updated: 2027-01-01
