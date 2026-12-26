# Claude Code — Project Instructions

⚠️ **NOTE TO USER**: This document is instructions FOR Claude Code (the AI). You should NOT need to run any git commands, terminal commands, or technical operations. Claude handles all of that automatically. Your role is to describe what you want built, and Claude manages the development workflow, testing, git operations, and deployment.

---

## 🚨 SINGLE BRANCH — `main` ONLY

**The v2→main cutover executed 2026-07-24 (PR #742, commit `f229b70`). The `v2` branch has been deleted — its content is now in `main`. This repo runs one branch again: `main`.**

**Rules Claude MUST follow — no exceptions:**

1. **All work — pilot bug fixes and platform-redesign work alike — happens on `main`.** Branch from `main` → work → PR → merge → done. There is no second branch to route work to.
2. **GitHub branch protection on `main` is enabled.** Direct `git push origin main` is blocked. All changes require a PR.
3. **The maintenance wall came down 2026-08-30** (`MAINTENANCE_MODE` removed/set false on Vercel, custom Edge Middleware in `middleware.js`) — the site is live and publicly reachable again. **Do not re-enable `MAINTENANCE_MODE` or touch that flag without the user explicitly asking in a current session** — the same standing-approval rule applies in both directions. See [CUTOVER_PLAN.md](docs/platform_revision/CUTOVER_PLAN.md) for the full runbook and history.
4. **If a session references old `v2`-branch workflow** (a stale doc, a memory, a habit from before 2026-07-24) — that guidance is obsolete. Flag it and proceed on `main`.

**🛑 NO SQL / MIGRATIONS / EDGE FUNCTION DEPLOYS WITHOUT EXPLICIT APPROVAL — every session**

Never run a migration, `db query --linked` write, or `functions deploy` without first naming the exact action in chat and getting an explicit "yes, run it" from the user **for that specific item**, in the current session. Approval does not carry across sessions or across items.

---

## 🚀 Quick Navigation — Start Here

| Resource | Purpose |
|----------|---------|
| [DOCS_MAP.md](DOCS_MAP.md) | The one index of all documentation. Read first |
| [BLUEPRINT.html](docs/architecture/BLUEPRINT.html) | Every feature, what it promises users, the test behind each promise, its rules and what else it affects. The hand-kept part is [blueprint.json](docs/blueprint/blueprint.json) |
| [CODE_MAP.md](docs/architecture/CODE_MAP.md) | Which screen uses which tables, functions and tests. Check it before changing a shared table or function |
| [BACKLOG.md](BACKLOG.md) | The single backlog (open items only, P0-P3). Also [Notion BACKLOG](https://www.notion.so/361fe9c7e4c2803c9fc7c898a0c4bbac) |
| [Ways of Working](#ways-of-working) | How Claude Code and you collaborate |
| [Technical Stack](#technical-stack--architecture) | How the app is built |

---

## 🛡️ Pilot Safeguards — READ BEFORE EVERY DB OPERATION

**Context**: This is a single-environment setup (no dev/staging/prod split). The live database IS the pilot database. There is no Point-in-Time Recovery. A bad migration or destructive query cannot be auto-rolled back. Protect user data above all else.

### Rules Claude MUST follow — no exceptions

**1. Backup before every migration**

Before applying any `.sql` migration file to the live DB, always dump a backup first:
```bash
npx supabase db dump --linked > backups/pre_migration_$(date +%Y%m%d_%H%M%S).sql
```
The `backups/` folder is gitignored. If the dump fails, stop and tell the user before proceeding.

**2. SELECT before any UPDATE or DELETE**

Never run a bulk `UPDATE` or `DELETE` without first running the equivalent `SELECT` and showing the user which rows will be affected. Wait for explicit confirmation before executing the write.

```sql
-- Always do this first:
SELECT id, <relevant columns> FROM table WHERE <condition>;
-- Then, only after user confirms: run the UPDATE/DELETE
```

**3. Never DROP without explicit user confirmation**

`DROP TABLE`, `DROP COLUMN`, `DROP FUNCTION` — always pause, describe exactly what will be lost, and wait for the user to say "yes, do it" before executing.

**4. No test data mixed with pilot data**

All test leagues and test users must be clearly labelled (name prefix `TEST_`) or removed before the pilot launches. Never seed fake data into tables that real pilot users share (e.g. `players`, `fixtures`, `leagues`) without confirming first.

**5. Migrations are append-only**

Never modify an already-applied migration file. Always create a new numbered file. This is non-negotiable — editing applied migrations breaks the audit trail and can corrupt the schema state.

---

## 📋 BACKLOG IS SINGLE SOURCE OF TRUTH

**Critical governance rule:** [BACKLOG.md](BACKLOG.md) is the **authoritative** document for:
- 🚀 ALL open issues, bugs, and improvements (prioritized by tier: P0/P1/P2/P3)
- ⏱️ Effort estimates for each item
- Finished work is **not** kept there: it moves to `docs/archive/BACKLOG_HISTORY_2026-11-12.md` when it ships.

**If it's not in BACKLOG.md, it doesn't exist.** All task assignment, prioritization, and planning flows from this single document.

**Tier reference** (from BACKLOG.md):
| Tier | When | Examples |
|------|------|----------|
| **P0 — BLOCKER** | Fix before launch | RLS spoofing, concurrent races, data corruption |
| **P1 — HIGH** | Phase 2a (weeks 1-4 post-launch) | API timeouts, RLS enablement, observability |
| **P2 — MEDIUM** | Phase 2b (weeks 5-12 post-launch) | Performance improvements, deferred logic, betting features |
| **P3 — LOW** | Phase 3+ (3+ months) | Polish, refactoring, documentation |

See BACKLOG.md for the complete prioritized list with effort estimates and implementation guidance.

---

## Ways of Working

### Your Role (Non-Technical User)
✅ **What you do:**
- Describe features you want: "Add user authentication" or "Fix the squad screen layout"
- Review Notion BACKLOG board to see what's open
- Provide direction and priorities: "Do the notifications system next"
- Answer clarification questions when Claude needs them
- Test the live app at https://wc-fantasy-football.vercel.app and report issues

❌ **What you DON'T do:**
- Run git commands (`git pull`, `git push`, `git checkout`, etc.)
- Run terminal commands (`npm install`, `npm run build`, etc.)
- Open code editors or modify code files directly
- Handle database migrations or schema changes manually
- Deploy or manage infrastructure

### Claude's Role (All Technical Operations)
✅ **What Claude does:**
- Read your requirements and translate them to tasks
- Pull latest code from main branch
- Create feature branches automatically
- Write and test code
- Run test suites (E2E, ESLint, build verification)
- Commit changes with clear messages
- Create pull requests on GitHub
- Merge PRs when ready
- Update Notion BACKLOG cards
- Handle all git operations (you never type git commands)

**Result**: You stay focused on product decisions. Claude handles all the technical execution.

---

## Project Overview

**Forza Fantasy League** — Elite fantasy football web + native mobile app.

- **Web app**: React 19 + Vite + Tailwind CSS 4 + Supabase, deployed on Vercel
- **Mobile**: Capacitor iOS + Android (both native projects live in `ios/` and `android/`)
- **Backend**: Supabase (PostgreSQL + Auth + Edge Functions + Realtime)
- **AI platforms**: Claude Code (web/backend) + Google Antigravity (mobile)

---

## Multi-AI Collaboration Protocol

**Two AI platforms share this repo — never simultaneously.**

| Platform | Scope | Branch convention |
|----------|-------|-------------------|
| Claude Code | Web app, backend, infrastructure | `claude/<slug>` |
| Google Antigravity | Mobile — Capacitor iOS/Android | `antigravity/<slug>` |

**Rules**:
- Start every session from clean `main`: `git pull origin main && git status`
- Never commit directly to `main` — always use a feature branch + PR
- Never leave uncommitted changes when handing off between platforms
- Each platform's local files are gitignored (`.claude/worktrees/`, `.antigravity/`, `.gemini/`)

### Claude Code Worktree Note

Claude creates worktrees under `.claude/worktrees/` — ephemeral and gitignored. The `extensions.worktreeConfig` git setting is intentionally **not set**: its presence breaks Google Antigravity's embedded git library. Claude worktrees work fine without it.

---

## Git Workflow & Version Control

### The Two Rules (non-negotiable)

1. **Never commit directly to `main`** — always feature branch → PR → merge
2. **Delete branches immediately after merging** — stale branches accumulate fast

`main` auto-deploys to Vercel. Everything that lands on main ships live.

> ⚠️ **Edge Functions are NOT auto-deployed.** Vercel only builds the React frontend. Any change to a file under `supabase/functions/` must be manually deployed:
> ```bash
> npx supabase functions deploy <function-name> --project-ref sssmvihxtqtohisghjet
> ```
> Always run this immediately after merging a PR that touches `supabase/functions/`. The code is in git but production still runs the old binary until you do.

### Session Pattern

```bash
# 1. Start clean
git pull origin main

# 2. Create feature branch (do this FIRST, before any changes)
git checkout -b claude/description-of-work

# 3. Develop, commit, push
git add <files>
git commit -m "feat/fix/chore: description"
git push origin claude/description-of-work

# 4. Create PR (via gh CLI)
gh pr create --title "..." --body "..."

# 5. Merge PR
gh pr merge <number> --squash --delete-branch

# 6. Pull merged commit, clean up local branch
git checkout main
git pull origin main
git branch -D claude/description-of-work

# 7. Deploy Edge Functions if any supabase/functions/ file changed
#    (Vercel auto-deploys only the React frontend — functions need a manual push)
npx supabase functions deploy <function-name> --project-ref sssmvihxtqtohisghjet
```

Steps 5 and 6 must happen **every time**. Unmerged PRs = app doesn't update on Vercel. Undeleted branches = repo accumulates junk.

### GitHub Auth — `gh` CLI + credential helper (current, since 2026-07-31)

`gh` CLI **is installed** (`/c/Program Files/GitHub CLI/gh`, authenticated as `SMTCB`) — use `gh pr create` / `gh pr merge` directly, per the Session Pattern above. There is no Python urllib fallback anymore and no PAT embedded in the remote URL.

Git push/fetch auth also runs through `gh`: `gh auth setup-git` registered `gh` as the `credential.https://github.com.helper` for `github.com` (global git config), so `origin` is a plain URL —
```
https://github.com/SMTCB/WCFantasyFootball.git
```
— with no token in it. `git push`/`git fetch`/`git clone` transparently use `gh`'s stored OAuth token; nothing else needs configuring. This replaced the previous long-lived classic PAT embedded in the remote URL (`SEC-4`, closed 2026-07-31) — that PAT existed only to serve the now-removed urllib fallback. Classic PATs have no revocation API, so the old token still needs manually revoking at https://github.com/settings/tokens if that hasn't been done yet — check `SEC-4`'s row in BACKLOG.md for status.

If a fresh machine ever needs this set up again: `gh auth login` (interactive) → `gh auth setup-git`.

### Commit Message Format

- `feat: description` — new feature
- `fix: description` — bug fix
- `chore: description` — maintenance (docs, gitignore, cleanup)
- `#XXX: description` — when referencing a BACKLOG item number

### Branch Health — Run Periodically

Stale branches pile up fast. When the branch list gets messy, run:

```bash
# Delete all local branches already merged into main
git branch --merged origin/main | grep "claude/" | xargs git branch -d

# Delete local branches that were squash-merged (not caught above)
git branch | grep "claude/" | grep -v "active-branch-name" | xargs git branch -D

# Delete stale remote branches
git branch -r | grep "origin/claude/" | grep -v "active" | sed 's|origin/||' | xargs -I{} git push origin --delete {}

# Prune stale remote-tracking refs
git remote prune origin
```

### If Branch is Behind Main (after someone else merged)

```bash
git fetch origin
git rebase origin/main
git push --force-with-lease origin claude/your-branch
```

### Worktrees (Claude Code creates these automatically)

Claude Code creates worktrees under `.claude/worktrees/` — these are gitignored and ephemeral. After a session ends, run `git worktree prune` to clean dead refs. Active worktrees are listed with `git worktree list`.

---

## Repository Structure and Documentation

The folder layout and the index of every doc live in **[DOCS_MAP.md](DOCS_MAP.md)**. Read it instead of a tree here (a tree in this file goes stale). Orientation in one glance:

| Path | What |
|------|------|
| `src/` | React app: `screens/`, `components/`, `hooks/`, `lib/`, `context/` |
| `supabase/migrations/` | Numbered SQL migrations. `ls` is the source of truth for the next number |
| `supabase/functions/` | Deno Edge Functions (manual deploy) |
| `e2e/`, `tests/` | Playwright E2E and unit tests |
| `ios/`, `android/` | Capacitor native projects |
| `docs/` | Documentation by topic (see DOCS_MAP.md) |
| `BACKLOG.md` / `BACKLOG.html` | The single backlog and its generated view |

Reading order for a new session: this file, then [BACKLOG.md](BACKLOG.md), then the topic doc for the area you touch ([docs/architecture/](docs/architecture/), [docs/api/](docs/api/), [docs/deployment/](docs/deployment/)). `COMPETITION_MODEL.md` in `docs/architecture/` must be read before touching F1 or tennis competition logic.

---
## Key Commands

```bash
npm run dev              # Dev server (http://localhost:5173)
npm run build            # Production build → dist/
npm run lint             # ESLint (CI-enforced)
npm run test:e2e:local -- screens    # every screen, 138 checks, throwaway local database (needs Docker)
npm run test:e2e:local -- journeys   # the other specs, same kind of database
npm run test:e2e:local -- season     # a whole round with real sign-in and points. All three run in CI on every PR
npm run build && npx cap sync   # Build + sync to native projects
npx cap open ios         # Open Xcode
npx cap open android     # Open Android Studio
```

---

## Supabase Direct DB Access

**Always use `npx supabase db query --linked` for any DB inspection or one-off data fix.**

This runs as the DB owner (bypasses RLS) and works without Docker or a DB password.

```bash
# Read query
npx supabase db query --linked "SELECT * FROM players WHERE tournament_id = '426' LIMIT 5;"

# Write query (UPDATE, INSERT, DELETE — bypasses RLS)
npx supabase db query --linked "UPDATE players SET price = 5.0 WHERE tournament_id = '426' AND price IS NULL;"

# Check cron jobs
npx supabase db query --linked "SELECT jobname, schedule, active FROM cron.job ORDER BY jobname;"

# Multi-statement (use semicolons; last SELECT is returned)
npx supabase db query --linked "UPDATE players SET price = ROUND((RANDOM()*2+4)::NUMERIC,1) WHERE price IS NULL; SELECT COUNT(*) FROM players WHERE price IS NOT NULL;"
```

**When to use this vs other approaches:**
- `npx supabase db query --linked` — ✅ always works for reads AND writes; use this first
- Supabase JS client with anon key — ❌ blocked by RLS for most writes; only use for read-only checks
- Supabase dashboard SQL editor — fallback if CLI is not linked (run `npx supabase link --project-ref sssmvihxtqtohisghjet` first)
- `supabase functions deploy` — only for deploying Edge Functions, not DB queries

**If the CLI isn't linked yet** (new machine / fresh clone):
```bash
npx supabase login                                          # opens browser auth
npx supabase link --project-ref sssmvihxtqtohisghjet       # links to this project
```

**Project ref**: `sssmvihxtqtohisghjet`  
**Supabase dashboard**: https://supabase.com/dashboard/project/sssmvihxtqtohisghjet

---

## Supabase Migrations

Current migration count and full session-by-session pipeline facts have been moved to **[docs/architecture/MIGRATION_LOG.md](docs/architecture/MIGRATION_LOG.md)** to keep this file lean — read it when a task needs historical context on a specific migration, cron job, RLS policy, or past bug fix. Rules that still apply here, always:

- Always create a new numbered migration file — never modify an already-applied one (append-only, non-negotiable — see [Pilot Safeguards](#-pilot-safeguards--read-before-every-db-operation)).
- Check [MIGRATION_LOG.md](docs/architecture/MIGRATION_LOG.md) (or `ls supabase/migrations/` for the true source of truth) for the next free migration number before creating one.
- For current in-flight migration/deploy status, check [TRACKER.md](docs/platform_revision/TRACKER.md) or [BACKLOG.md](BACKLOG.md) — those are the live status docs, not this file.

---

## Capacitor — Mobile Workflow

```bash
# After any web app change you want reflected in the native apps:
npm run build
npx cap sync

# To run on device/simulator:
npx cap open ios      # then Build + Run in Xcode
npx cap open android  # then Run in Android Studio
```

App ID: not settled. `capacitor.config.ts` and Android use `com.forza.fantasyleague`, the iOS bundle ID and the OAuth redirect use `com.fantasykit.forzaedition` (MOBILE-2; changeable until first store submission)  
iOS deployment target: 15.0 · Android minSdk: 26 (Android 8.0) · targetSdk: 36

`src/lib/capacitor.js` — all native plugin init (status bar, splash, app resume). Import `isNative` and `platform` from here for platform-detection anywhere in the app.

---

## Technical Stack & Architecture

### Frontend (Web)
- **Framework**: React 19 with JSX (functional components + hooks)
- **Build Tool**: Vite (ES modules, instant HMR, optimized production builds)
- **Styling**: Tailwind CSS 4 + inline styles for dynamic values
- **Routing**: React Router v6 (11 screens, hash-based for Capacitor compatibility)
- **Real-time**: Supabase Realtime subscriptions (PostgreSQL LISTEN/NOTIFY)
- **State Management**: React Context (AuthContext) + component-level hooks + TanStack Query patterns
- **UI Patterns**: Responsive mobile-first (375px minimum), full-height layouts with safe areas

### Backend (Supabase)
- **Database**: PostgreSQL (15+) hosted on Supabase
- **Authentication**: Supabase Auth (email/password, OAuth ready)
- **Authorization**: Row-Level Security (RLS) policies enforce data isolation per user
- **Functions**: Deno Edge Functions (deployed serverless, written in TypeScript)
- **Webhooks**: Database triggers → HTTP webhooks to functions
- **Crons**: Supabase pgcron for scheduled tasks (draft lottery, daily alerts)
- **Realtime**: PostgreSQL LISTEN/NOTIFY for live chat, score updates

### Mobile (Native)
- **Framework**: Capacitor 8 (cross-platform wrapper)
- **iOS**: Xcode 15+, deployment target 15.0, native Swift/Objective-C for plugins
- **Android**: Android Studio, minSdk 26 (Android 8.0), targetSdk 36
- **Native Plugins**: Status bar color, splash screen, app resume handling
- **Build Sync**: `npm run build && npx cap sync` copies web build → native projects

### DevOps & CI/CD
- **Hosting**: Vercel (auto-deploys from `main` branch, ~30s deployment)
- **CI Pipeline**: GitHub Actions (lint → build → E2E test)
- **Testing**: Playwright. On every PR against a throwaway Supabase (`screens`, `journeys` and `season`); after every deployment the live battery plays a small season on the real site ([LIVE_BATTERY.md](docs/testing/LIVE_BATTERY.md))
- **Git Workflow**: Feature branches (`claude/*`) → PR → merge → delete → main stays stable

### Vercel CLI Access (set up 2026-06-01)

Claude has full Vercel CLI access — authenticated as `smtcb`, project linked to `wc-fantasy-football`.

```bash
vercel env ls                        # list env vars
vercel env add NAME environment      # add env var (pipe value via stdin)
vercel env rm NAME environment --yes # remove env var
vercel deploy --prod                 # trigger production redeploy
vercel logs wc-fantasy-football.vercel.app  # runtime logs
vercel list                          # recent deployments + status
vercel inspect wc-fantasy-football.vercel.app  # deployment details
```

**Current production env vars** (as of 2026-06-01):
| Variable | Environments | Purpose |
|----------|-------------|---------|
| `VITE_AUTH_ENABLED` | Production only | Real login is on unless this is exactly `"false"` (demo mode). Previews leave it unset, so they have the real login **and use the live database** |
| `VITE_SUPABASE_ANON_KEY` | All | Supabase client anon key |
| `VITE_SUPABASE_URL` | All | Supabase project URL |

**Rules:**
- Only `VITE_`-prefixed vars are bundled into the client JS — never add secrets with `VITE_` prefix
- Vercel does NOT auto-redeploy on env var changes — always run `vercel deploy --prod` after changing a var
- `SUPABASE_SERVICE_ROLE_KEY` belongs in Supabase Edge Functions only, not in Vercel (removed 2026-06-01)

---

## Current Implementation Status

### ✅ Completed Features
- **Authentication**: Login/signup with Supabase Auth, session persistence
- **Onboarding**: 4-step wizard for new users, cached to localStorage
- **Squad Building**: 11-player formation validation (1 GK, 3–5 DEF, 2–4 MID, 1–2 FWD)
- **Transfer Market**: Browse all players, filter by position/price, buy/sell
- **League Creation**: Multi-step flow with invite codes, H2H mode only
- **League Standings**: Points table, head-to-head matchup details
- **The Room**: one chat-and-activity stream per Clubhouse (S11, 2026-11-14); realtime messages, tap-to-delete, activity entries merged in. Channels and DMs removed from the UI
- **Live Scores**: Fetch live match data, Joker chip multiplier selection
- **Scoring Pipeline**: Weekly points calculation from Forza Football API
- **Player Status**: Injury alerts, suspension tracking, injury history
- **Design**: Editorial Brandmark, tactical navigation icons, dark theme with gold accents
- **Mobile**: Capacitor wrapper for iOS/Android, responsive layout at 375px+
- **E2E Tests**: see [TESTING_STRATEGY.md](docs/testing/TESTING_STRATEGY.md) for what runs where

### 🚧 In Progress / Planned
- **Trade System**: Submit/approve player swap requests between managers
- **Cup Tournament**: Knockout competitions within leagues
- **Power Tools**: Chip modifiers (Free Hit, Triple Captain, Bench Boost)
- **Draft System**: Fantasy draft with lottery/reverse-order modes
- **Full Mobile App**: Standalone iOS/Android builds (Capacitor compiled)
- **API Data**: Real-time fixture/result data from Forza Football API
- **Push Notifications**: Native alerts for match events, friend actions
- **Offline Mode**: Draft & view squad without internet (Capacitor OfflineDB)

### 🔴 Known Issues & Debt
- **Android Build**: Gradle/signing issues in CI (mobile builds pending local debug)
- **E2E Coverage**: no real-login scenario yet for a scored round, drafts, sign-up, F1 or tennis (TEST-LIVE-2)
- **Capacitor Sync**: Native projects not yet built for store submission

---

## Session Start Checklist

**CLAUDE CODE: Do this automatically every session. User should NOT run any of these commands — that's Claude's job.**

1. **Orient yourself:**
   - This file (CLAUDE.md) ✓
   - [BACKLOG.md](BACKLOG.md) — the single source of truth for open work, including platform-revision items (P2P, F1, Tennis, Clubhouse) and the design redesign, see its "🌐 Platform Revision — Consolidated Open Items" section. If a session has no specific task handed to it, default to BACKLOG.md for "what's open."
   - [TRACKER.md](docs/platform_revision/TRACKER.md) and [CUTOVER_PLAN.md](docs/platform_revision/CUTOVER_PLAN.md) are historical/audit-trail records (migration-by-migration verification logs, session notes, the cutover runbook) — **not** required per-session reading anymore. Open them only when a task specifically needs that history (e.g. "why was migration 224 written this way," "what's the maintenance-mode revert playbook").

2. **Sync and branch from `main`:**
   ```bash
   git checkout main
   git pull origin main
   git status  # must be clean
   git checkout -b claude/your-work-description
   ```

3. **Develop, commit, push, PR, merge** per [Git Workflow](#git-workflow--version-control) rules.
   PR base: `main`. After merge, Vercel auto-deploys and is **immediately publicly visible** — the maintenance wall came down 2026-08-30 (see the standing instruction above).

4. **Test before pushing:**
   ```bash
   npm run lint
   npm run test:e2e:local -- screens  # must stay green (needs Docker; CI runs it too)
   npm run build         # Rolldown TDZ check — must produce zero errors
   ```

5. **After merge:** update [BACKLOG.md](BACKLOG.md) (delete shipped rows, log them in the history file; `TRACKER.md` only if the work touched platform-revision modules) and move the Notion card to Done.
   - **If BACKLOG.md changed:** regenerate `BACKLOG.html` in the same PR by running `python scripts/generate_backlog_html.py` and committing the result. The two must never drift apart. If it's not feasible in-session, say so explicitly rather than leaving it stale.
   - **If screens, routes, data calls or `e2e/` specs changed:** run `npm run map` and commit the updated `CODE_MAP.md` and `BLUEPRINT.html`. If it lists problems (a file no feature owns, a test that is gone), fix `docs/blueprint/blueprint.json` in the same PR. A new feature gets its promises and rules there; a promise only names a test that would fail if the feature broke.
   - **Code, tests and blueprint move together (owner's rule, 2026-12-26).** A change in how a feature behaves changes its promise or rule and its test in the same PR. Anything you find out while working (a rule that is not written down, a promise that does not hold, a test that cannot fail) goes into `blueprint.json` too, with its backlog item. The `Blueprint` check blocks a merge when they drift apart, and its comment on the PR says what the change touches: read it before merging. Never write an open security hole into the blueprint: the repo is public.
   - **The owner reads the blueprint as an artifact:** https://claude.ai/artifact/8f8EjRmagkZ15rnbKHQj7e. Whenever `BLUEPRINT.html` changes, update that artifact with the same file. It does not update itself.
   - **If root files, `src/` structure, `supabase/functions/`, or `docs/` were added/removed/materially changed:** update [DOCS_MAP.md](DOCS_MAP.md) in the same PR (one line per doc, in the right topic section) and regenerate `DOCS_MAP.html` with `python scripts/generate_docs_map_html.py`.

6. **Before any DB migration** — dump a full backup first: `npx supabase db dump --linked > backups/pre_migration_$(date +%Y%m%d_%H%M%S).sql` (Docker is available on this machine). If Docker is ever down, fall back to `SELECT`ing the affected rows and saving to `backups/*.json`; see [Pilot Safeguards](#️-pilot-safeguards--read-before-every-db-operation)

7. **Dev server:** `npm run dev` → http://localhost:5173

8. **Edge Functions are NOT auto-deployed by Vercel** — after any PR touching `supabase/functions/`, manually deploy each changed function

---

## Development Guidelines

### ⚠️ Vite v8 / Rolldown — TDZ Rule (read before touching any import)

This project uses **Vite v8**, which switched from Rollup to **Rolldown** (Rust bundler). Rolldown is stricter about module evaluation order. A known crash pattern has occurred **three times** in this codebase:

> **`ReferenceError: Cannot access 'X' before initialization`** on a screen — triggered whenever the same module is imported both **directly** by a screen and **transitively** through one of its children.

**How it happens:**
```
LeagueScreen → HubShared              ← direct import (depth 1)
LeagueScreen → CommissionerPanel → BetCreatorPanel → HubShared  ← same module at depth 3
```
Rolldown sees the same module at two depths and can emit it in an order that puts it in TDZ when the screen first runs. Rollup (Vite v6/v7) was lenient about this; Rolldown is not.

**The rule — check BEFORE adding any new import:**
1. If you add an `import X from './SomeModule'` to a **child component** of LeagueScreen (or any other large screen), first `grep` whether `LeagueScreen.jsx` already imports that module.
2. If it does → **do NOT add the import to the child**. Instead: inline the value, pass it as a prop, or restructure so the module is only imported at one depth.
3. Run `npm run build` and verify the bundle builds cleanly. A TDZ crash only surfaces in **production** (minified), not dev mode.

**Past occurrences:**
| Crash | Module | Fix |
|---|---|---|
| 1 | `useTransfer` — called inside `useAutoFill` + by `SquadScreen` | Pass `buy` as prop instead |
| 2 | `BetCreatorPanel` — imported by `LeagueScreen` dead-code AND `CommissionerPanel` | Removed dead-code import from `LeagueScreen` |
| 3 | `HubShared` — imported by `LeagueScreen` (69×) AND `CommissionerPanel→BetCreatorPanel` | Inlined `MONO`/`DISPLAY` as local constants in `BetCreatorPanel` |

**Quick check command** (run before merging any PR that adds imports to league components):
```bash
npx madge --circular src/
# and manually check: does the new import's module already appear in LeagueScreen.jsx?
grep -n "^import" src/screens/LeagueScreen.jsx
```

---

### Realtime channel names must be unique per hook instance

`supabase.channel(name)` returns the already-subscribed channel when the name is reused, and adding `.on()` to it throws. A hook that opens a channel must put a per-mount random suffix in the name (`${name}:${Math.random().toString(36).slice(2)}`), because two components often call the same hook at once. A fixed name crashed every Clubhouse on 2026-11-14 (PR #1169).

- **E2E**: the `E2E Tests` jobs must stay green on every PR. Never point `platform.spec.js` or the other specs at production. A new test must fail when the feature is broken: break it on purpose once before merging
- **Mobile-first**: All UI tested at 375px viewport minimum (use DevTools device emulation)
- **RLS**: Never bypass Supabase Row Level Security — always filter by `auth.uid()`
- **Secrets**: Never commit `.env.local` or credentials — use `.env.example` as template
- **ESLint**: Enforced in CI — `supabase/functions/` excluded (Deno uses different rules)
- **No `--no-verify`**: Never skip git hooks — they catch errors early
- **Atomic Commits**: One logical change per commit, with clear message describing why (not just what)
- **Responsive Design**: Use Tailwind breakpoints, test on mobile/tablet/desktop
- **Database Migrations**: Always create new numbered files, never modify existing ones — and always dump a backup before applying (see Pilot Safeguards)
- **Destructive queries**: SELECT first, show affected rows, wait for confirmation before running UPDATE/DELETE/DROP (see Pilot Safeguards)
- **Comments**: Only explain WHY, not WHAT — code names should be self-documenting
- **Notion Backlog**: When bugs/gaps found during dev, immediately create a Notion card with [CATEGORY] header (see BACKLOG Management section)

## BACKLOG Management — Markdown + Notion Sync

**Two-tier system for task tracking:**

### 1. **BACKLOG.md** (Source of Truth, open items only)
- **Location**: Root project file (`BACKLOG.md`)
- **Purpose**: Every open bug, feature and tech-debt item, grouped P0-P3. Nothing finished stays there.
- **Update Timing**: When an item ships, delete its row and add a one-line entry to `docs/archive/BACKLOG_HISTORY_2026-11-12.md` in the same PR
- **Key Rule**: If it is open, it is in BACKLOG.md. If it is done, it is in the history file.
### 2. **Notion BACKLOG Database** (Open Items Board)
- **Location**: https://www.notion.so/361fe9c7e4c2803c9fc7c898a0c4bbac
- **Purpose**: Visual kanban board for prioritization, sprint planning, and real-time status tracking
- **Columns**: "Not started" | "In progress" | "Done"
- **Card Format**:
  ```
  [CATEGORY] Card Title
  
  Description
  ---
  Priority: HIGH/MEDIUM/LOW
  Effort: Xh (estimated hours)
  Status: Not started / In progress / Done
  Assigned: [optional user]
  ```
  **CATEGORY options:**
  - **[FEATURE]** — New functionality or capability
  - **[BUG]** — Defect or issue to fix
  - **[TECH DEBT]** — Refactoring, performance, infrastructure
  - **[DOCS]** — Documentation updates

#### When to Create a Notion Card

1. **New bugs discovered during development/testing**:
   - Title: `[BUG] Brief description`
   - Include: Steps to reproduce, expected vs. actual behavior, severity
   - Status: "Not started" (unless you're fixing immediately)

2. **Post-MVP backlog items** identified during feature work:
   - Title: `[FEATURE] Brief description` or `[TECH DEBT] Brief description`
   - Include: Implementation approach, effort estimate, priority
   - Status: "Not started"

3. **Ideas or gaps found during code review**:
   - Title: `[FEATURE] Description` or `[BUG] Description`
   - Include: Why it matters, acceptance criteria
   - Status: "Not started"

#### Notion Card Template

For each new backlog item, create a card in the Notion BACKLOG database with:

```
Title: [CATEGORY] Description (e.g., "[BUG] Fix auto-fill not respecting budget")

Description:
- What is the current state?
- What should happen instead?
- Why does it matter?

Implementation (if known):
- Suggested approach
- Affected files/systems
- Estimated complexity

Acceptance Criteria:
- [x] Clear, testable outcomes

Priority: HIGH / MEDIUM / LOW
Effort: Xh (estimated development time)
Type: Bug / Feature / Tech Debt / Docs
Assign: [optional Claude / team member]
```

---

## BACKLOG.md Maintenance & Audit Methodology

**Why This Matters:**
Stale BACKLOG entries cause duplicate work and wasted time. Before planning any session, verify that BACKLOG status matches actual code state.

**When to Audit:**
- Start of each new session (quick 10-minute check)
- Before planning medium/large features (ensure no duplicates exist)
- If uncertain whether a feature is done or not

**How to Audit (Quick Method):**
```bash
# Search git history for feature commits
git log --all --oneline | grep -i "#034\|#035\|Auction\|Chat"

# Search codebase for code presence
grep -r "useAuctions\|PointBoost\|opponent_block" src/ supabase/ --include="*.js" --include="*.jsx" --include="*.sql"
```

**Audit Result Classification:**
- **✅ DONE**: Found in git history (commits) AND code is present
- **❌ NOT STARTED**: No git history AND no code found
- **🔄 IN PROGRESS**: Git history exists but code not yet visible
- **⚠️ PARTIAL**: Feature partially done

**Real Example (2026-05-12):**
- #037 Auto-fill marked "NOT STARTED" → Audit found commits + code → Corrected to DONE
- #020 Notifications marked "NOT STARTED" → Audit found commit 25a9d7f → Corrected to DONE
- **Result**: 10-minute audit prevented hours of duplicate work

**Keep BACKLOG Accurate:**
- When completing feature: Update BACKLOG.md before merging PR
- When starting work: Audit first to verify not already done
- When stale entries found: Fix them immediately (one git commit)
- **Golden Rule**: If it's done and merged to main, it must be in both BACKLOG.md AND moved to "Done" in Notion

---

## Workflow: From Issue Discovery to Notion Card

**Step 1: Issue Found**
During dev/testing, you discover a bug or gap.

**Step 2: Create Notion Card**
- Go to https://www.notion.so/361fe9c7e4c2803c9fc7c898a0c4bbac
- Click "New" → fill in card with [CATEGORY] title and details
- Set status to "Not started"
- Assign priority + effort

**Step 3: If Fixing Immediately**
- Move card to "In progress"
- Create PR with prefix matching category:
  - `Fix: [description]` for [BUG]
  - `#XXX: [description]` for [FEATURE]
  - `Refactor: [description]` for [TECH DEBT]
- Update BACKLOG.md with session notes

**Step 4: After PR Merge**
- Move Notion card to "Done"
- Update BACKLOG.md to reflect completion
- Link PR/commit in card for audit trail

**Step 5: If Deferring**
- Card stays "Not started" in Notion
- Add note: "Deferred to Phase 2" or "Post-MVP"
- Reference in BACKLOG.md under appropriate section

---

## Documentation Standards

Where docs live and how to find them: [DOCS_MAP.md](DOCS_MAP.md). Rules:

1. **One backlog.** Open work lives only in [BACKLOG.md](BACKLOG.md). Shipped work is logged in `docs/archive/BACKLOG_HISTORY_2026-11-12.md`.
2. **One map.** A new doc gets one line in [DOCS_MAP.md](DOCS_MAP.md), placed in the right topic folder (`architecture`, `api`, `deployment`, `reference`, `testing`, `design`, `product`, `platform_revision`).
3. **Every doc ends with a `Last Updated: YYYY-MM-DD` line** and links to related docs with relative paths.
4. **Superseded docs move to `docs/archive/`** (via `git mv`), they are not left in place or deleted.
5. **No duplicated content.** Link instead of copying. No new files in the repo root without a line in DOCS_MAP.md.
6. Naming: `{FEATURE}_{TYPE}.md` for design docs, `{ACTION}_{SUBJECT}.md` for runbooks, `{TOPIC}_STRATEGY.md` for strategy.

Last Updated: **2026-12-26**
