# Data Classification — Forza Fantasy League

**GDPR/Data-protection reference for all personal data stored in the production Supabase project (`sssmvihxtqtohisghjet`).**

---

## Summary

| Category | Tables | Retention | Legal basis |
|----------|--------|-----------|-------------|
| **Identity** | `users` | Account lifetime; anonymised row kept after erasure | Contract (account) |
| **Gameplay** | `squads`, `fantasy_points`, `league_members`, `transfers`, `draft_allocations` | Lifetime of the league | Legitimate interest (game history) |
| **Communications** | `chat_messages`, `clubhouse_messages`, `direct_messages` | Delete on request | Consent |
| **Social interactions** | `frontpage_reactions`, `frontpage_comments`, `clubhouse_reactions` | Delete on request | Consent |
| **League editions** | `gazette_entries` | Kept as league content | Legitimate interest |
| **Predictions / submissions** | `draft_submissions`, `bet_submissions`, `knockout_keep_submissions` | Delete on request | Contract |
| **Financial (coins)** | `coin_wallets`, `coin_transactions` | Delete on request (wallet + ledger) | Contract |
| **Sport picks** | `f1_bets_race`, `f1_bets_year`, `tennis_rosters`, `tennis_ace_cards`, `tennis_atp_finals_picks`, `tennis_tournament_scores` | Delete on request | Contract |
| **Competitive records** | `h2h_schedule`, `h2h_records`, `trophy_ledger`, `squads`, `squad_events` | Anonymised on request | Legitimate interest |
| **Notifications** | `league_notifications`, `clubhouse_notifications`, `league_chat_read_status` | Delete on request | Legitimate interest |
| **Diagnostics** | `client_errors`, `edge_function_errors`, `product_events` | Error logs 90 days (cron prune); user-linked rows deleted on request | Legitimate interest |

---

## Field-level PII Inventory

Erasure actions describe `delete_user_data()` as of migration 321. The `users` row is kept and anonymised, so "kept" rows below point at a record with no name or picture. The sign-in record in Supabase Auth is handled by the `erase-account` Edge Function, which runs `delete_user_data()` and then soft deletes that record. The function is deployed; no screen calls it yet (BACKLOG GDPR-3).

### `users`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `id` | Pseudonymous key | **Kept** (FK anchor) |
| `username` | Display name | **Overwritten** → `[deleted-{uid8}]` |
| `avatar_url` | Profile picture URL | **Nulled** |
| `xp` | Gameplay score | Kept (anonymised) |
| `badges` | Gameplay achievements | Kept (anonymised) |
| `is_admin` | Role flag | Kept (anonymised) |
| `created_at` | Join timestamp | Kept (anonymised) |

### `chat_messages` / `clubhouse_messages` / `direct_messages`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `user_id` / `from_user_id` / `to_user_id` | Identity | **Row deleted** |
| `content` | Free text (may contain PII) | **Deleted** with row |

### `league_members`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `user_id` | Identity | **Row deleted** (`matchday_recaps` rows deleted too) |
| `total_points`, `rank` | Gameplay | Deleted with row |

### `squads`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `user_id` | Identity | **Kept**, points at the anonymised user (the column is required) |
| `players`, `captain_id`, `starting_xi` | Gameplay | Kept (anonymous) |
| `budget_remaining`, `round_transfers` | Gameplay | Kept (anonymous) |

### `fantasy_points`

No direct user_id; joined via `squad_id`. Kept intact; the squad belongs to the anonymised user.

### `transfers`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `user_id` | Identity | **Set NULL** |
| `player_in`, `player_out`, `price` | Gameplay/financial | Kept (anonymous) |

### `coin_wallets` / `coin_transactions`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `user_id` | Identity | Escrow returned to its owners first, then **rows deleted** from both tables |
| `balance`, `amount`, `type` | Financial | Deleted with row |

### `squad_events`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `user_id` | Identity | **Set NULL** |
| `event_type`, `player_in`, `player_out` | Gameplay audit | Kept (anonymous) |

### `h2h_schedule` / `h2h_records`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `home_user_id`, `away_user_id`, `bye_user_id`, `user_a_id`, `user_b_id`, `winner_id` | Identity | **Set NULL** |
| Scores, points | Gameplay | Kept (anonymous) |

