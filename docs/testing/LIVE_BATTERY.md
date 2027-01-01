# Live battery

Automated tests that play a small season the way people do: the real site, the real login page, two people (TEST_Ana and TEST_Ben) in two separate browsers, on a desktop and a phone screen. Nothing is mocked and no step may be skipped, so a step that cannot be done is a failure.

## What it plays

1. Someone who is not signed in gets the login page, not the league, the team or the wallet.
2. A wrong password is refused.
3. Ana and Ben sign in through the login page.
4. Ana makes a league. Ben finds it in the Clubhouse and joins.
5. Ben signs fifteen players, free of charge. They are still there after a reload.
6. Ben swaps one player for another. While matches are on, it checks that the market is shut instead.
7. Ben gives the armband to another player, and it is still his after a reload.
8. Ben brings his other goalkeeper on, and the eleven is still that after a reload. While matches are on, players who have started are locked, and 7 and 8 check that.
9. Both are in the league table.
10. A Room message reaches the other person live, then is deleted for both.
11. A bet is made with one sentence, answered with one tap, declared and agreed, and the winner gets both stakes. While it is open, its link shows the bet and its picture to WhatsApp, and the app to people. Once it has paid, the app shows the picture of the result.
12. Who scores most this round: both are in with one tap, and the coins come back when it is called off. What it pays is for the season tests, because a real round takes days. Without a round to come in the calendar it checks that the bet is not offered.
13. Nothing crashed and no database call was refused on the way.

Not played on the live site: match scoring, draft leagues, Formula 1, tennis and sign-up. The season tests play those on a throwaway database (`e2e/season/`).

## Where it runs

`.github/workflows/live-battery.yml` runs it on every preview Vercel builds, and on the live app after each release. It can also be started by hand from the Actions tab. Once a week `weekly.yml` plays it on the live app as an iPhone, in Safari's engine; the two never run at the same time. Until the password secret exists it shows as skipped, with a warning. By hand from a terminal:

```bash
LIVE_URL=https://... TEST_PEOPLE_PASSWORD=... npm run test:live
```

`npx playwright test` never picks it up: it has its own config, `playwright.live.config.js`.

## Why it is safe on the production database

There is one database, and previews use it too.

- **It has no admin key.** It holds the password of the TEST_ people and nothing else, so the database's row rules give it the reach of any ordinary player.
- **It stays in its own corner.** Everything happens in `TEST_Clubhouse`, in leagues named `TEST_auto_*`. Nobody outside that Clubhouse sees them.
- **It cleans up.** Each run removes its league, its message and its bets, also after a failure. `clean_up_my_test_run` (migrations 328 and 357) does this, and only for a TEST_ account: `TEST_auto_*` leagues it made with no real person in them, and its own "Test bet" and "Who scores most" bets with nobody but TEST_ accounts in them. A bet that a failed run left open is cancelled first, so the coins come back. `tests/unit/clean-up-test-run.test.js` guards that. Leagues left by a crashed run go with the next one.
- **What stays behind:** the accounts, `TEST_Clubhouse`, and the coin history of the two. Coins only go from one to the other, so they do not run out.

The accounts count in any statistic that counts all users.

## Setting it up

1. Apply migrations 328 and 357 and deploy `process-transfer`, which has to accept preview addresses.
2. Make the accounts: `npm run test:league -- setup --tournament 1593 --yes`. It prints the password.
3. In GitHub, Settings > Secrets and variables > Actions, add `TEST_PEOPLE_PASSWORD`.
4. If Vercel asks for a login on previews, add `VERCEL_AUTOMATION_BYPASS_SECRET` too (Vercel > Settings > Deployment Protection > Protection Bypass for Automation).

Steps 1 and 2 change production and need the owner's approval each time (CLAUDE.md).

## When it fails

The job's log names the step. Nothing in the app is wrong when the database stood still for a moment: then `cron.job_run_details` says `job startup timeout` in the same minute (DB-STALL-1 in [BACKLOG.md](../../BACKLOG.md)). Run the job again, once. A `500` from a database call usually means the database was too busy to answer in time: see whether something heavy was running against production at that moment before looking for a bug (on 2026-12-26 it was a second test run). Pictures of both screens are attached to the run for 7 days. The repo is public, so there are no traces or page dumps.

---

Last Updated: 2027-01-01
