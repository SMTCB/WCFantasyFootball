# ForzaKit — Supabase RLS Policy Reference
**Applied:** 2026-04-21 via migration `enable_rls_all_tables`
**Status:** Summary of the 2026-04-21 baseline, not a complete list of today's tables. Updated 2026-11-29 for migrations 319 and 320 and the two league functions below; `supabase/migrations/` is the source of truth.

---

## Policy Design Principles

1. **Public data** (players, fixtures, match events, player status, deadlines) → `SELECT` for everyone — anon and authenticated.
2. **User-owned data** (squads, jokers, recaps, predictions) → only the owning user can read/write, matched on `auth.uid() = user_id`.
3. **Demo mode bypass** — while `VITE_AUTH_ENABLED=false`, the app has no real Supabase session so requests arrive as the `anon` role. User-owned tables include an extra policy clause: `auth.role() = 'anon' AND user_id = '00000000-0000-0000-0000-000000000000'`. This lets the demo user work without auth. **Remove these clauses when auth is permanently activated.**
4. **Scoring engine writes** (fantasy_points, matchday_recaps, projection_snapshots, h2h_records) → written via the Supabase `service_role` key (bypasses RLS). No client INSERT policies needed.
5. **error_logs** → INSERT for everyone (crash reporting), no SELECT (read via Supabase dashboard only).

---

## Table-by-Table Policy Summary

### Public Read — No Auth Required

| Table | SELECT | INSERT | UPDATE | DELETE |
|-------|--------|--------|--------|--------|
| `players` | ✅ Everyone | ❌ | ❌ | ❌ |
| `fixtures` | ✅ Everyone | ❌ | ❌ | ❌ |
| `match_events` | ✅ Everyone | ❌ | ❌ | ❌ |
| `player_status` | ✅ Everyone | ❌ | ❌ | ❌ |
| `matchday_deadlines` | ✅ Everyone | ❌ | ❌ | ❌ |
| `fantasy_points` | ✅ Everyone | ❌ (service role) | ❌ | ❌ |
| `league_members` | See migration 319 | ❌ (league functions and service role) | ❌ | ✅ Self only |

### User-Owned — Auth Required (+ demo bypass)

| Table | SELECT | INSERT | UPDATE | DELETE |
|-------|--------|--------|--------|--------|
| `squads` | ✅ Owner + demo | ✅ Owner + demo | ✅ Owner + demo | ✅ Owner + demo |
| `daily_jokers` | ✅ Owner + demo | ✅ Owner + demo | ❌ | ✅ Owner + demo |
| `matchday_recaps` | ✅ Owner + demo | ❌ (service role) | ❌ | ❌ |
| `top_scorer_predictions` | ✅ Owner + demo | ✅ Owner + demo | ❌ | ❌ |
| `projection_snapshots` | ✅ Owner + demo | ❌ (service role) | ❌ | ❌ |
| `h2h_records` | ✅ Both participants | ❌ (service role) | ❌ | ❌ |

### Special

| Table | SELECT | INSERT | UPDATE | DELETE |
|-------|--------|--------|--------|--------|
| `users` | ✅ Everyone (standings) | ✅ Self only | ✅ Self only | ❌ |
| `leagues` | ✅ Members, creator, Clubhouse members | ❌ (`create_league` and service role) | ✅ Only the columns granted in migration 319 | ✅ Creator only |
| `bet_submissions` | ✅ League members | ❌ (`submit_bet` and service role) | ❌ (`resolve_bet`, `void_bet`, service role) | ❌ |
| `error_logs` | ❌ (dashboard only) | ✅ Everyone | ❌ | ❌ |

---

## Demo Mode Bypass Clauses

The following tables have an extra policy clause for demo mode:
`squads`, `daily_jokers`, `matchday_recaps`, `top_scorer_predictions`, `projection_snapshots`, `h2h_records`

**Clause pattern:**
```sql
OR (auth.role() = 'anon' AND user_id = '00000000-0000-0000-0000-000000000000'::uuid)
```

**When to remove:** Once `VITE_AUTH_ENABLED=true` is set in Vercel and all users are authenticated, run a migration to drop these anon clauses. At that point, unauthenticated requests will correctly receive 0 rows on user-owned tables.

---

## Pre-Launch Security Checklist

- [x] RLS enabled on all 16 tables (2026-04-21)
- [x] User-owned tables blocked from cross-user reads
- [x] Public tables readable without auth (supports Realtime subscriptions)
- [x] Service role reserved for scoring engine writes
- [x] error_logs insert-only (no client reads)
- [ ] Demo bypass clauses removed (do when auth activated)
- [ ] Penetration test: attempt cross-user squad read with a second real account
- [ ] Confirm Realtime works correctly with RLS (enable Realtime publication per-table in Supabase dashboard)
- [ ] Supabase Advisors scan reviewed (no critical findings)

---

## RPC Functions (Postgres Functions with SECURITY DEFINER)

The two league functions below bypass RLS and run as the DB owner. Both check the signed-in caller (`auth.uid()`) themselves.

### `create_league(p_name, p_format, p_user_id, p_tournament_id, p_h2h_enabled, p_circle_id) → JSON`

**Purpose:** Create a league and add the creator as commissioner in one transaction.

**Logic:**
1. Requires a signed-in caller, a Clubhouse the caller belongs to (`p_circle_id`) and an existing tournament. `p_user_id` is not used to identify the caller.
2. Inserts the league with a 6-character join code.
3. Adds the caller to `league_members` as `commissioner`, seeds the `league_config` defaults and links the league to the Clubhouse.
4. Returns the league row as JSON; raises an exception on failure.

**Called from:** `LeagueScreen.jsx` and `NewCompetitionFlow.jsx`. The older three-argument form fails (backlog `LEAGUE-API-1`).

---

### `join_league_by_code(p_code TEXT) → JSONB`

**Purpose:** Join the signed-in caller to a league.

**Logic:**
1. Looks up `leagues` by `join_code = upper(p_code)`.
2. Refuses an existing member, and a league with 20 or more members (`max_members` is not read: backlog `LEAGUE-CAP-1`).
3. Debits the coin entry fee if the league has one; if the debit fails, nobody joins.
4. Inserts the `league_members` row with `role = 'member'` and returns `{ league_id, name, entry_fee, success }`.

**Errors** are returned as `{ error }`: `UNAUTHORIZED`, `LEAGUE_NOT_FOUND`, `ALREADY_MEMBER`, `LEAGUE_FULL`, or the entry fee failure.

**Two-argument form:** `join_league_by_code(p_code, p_user_id)` is kept for old browser tabs. It ignores `p_user_id` and calls the one-argument form (migration 319).

**Called from:** `LeagueScreen.jsx` and `NewCompetitionFlow.jsx`.

---

## Activating Realtime with RLS

After enabling RLS, Supabase Realtime requires explicit publication of tables.
Run in the Supabase SQL editor when setting up FB-011:

```sql
-- Add tables to the realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE fantasy_points;
ALTER PUBLICATION supabase_realtime ADD TABLE match_events;
ALTER PUBLICATION supabase_realtime ADD TABLE fixtures;
```

Last Updated: 2026-11-29