### `trophy_ledger`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `user_id` | Identity | **Kept**, points at the anonymised user (the column is required) |
| Trophy type, count | Gameplay | Kept (anonymous) |

### `p2p_challenges`

| Column | PII type | Action on erasure |
|--------|----------|-------------------|
| `challenger_id`, `opponent_id` | Identity | Pending, declined and expired **deleted**; accepted or disputed **cancelled** with both stakes returned; finished ones kept |
| `message` | Free text | **Nulled** where the person wrote it |
| `stake_coins`, `status` | Financial/game | Kept (anonymous) |

### Group bets (`p2p_bets`, `p2p_bet_participants`, `p2p_bet_targets`)

A live bet the person created is **cancelled** and every stake returned. On another person's live bet, their stake is returned and their rows are **deleted**. Finished bets are kept; their typed answer is **nulled**.

### Auctions and trades

Their own live auctions and trade listings are **cancelled**, their live bids **deleted** (an auction they led falls back to the next bid) and pending trade proposals **deleted**. Completed history is kept.

### Sport picks (F1, Tennis)

All user_id columns: **row deleted** on erasure. These are pure user submissions with no league-history dependency.

### Submissions and picks

`draft_submissions`, `wishlist_draft_submissions`, `knockout_keep_submissions`, `bet_submissions`, `top_scorer_predictions`, `projection_snapshots`, `daily_jokers`, `chips_used`, `player_availability_flags`: **rows deleted**. These are user choices, not league-structural data.

### Memberships and roles

`league_members`, `circle_members`, `paddock_members`, `player_box_members`, `competition_admins`: **rows deleted**. Leagues and Clubhouses the person created stay as they are.

### `frontpage_reactions` / `frontpage_comments` / `clubhouse_reactions`

**Rows deleted** — user-generated social content.

### `client_errors`

User-linked rows: **deleted**. Remaining rows (no user_id): pruned by 90-day cron.

### `edge_function_errors`

No user_id by default (server-side logs). Contains no direct PII. Retained for 90 days per cron prune.

---

## Retention Schedule

| Event | Action |
|-------|--------|
| User calls `delete_user_data()` | Immediate deletion/anonymisation per table above |
| `erase-account` Edge Function | Runs `delete_user_data()`, then a Supabase Auth soft delete: the `auth.users` record stays because other tables refer to it; email replaced by a hash; password, metadata, linked identity details and sessions removed |
| `client_errors` > 90 days | Pruned by `prune-error-logs` cron |
| `edge_function_errors` > 90 days | Pruned by `prune-error-logs` cron |
| League deleted | Cascades to `league_members`, `squads`, `chat_messages`, `gazette_entries`, etc. |

---

## Data Flows — Third Parties

| Recipient | Data shared | Purpose | DPA in place? |
|-----------|-------------|---------|---------------|
| **Supabase** (US, EU-hosted bucket selectable) | All tables — hosted infra | Database, auth, storage | Yes (Supabase DPA) |
| **Vercel** (US) | None — frontend only; no PII in environment | Hosting | Standard ToS |
| **Forza Football API** | None — read-only pull of match/player data | Live scores | No PII sent |
| **Sentry** (US) | Error context (function name, severity, stack) | Observability — NO user_id sent | Yes (Sentry DPA) |
| **Groq** (US) | League standings, gazette snippets, chat excerpts | AI frontpage generation | ⚠️ Review before launch — may need DPA or data-minimisation |

---

## GDPR Rights Implementation

| Right | Mechanism |
|-------|-----------|
| **Access** | `GET /api/me` (future) — export all rows keyed by `user_id` |
| **Erasure** | `erase-account` Edge Function: `delete_user_data(user_id)` RPC (migration 321), then sign-in soft delete. No in-app button yet, see BACKLOG GDPR-3 |
| **Rectification** | `UPDATE users SET username=... WHERE id=auth.uid()` (SettingsScreen) |
| **Portability** | Not yet implemented — BACKLOG item |
| **Objection** | Contact commissioner or admin — no automated flow yet |

---

Last Updated: **2026-11-29**
