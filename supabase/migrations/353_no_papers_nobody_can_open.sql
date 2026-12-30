-- 353: stop the two timed jobs that write a newspaper per football league.
--
-- No screen has shown those papers since the old Home page was retired. They used the AI every match day,
-- ran out of time after 150 seconds, and took from the same daily allowance as the Clubhouse papers,
-- which have jobs of their own and go on as before (PAPER-WAIT-1). The papers already written stay stored.
--
-- Apply this BEFORE the new generate-frontpage-edition, which would take these calls for Clubhouse ones.
-- Switched off, not removed. Way back: the old program, then the same call with active := true.
DO $$
DECLARE v_job record;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN RETURN; END IF; -- a test database has no timed jobs
  FOR v_job IN SELECT jobid FROM cron.job WHERE jobname IN ('generate-frontpage-editions', 'generate-frontpage-editions-preview') LOOP
    PERFORM cron.alter_job(v_job.jobid, active := false);
  END LOOP;
END $$;
