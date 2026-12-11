-- Migration 326: freeze sweep — triggers a round's final scoring pass after the stats feed closes
--
-- calculate-scores no longer freezes a round at the final whistle: it waits until the
-- stats feed (ingest-match-events-live, which re-pulls a fixture for 3 hours after
-- kick-off) has stopped revising numbers, i.e. kick-off + 3h05 of the round's latest
-- fixture (roundReadyToFreeze in scoring-logic.js). Nothing else calls calculate-scores
-- after that point: ingest stops at kick-off + 3h, post-match runs at 22:30 and
-- late-finishers at 23:30/00:30 only cover fixtures kicked off within 24h/3h. This job
-- is that trigger.
--
-- Fires only for a round that is ready: every fixture finished and kicked off at least
-- 3h05 ago, no round_freeze_locks row yet. One call per round (latest-kick-off fixture);
-- calculate-scores itself re-checks the same gate and the freeze lock, so a duplicate or
-- early call is harmless. The 48-hour bound stops a round that never produces a freeze
-- (e.g. no squads, lock released) from being retried forever.
--
-- Auth: service bearer read at apply time from calculate-scores-post-match, nothing
-- committed (same pattern as migration 296). Idempotent.

DO $mig$
DECLARE
  v_bearer text;
BEGIN
  SELECT (regexp_match(command, 'Bearer ([A-Za-z0-9._-]+)'))[1]
    INTO v_bearer
    FROM cron.job
   WHERE jobname = 'calculate-scores-post-match';

  IF v_bearer IS NULL THEN
    RAISE EXCEPTION 'migration 326: could not read the service bearer from calculate-scores-post-match';
  END IF;

  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'calculate-scores-freeze-sweep';

  PERFORM cron.schedule(
    'calculate-scores-freeze-sweep',
    '*/10 * * * *',
    format($cron$
      SELECT net.http_post(
        url     := 'https://sssmvihxtqtohisghjet.supabase.co/functions/v1/calculate-scores',
        headers := jsonb_build_object(
          'Content-Type',  'application/json',
          'Authorization', 'Bearer %s'
        ),
        body    := jsonb_build_object('fixture_id', r.id)
      )
      FROM (
        SELECT DISTINCT ON (f.tournament_id, f.round_number) f.id
        FROM fixtures f
        WHERE f.status = 'finished'
          AND f.round_number IS NOT NULL
          AND f.kickoff_at > NOW() - INTERVAL '48 hours'
          AND NOT EXISTS (
            SELECT 1 FROM round_freeze_locks l
            WHERE l.matchday_id = f.tournament_id || '-r' || f.round_number
          )
          AND NOT EXISTS (
            SELECT 1 FROM fixtures g
            WHERE g.tournament_id = f.tournament_id
              AND g.round_number  = f.round_number
              AND (g.status <> 'finished'
                   OR g.kickoff_at > NOW() - INTERVAL '3 hours 5 minutes')
          )
        ORDER BY f.tournament_id, f.round_number, f.kickoff_at DESC
      ) r;
    $cron$, v_bearer)
  );
END
$mig$;
