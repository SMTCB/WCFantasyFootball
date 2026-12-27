# Where the match data comes from, and what to do when it stops

Football data comes from the Forza Football API. To add a competition: [ADDING_A_NEW_TOURNAMENT.md](ADDING_A_NEW_TOURNAMENT.md).

---

## The path of a goal

```
Forza API
   ├─ sync-fixtures        matches, kick-off times, deadlines      every 30 minutes
   ├─ sync-players         clubs and players (never prices)        every 6 hours
   ├─ sync-player-status   injuries and suspensions                every 6 hours
   └─ ingest-match-events  goals, cards, minutes, statistics       every 5 minutes for matches that are on
          └─ calculate-scores   points of players, teams and the table   also by itself every 2 minutes
```

Everything looks only at tournaments with `sync_enabled = true` in the table `tournaments`. All times are UTC.

| Job | When | What |
|---|---|---|
| `sync-active-tournaments-fixtures-30m` | every 30 min | `sync-fixtures` for each active tournament |
| `sync-active-tournaments-players-6h` | every 6 h | `sync-players` |
| `sync-active-tournaments-player-status-6h` | every 6 h | `sync-player-status` |
| `flip-fixtures-live` | every 2 min | marks a match as started at its kick-off time |
| `ingest-match-events-live` | every 5 min | data of the matches that are on |
| `calculate-scores-live` | every 2 min | points while matches are on |
| `calculate-scores-freeze-sweep` | every 10 min | settles a round 3 h 5 min after its last kick-off |
| `calculate-scores-post-match`, `-late-finishers` | 22:30, 23:30, 00:30 | a second chance for the matches of the evening |
| `reconcile-scores-daily` | 07:17 | compares settled totals with a fresh count |

Each step can fail once without harm: the next run picks up the same matches. The full list of jobs, with their feature, is in the [blueprint](../architecture/BLUEPRINT.html).

---

## Something is wrong

Look first at the message on top of the screen for the app admin: failing jobs and programs show there ([OBSERVABILITY_STRATEGY.md](OBSERVABILITY_STRATEGY.md)). Then:

```sql
-- Is the tournament switched on?
SELECT forza_id, name, status, sync_enabled FROM tournaments;

-- The matches of a round and their state
SELECT home_team, away_team, kickoff_at, status, home_score, away_score
FROM fixtures WHERE matchday_id = '1593-r7' ORDER BY kickoff_at;

-- Did the jobs run?
SELECT j.jobname, d.status, d.return_message, d.start_time
FROM cron.job_run_details d JOIN cron.job j USING (jobid)
WHERE d.start_time > now() - interval '2 hours' AND d.status <> 'succeeded'
ORDER BY d.start_time DESC;
```

A job that "succeeded" only says that the request was sent. Whether the program answered is in `net._http_response`, and its own errors in `edge_function_errors`.

| What people see | Usually |
|---|---|
| No points during a match | `ingest-match-events` gets no data: is the match `live`, and does it have a `forza_match_id`? |
| A round stays provisional | One match is not `finished`, for example postponed |
| A player cannot be bought | No price. Forza has none, so new players wait for one ([prices](ADDING_A_NEW_TOURNAMENT.md)) |
| A deadline is wrong | It is the first kick-off of the round, taken from the feed again every 30 minutes |
| No matches of a knockout round | Forza gives no round number for some cups: step 2b of [ADDING_A_NEW_TOURNAMENT.md](ADDING_A_NEW_TOURNAMENT.md) |

---

## Running a step by hand

This writes to the live database, so the owner has to say yes first. Every step can run twice without harm, and a settled round is not counted again.

- Matches, players and injuries of all active tournaments: `SELECT cron_sync_active_tournaments('sync-fixtures');` (or `'sync-players'`, `'sync-player-status'`). These programs accept only the server's own key, which this function uses.
- One match, its data or its points: the page `/admin`, signed in.

Last Updated: 2026-12-27
