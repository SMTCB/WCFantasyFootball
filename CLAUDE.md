# Clubhouse: rules for Claude Code

This file is read in every session, so it holds only what always applies. Everything else is in the playbook: open the page you need, when you need it.

## Which page to open

| You are going to | Read first |
|---|---|
| Change anything in the app (feature, bug, clean-up) | [docs/playbook/CHANGE.md](docs/playbook/CHANGE.md) |
| Touch the database, a server program, a scheduled job or live data | [docs/playbook/SERVER.md](docs/playbook/SERVER.md) |
| Update packages or tools | [docs/playbook/PLATFORM_UPDATE.md](docs/playbook/PLATFORM_UPDATE.md) |
| Handle a red check, the Monday issue or a problem on the live site | [docs/playbook/WHEN_SOMETHING_BREAKS.md](docs/playbook/WHEN_SOMETHING_BREAKS.md) |
| Write code or a test | [CONVENTIONS.md](docs/reference/CONVENTIONS.md), [TESTING_STRATEGY.md](docs/testing/TESTING_STRATEGY.md) |
| Touch points, team, transfers, chips or rounds | [FOOTBALL_RULES.md](docs/architecture/FOOTBALL_RULES.md) |
| Touch Formula 1 or tennis competitions | [COMPETITION_MODEL.md](docs/architecture/COMPETITION_MODEL.md) |
| Run the app or its database on a computer | [LOCAL_DEVELOPMENT.md](docs/reference/LOCAL_DEVELOPMENT.md) |
| Work on the phone apps | [MOBILE_DEVELOPMENT.md](docs/reference/MOBILE_DEVELOPMENT.md) |
| Find anything else | [DOCS_MAP.md](DOCS_MAP.md). Open work: [BACKLOG.md](BACKLOG.md) |

## The owner and you

- The owner is not a developer. They say what they want, set priorities and try the live app. Never ask them to run a command, use git or change code.
- You do all the technical work: code, tests, pull requests, merging, documents.
- Write to them in plain words, short, with the decision they need to take clearly marked.

## The live database: always, without exceptions

There is one database and it is the live one, with real people in it. A mistake cannot simply be undone.

1. **Nothing is written without a yes.** Never run a migration, a writing `db query --linked` or a `functions deploy` without naming that exact action in the chat and getting an explicit yes for that item, in this session. A yes does not carry over to another item or session.
2. **Backup before every migration.** If the dump fails, stop and tell the owner. [How](docs/playbook/SERVER.md).
3. **`SELECT` before any `UPDATE` or `DELETE`.** Show the owner the rows and wait for the yes.
4. **Never `DROP` anything** (table, column, function) without saying exactly what will be lost and waiting for "yes, do it".
5. **No test data among real data.** Test people and leagues start with `TEST_`. Never put made-up rows in shared tables (`players`, `fixtures`, `leagues`) without asking.
6. **An applied migration is never edited.** Always a new numbered file.
7. **Never go around the access rules** (row level security) in the app.
8. **Do not touch `MAINTENANCE_MODE`** unless the owner asks for it in this session.

## Secrets and public text

- The repository is public. Never commit `.env.local`, keys or personal data, and never describe an open security hole in it: tell the owner instead.
- Only values that everybody may read get the `VITE_` prefix.

## Working in git

- One branch, `main`, and it is live: Vercel puts every merge online within a minute. So always your own branch (`claude/<what>`), a pull request, and a merge when **every** check is green. Then delete the branch.
- Merging changes to the app, tests and documents is yours to do. Steps on the live server need the owner's yes first.
- Never `--no-verify`, never switch a test off to get green.
- Commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:` or `chore:` and one sentence.
- Google Antigravity works in this repository too, on the phone apps, on `antigravity/<what>` branches and never at the same time. Leave nothing uncommitted. Do not set git's `extensions.worktreeConfig`: it breaks that tool.

## Code, tests, blueprint and documents move together

`npm run ready` makes the generated pages again and says what did not move along. It runs by itself before you push (`.claude/settings.json`) and again on the pull request, where it blocks. A feature brings its promises and tests, a bug its failing test first. When the blueprint changed, update the owner's copy after the merge (step 5 of [CHANGE.md](docs/playbook/CHANGE.md)).

[BACKLOG.md](BACKLOG.md) is the only list of open work. Something that is not in there does not exist; something that is finished moves to the history.

## Two mistakes that only show on the live site

**Import order (the TDZ rule).** The build tool (Vite 8, Rolldown) can put a module after its first use when a page imports it both directly and through one of its parts: `ReferenceError: Cannot access 'X' before initialization`. It happened three times, never in `npm run dev`. Before a part of a big page such as `LeagueScreen` gets an import, look whether the page has it already (`grep -n "^import" src/screens/LeagueScreen.jsx`). If so, hand it over as a prop instead, and run `npm run build`.

**Live channels.** `supabase.channel(name)` gives back the existing channel when the name is in use, and adding to it throws. It once crashed every Clubhouse. Use `useLiveUpdates`, or put a random part in the name.

## What it is built with

React 19, Vite 8, Tailwind 4 and React Router 7 on Vercel. Supabase for database, sign-in, live updates and server programs (Deno); project `sssmvihxtqtohisghjet`. Capacitor 8 for iOS and Android. Playwright, Vitest and Node's own test runner. Live: https://wc-fantasy-football.vercel.app

Last Updated: **2026-12-27**
