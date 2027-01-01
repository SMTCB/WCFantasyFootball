# Playbook: any change, from start to live

For every feature, bug fix or clean-up. Steps in **bold** are checked by a machine; the others depend on whoever does the work.

## 1. Before writing code

1. Start from the newest `main` on your own branch.
2. Look the work up in [BACKLOG.md](../../BACKLOG.md) and in the git history: is it already done?
3. Find the feature in the [blueprint](../blueprint/blueprint.json): its promises, rules, tests and what else it affects. For a shared table or function also [CODE_MAP.md](../architecture/CODE_MAP.md).
4. Read what the area needs: [FOOTBALL_RULES.md](../architecture/FOOTBALL_RULES.md) for points, team, transfers, chips and rounds; [COMPETITION_MODEL.md](../architecture/COMPETITION_MODEL.md) for Formula 1 and tennis; the guides in `docs/deployment/` for a new tournament or season. How code is written: [CONVENTIONS.md](../reference/CONVENTIONS.md).

## 2. Doing it

| The change is | The test comes | The blueprint |
|---|---|---|
| A new feature | With it, one for each promise | New promises, rules, code and tests |
| Other behaviour | Changed first, so it fails, then the code | The promise or rule changes too |
| A bug | First, and it fails; then the fix | A new promise, if none covered it |
| A clean-up without a difference for people | Before it, where the old code had none | The new files get their feature |

- Which kind of test: [TESTING_STRATEGY.md](../testing/TESTING_STRATEGY.md#which-kind-for-a-new-test).
- Break the feature on purpose once and see the new test fail.
- Everything found on the way (a rule nobody wrote down, a promise that does not hold) goes into the blueprint and, when still open, the backlog. **Never write an open security hole in this repository: it is public.** Tell the owner.
- Server program, database or live data: [SERVER.md](SERVER.md). Packages and tools: [PLATFORM_UPDATE.md](PLATFORM_UPDATE.md).

## 3. Before sending it

```bash
npm run ready                 # makes the generated pages again and says what did not move along
npx eslint . --quiet
npm run test:components
npm run build                 # some import mistakes only show here
```

Then the tests near the change: `npm run test:unit`, `npm run test:e2e:local -- screens` (or `journeys`, `season`). All of them run on the pull request.

`npm run ready` refuses, and so does the **Blueprint** check on the pull request:

- **code or a test that belongs to no feature, or a promise whose test is gone;**
- **an app change without any test.** When none is needed, say why in a commit message: `No test needed: <why>`;
- **a new migration that is not in the test list or the migration log;**
- **a change to the league bets, until the Champions League season is over.** A bug in them can be fixed with the owner's yes: `League bets may change: <why>` in a commit message;
- **a document that is not in [DOCS_MAP.md](../../DOCS_MAP.md), or a link that leads nowhere;**
- **generated pages that are out of date** (blueprint, code map, backlog page, map page).

By hand, in the same pull request: delete the finished row from BACKLOG.md and add one line to the [history](../archive/BACKLOG_HISTORY_2026-11-12.md); correct every document that describes what changed.

## 4. Pull request and merge

1. Say what changes for people, in plain words. One subject.
2. Read the comment "What this change touches".
3. **Merge only when every check is green.** Red: [WHEN_SOMETHING_BREAKS.md](WHEN_SOMETHING_BREAKS.md).
4. Squash, and delete the branch.

## 5. After the merge

The app goes live by itself, and a small season is played on the live site. By hand:

- Look that the release arrived and the live season passed.
- Server programs and migrations do not go live by themselves: [SERVER.md](SERVER.md).
- When `BLUEPRINT.html` changed, update the owner's copy, https://claude.ai/artifact/8f8EjRmagkZ15rnbKHQj7e, with the file from `main`.
- When the Notion board is connected, move its card to Done. BACKLOG.md decides when they differ.
- Tell the owner in a few plain sentences: what is different, what is left, what they need to decide.

Last Updated: 2027-01-01
