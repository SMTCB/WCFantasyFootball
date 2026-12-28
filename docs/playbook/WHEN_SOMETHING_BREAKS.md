# Playbook: when something breaks

## A check on a pull request is red

Read the log and find the cause. "It sometimes fails" is not a cause.

1. Is it red on `main` too? Then it is not this change; fix it separately and say so.
2. Repeat it on your computer, many times, slowly, or with an answer from the server that fails once.
3. Fix the cause with a test that failed before. At most one new try of the same run, and only when the cause is shown to be outside the app and the test.
4. Never switch a test off, loosen it or skip it to get green.

| Check | Usually |
|---|---|
| Blueprint | `npm run ready` says what to do |
| Security | A server program that is not deployed yet ([SERVER.md](SERVER.md)), a hole in a package ([PLATFORM_UPDATE.md](PLATFORM_UPDATE.md)), or files that import each other in a circle |
| Schema Rehearsal | The migration does not fit the live structure |
| E2E Tests, Play a season | A real difference for people. The pictures are with the run, and the summary names the features |

## The Monday run opened an issue

The issue names the parts, its page the features. Same steps. Red only on the iPhone: look at it in Safari's engine itself before deciding that the test is wrong. Where WebKit cannot be installed, the image `mcr.microsoft.com/playwright:v<our version>-noble` has it. A fix can be tried by starting the weekly run on its own branch. The next good run closes the issue by itself.

Claude looks at the result every Monday morning by a scheduled task, also when all is well, and updates the packages on the first Monday of the month. Steps on the live server still wait for the owner's yes.

## Something is wrong on the live site

1. **How bad?** Points, coins or teams wrong, or nobody can get in: at once. The blueprint says for each feature what happens if it breaks.
2. **Look, without changing anything:** `node scripts/TEST_pilot_gate.js`, the logs of the server programs, the notices of the app admin. See [OBSERVABILITY_STRATEGY.md](../deployment/OBSERVABILITY_STRATEGY.md).
3. **Did a release cause it?** Undo that pull request with a new one. The app is back in minutes. A server program or migration goes back with the way back that was prepared, after the owner's yes.
4. **Repair data** only as in [SERVER.md](SERVER.md): show the rows, wait for the yes, save them, change them.
5. **Afterwards:** a test that would have caught it, the missing promise in the blueprint, one line in the history, and a short message to the owner about what happened and who noticed.

Last Updated: 2026-12-28
