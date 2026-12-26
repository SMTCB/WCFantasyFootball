-- The daily job that gives each season champion a trophy (06:00 UTC) goes on.
-- It was off since it was made. Needs the award-season-trophies function of the same change:
-- the older one skips a tournament that is already marked completed, such as the World Cup.
-- A champion gets the trophy once, however often the job runs.
DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.alter_job(jobid, active := true) FROM cron.job WHERE jobname = 'award-season-trophies';
  END IF;
END $$;
