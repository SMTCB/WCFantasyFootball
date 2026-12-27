# How to Add a New Tennis Tournament

A Grand Slam or Masters 1000 runs by itself once its row is in `tennis_tournaments` with its number in the results feed. The ATP Finals are still done by hand.

## What happens by itself

`sync-tennis-results` runs at 08:00, 14:00 and 20:00 UTC and looks at every tournament that starts within four days or is on:

| When | What it does | Status after it |
|---|---|---|
| The draw is out | Puts the players in, with their tiers, and opens the squads. Until the start it reads the draw again each time, for late entries | `roster_open` |
| The lock time has passed | Closes the squads (`submit_tennis_roster` already refuses at the exact time) | `in_progress` |
| Results come in | Writes for each player how many rounds they won and where they went out | |
| Eight are left | Opens the captain window for 48 hours | `qf_captain_open` |
| There is a champion | Calls `score-tennis-tournament`, which scores every squad, gives the trophies and closes the tournament, also when nobody picked a squad | `completed` |

The rules (rounds, byes, tiers) are in `supabase/functions/sync-tennis-results/draw.js`, without database or network, and are tested in `tests/unit/tennis-draw.test.js`. The whole run is played in `e2e/season/tennisfeed.spec.js`.

The app admin gets a line on the home page when a tournament that is about to start has no number in the feed, has no complete draw one day before the start, has a seed that nobody in the draw holds, or has no results two days after it.

Seeds are only in the draw, not in the results, and the feed can leave one out. A seed that was known once stays.

`tennis_stale_tournament_sweep` (daily, 06:00 UTC) closes what is still open three days after the end.

## A new season

Add a numbered migration like `350_tennis_calendar_2027.sql`: a row in `tennis_seasons`, and the tournaments with:

- `draw_size` as it is played: 128, 96 or 56. Draws of 96 and 56 have byes, and the job knows what to do with them.
- `roster_lock_at`: when the first match can start. Without it, squads lock at 00:00 UTC on the first day.
- `external_id`: the number of that edition in the feed (see below).

`current_season('tennis')` moves to the new year once every tournament of the old one is over.

## The number in the feed

Each edition of a tournament has a new number. `atp/tournament/calendar/2027` lists a whole season in one call; the numbers of 2027 are in migration 350. The provider is RapidAPI `tennis-api-atp-wta-itf`, with 50 calls a day. `lookup-tennis-tournament` passes a path on to it (scheduled-job key only), for example `atp/tournaments/search?name=French+Open`.

## By hand

On `/tennis/admin` the app admin can:

- ask the feed at once ("Check the feed now"),
- open the squads with a lock time and the number in the feed,
- do every other step: put players in, start, enter results, open the captain window, mark complete, score.

What the admin enters stays: the job never puts a player back in who was taken out, unless they are the champion.

## ATP Finals

A group phase and then a knockout, so the job leaves it alone. The matches are put in with `admin_seed_atp_finals_matches`, results with `admin_enter_atp_finals_result`, and points with `score-atp-finals`. There is no screen to put the matches in yet (TEN-FINALS-3 in the [backlog](../../BACKLOG.md)).

---

Last Updated: **2026-12-27**
