# Running the app on your computer

## What you need

- Node.js 24 or newer (`node --version`)
- Docker, for the browser tests and the database tests
- For the native apps: Xcode 15 or newer (Mac) or Android Studio

## First time

```bash
git clone https://github.com/SMTCB/WCFantasyFootball.git
cd WCFantasyFootball
npm install
cp .env.example .env.local
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (Supabase dashboard, project settings, API). The public key is safe in the app. The service key is not: it never goes in a `VITE_` variable or in a file.

There is one database, and it is the live one. With the real address in `.env.local`, everything you do on your computer happens in the live app. With `VITE_AUTH_ENABLED=false` you only look around as a made-up user.

## Every day

| Command | What it does |
|---|---|
| `npm run dev` | The app at http://localhost:5173, refreshed as you type |
| `npm run lint` | Finds mistakes in the code. Errors block a merge, warnings do not |
| `npm run build` | The version for production. Always run it: some import mistakes only show here (see the TDZ rule in [CLAUDE.md](../../CLAUDE.md)) |
| `npm run test:components` | Tests of small parts, about 10 seconds |
| `npm run test:e2e:local -- screens` | Opens every screen on a throwaway database |
| `npm run test:e2e:local -- journeys` | The other browser tests |
| `npm run test:e2e:local -- season` | Plays a whole round with real sign-in |
| `npm run map` | Updates the code map and the blueprint, and says what no feature owns |

What each test proves: [TESTING_STRATEGY.md](../testing/TESTING_STRATEGY.md). To run the browser tests on something other than the throwaway database you must name the address yourself; nothing points at the live one by default.

## The live database

```bash
npx supabase login
npx supabase link --project-ref sssmvihxtqtohisghjet
npx supabase db query --linked "SELECT forza_id, name, status FROM tournaments;"
```

This reads and writes without any access rules. Writing, migrations and deploying functions need the owner's yes each time: see the safeguards in [CLAUDE.md](../../CLAUDE.md).

## When something is wrong

| What you see | Try |
|---|---|
| The page is empty | The browser console. Often `.env.local` is missing or the server was not restarted after a change |
| Port 5173 is in use | `npm run dev -- --port 3000` |
| The browser tests cannot start | Is Docker running? Then `npx supabase stop` and again |
| Tests worked before and now all fail | The local database stopped: `npx supabase start` |
| "new row violates row-level security policy" | The access rules refuse it. That is usually right: do it as the person who may |
| A native app shows an old version | `npm run build && npx cap sync` |

Last Updated: 2026-12-27
