-- F1 picks can no longer be changed after they close, and league bet answers are private until
-- the bet closes.
--
-- Before this:
--   * a NEW race pick was refused from 5 minutes before the race, but a saved one could still be
--     changed. The rule looked at the pick's own is_locked, which nothing ever sets. Season bets
--     had the same gap.
--   * everyone in a league could read the others' answers while a bet was still open.
-- Nothing is written or deleted. The server functions use the service role and are not affected.

-- Race picks: open until 5 minutes before the race, or while an admin has reopened them; never
-- once the race is scored. The same rule for a new pick and a change (before and after it).
DROP POLICY IF EXISTS f1_bets_race_own_insert ON public.f1_bets_race;
CREATE POLICY f1_bets_race_own_insert ON public.f1_bets_race
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.f1_races r
      WHERE r.season = f1_bets_race.season AND r.round_number = f1_bets_race.round_number
        AND r.is_scored IS NOT TRUE
        AND (r.is_manual_unlock IS TRUE OR r.race_at IS NULL OR r.race_at - interval '5 minutes' > now())
    )
  );

DROP POLICY IF EXISTS f1_bets_race_own_update ON public.f1_bets_race;
CREATE POLICY f1_bets_race_own_update ON public.f1_bets_race
  FOR UPDATE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.f1_races r
      WHERE r.season = f1_bets_race.season AND r.round_number = f1_bets_race.round_number
        AND r.is_scored IS NOT TRUE
        AND (r.is_manual_unlock IS TRUE OR r.race_at IS NULL OR r.race_at - interval '5 minutes' > now())
    )
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.f1_races r
      WHERE r.season = f1_bets_race.season AND r.round_number = f1_bets_race.round_number
        AND r.is_scored IS NOT TRUE
        AND (r.is_manual_unlock IS TRUE OR r.race_at IS NULL OR r.race_at - interval '5 minutes' > now())
    )
  );

-- Season bets: open until the admin locks them.
DROP POLICY IF EXISTS f1_bets_year_own_insert ON public.f1_bets_year;
CREATE POLICY f1_bets_year_own_insert ON public.f1_bets_year
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND NOT EXISTS (SELECT 1 FROM public.f1_year_results y WHERE y.season = f1_bets_year.season AND y.is_bets_locked IS TRUE)
  );

DROP POLICY IF EXISTS f1_bets_year_own_update ON public.f1_bets_year;
CREATE POLICY f1_bets_year_own_update ON public.f1_bets_year
  FOR UPDATE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND NOT EXISTS (SELECT 1 FROM public.f1_year_results y WHERE y.season = f1_bets_year.season AND y.is_bets_locked IS TRUE)
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND NOT EXISTS (SELECT 1 FROM public.f1_year_results y WHERE y.season = f1_bets_year.season AND y.is_bets_locked IS TRUE)
  );

-- League bets: your own answer always; the others' once nobody can answer any more.
DROP POLICY IF EXISTS "league members view submissions" ON public.bet_submissions;
DROP POLICY IF EXISTS bet_submissions_read ON public.bet_submissions;
CREATE POLICY bet_submissions_read ON public.bet_submissions
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.bet_instances b
      WHERE b.id = bet_submissions.bet_instance_id
        AND public.is_league_member(b.league_id)
        AND (b.status <> 'open' OR b.deadline_at < now())
    )
  );

-- The admin still needs to know HOW MANY have answered an open bet. This says that and no more.
CREATE OR REPLACE FUNCTION public.bet_pick_counts(p_league_id uuid)
RETURNS TABLE (bet_instance_id uuid, picks integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT s.bet_instance_id, count(*)::integer
  FROM public.bet_submissions s
  JOIN public.bet_instances b ON b.id = s.bet_instance_id
  WHERE b.league_id = p_league_id AND public.is_league_member(p_league_id)
  GROUP BY s.bet_instance_id
$$;
REVOKE ALL ON FUNCTION public.bet_pick_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bet_pick_counts(uuid) TO authenticated;
