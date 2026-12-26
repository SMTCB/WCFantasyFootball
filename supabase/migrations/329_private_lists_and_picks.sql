-- Draft lists, wishlists and F1 picks are private until the draft or the race starts.
--
-- Before this, draft lists and F1 picks could be read by anyone, and wishlists by everyone in
-- the league, at any time. Afterwards you always see your own; others' only once they are final:
--   * draft lists and wishlists: when the draft has used them (status 'processed'), league members
--   * race picks: from 5 minutes before the race (the same moment picks close), signed-in people
--   * season bets: once the admin has locked them, signed-in people
-- Nothing is written or deleted. The server functions use the service role and are not affected.

-- The admin still needs to know WHO has sent a list. This says that, never what is on it.
CREATE OR REPLACE FUNCTION public.who_sent_draft_lists(p_league_id uuid)
RETURNS TABLE (kind text, user_id uuid, phase text, round_number integer, submitted_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT 'draft', d.user_id, d.phase, NULL::integer, d.submitted_at
  FROM public.draft_submissions d
  WHERE d.league_id = p_league_id AND public.is_league_member(p_league_id)
  UNION ALL
  SELECT 'wishlist', w.user_id, NULL, w.round_number, w.submitted_at
  FROM public.wishlist_draft_submissions w
  WHERE w.league_id = p_league_id AND public.is_league_member(p_league_id)
$$;
REVOKE ALL ON FUNCTION public.who_sent_draft_lists(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.who_sent_draft_lists(uuid) TO authenticated;

-- "users manage own draft_submissions" already lets you read your own row.
DROP POLICY IF EXISTS draft_submissions_public_read ON public.draft_submissions;
DROP POLICY IF EXISTS "Users can read submissions for their leagues" ON public.draft_submissions;
DROP POLICY IF EXISTS draft_submissions_read_after_draft ON public.draft_submissions;
CREATE POLICY draft_submissions_read_after_draft ON public.draft_submissions
  FOR SELECT TO authenticated
  USING (status = 'processed' AND public.is_league_member(league_id));

DROP POLICY IF EXISTS wishlist_draft_submissions_select ON public.wishlist_draft_submissions;
CREATE POLICY wishlist_draft_submissions_select ON public.wishlist_draft_submissions
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (status = 'processed' AND public.is_league_member(league_id)));

DROP POLICY IF EXISTS f1_bets_race_public_read ON public.f1_bets_race;
DROP POLICY IF EXISTS f1_bets_race_read ON public.f1_bets_race;
CREATE POLICY f1_bets_race_read ON public.f1_bets_race
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.f1_races r
      WHERE r.season = f1_bets_race.season AND r.round_number = f1_bets_race.round_number
        AND (r.is_scored IS TRUE
             OR (r.is_manual_unlock IS NOT TRUE AND r.race_at - interval '5 minutes' <= now()))
    )
  );

DROP POLICY IF EXISTS f1_bets_year_public_read ON public.f1_bets_year;
DROP POLICY IF EXISTS f1_bets_year_read ON public.f1_bets_year;
CREATE POLICY f1_bets_year_read ON public.f1_bets_year
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.f1_year_results y WHERE y.season = f1_bets_year.season AND y.is_bets_locked IS TRUE)
  );
