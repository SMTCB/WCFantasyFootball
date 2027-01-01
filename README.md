# Clubhouse

A web app where friends play fantasy sports together: football leagues, Formula 1 and tennis predictions, bets with virtual coins, a group chat and a daily newspaper. It was built under the names Forza Fantasy League and Frontrow, and some files still use them.

**Live app:** https://wc-fantasy-football.vercel.app

| Part | Built with |
|---|---|
| App | React 19, Vite 8, Tailwind CSS 4, on Vercel |
| Data, sign-in, live updates, server programs | Supabase (PostgreSQL, Auth, Realtime, Edge Functions in Deno) |
| iPhone and Android | Capacitor 8, in `ios/` and `android/`; not in the stores yet |

## Start here

| I want to | Open |
|---|---|
| Understand the app: every feature, its promises, rules and tests | [docs/architecture/BLUEPRINT.html](docs/architecture/BLUEPRINT.html) |
| Know how quality is kept, and what the December 2026 clean-up changed | [docs/architecture/QUALITY_GUIDE.html](docs/architecture/QUALITY_GUIDE.html) |
| Find a document | [DOCS_MAP.md](DOCS_MAP.md) |
| See what is still to do | [BACKLOG.md](BACKLOG.md) |
| Work in this repository | [CLAUDE.md](CLAUDE.md) |
| Run it on my computer | [docs/reference/LOCAL_DEVELOPMENT.md](docs/reference/LOCAL_DEVELOPMENT.md) |

## Quick start

```bash
npm install
cp .env.example .env.local   # then fill in the Supabase address and public key
npm run dev                  # http://localhost:5173
```

`VITE_AUTH_ENABLED=false` opens the app without a login, as one made-up user. Any other value uses the real login.

## How it is put together

```
src/screens      one file per page of the app
src/components   the parts of a page, in a folder per feature
src/hooks        reading and saving data
src/lib          rules and calculations, without a database
api, middleware.js    what a chat such as WhatsApp shows of a bet link, and the maintenance page (on Vercel)
supabase/functions    server programs, such as the points count
supabase/migrations   every change to the database, numbered
e2e, tests            the automated tests
docs                  documentation
```

Look and colours come from the variables at the top of `src/index.css`; the name of the app from `src/lib/brand.js`.

## Going live

A pull request to `main` runs every check. Once merged, Vercel puts the app live by itself. Two things do not go live by themselves, and both need the owner's approval: programs in `supabase/functions/` and changes in `supabase/migrations/`. See [CLAUDE.md](CLAUDE.md).

Last Updated: 2027-01-01
