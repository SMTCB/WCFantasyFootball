-- The tennis season total: every Grand Slam, the best four Masters and the ATP Finals.
-- That is what the screens already say. Until now the total left out each person's single lowest
-- Slam or Masters score once five tournaments were over, even when it was their only one.

-- One place for the rule. The table uses it, and so does the season trophy.
CREATE OR REPLACE FUNCTION public.tennis_season_points(p_season_year integer)
RETURNS TABLE(user_id uuid, tournaments_played integer, best_tournament_pts integer, dropped_pts integer, total_points integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH scores AS (
    SELECT s.user_id, s.total_points AS pts,
           t.tournament_type = 'masters_1000'
             AND ROW_NUMBER() OVER (PARTITION BY s.user_id, t.tournament_type ORDER BY s.total_points DESC, t.id) > 4 AS dropped
    FROM tennis_tournament_scores s
    JOIN tennis_tournaments t ON t.id = s.tournament_id
    WHERE t.season_year = p_season_year
  )
  SELECT user_id, COUNT(*)::int, MAX(pts)::int,
         COALESCE(SUM(pts) FILTER (WHERE dropped), 0)::int,
         COALESCE(SUM(pts) FILTER (WHERE NOT dropped), 0)::int
  FROM scores
  GROUP BY user_id;
$$;
REVOKE ALL ON FUNCTION public.tennis_season_points(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tennis_season_points(integer) TO service_role;

-- worst_dropped keeps its name; it now holds all the points left out.
CREATE OR REPLACE FUNCTION public.get_player_box_leaderboard(p_player_box_id uuid, p_season_year integer DEFAULT 2026)
RETURNS TABLE(user_id uuid, username text, total_points integer, tournaments_played integer, best_tournament_pts integer, worst_dropped integer, rank integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM player_box_members pbm
    WHERE pbm.player_box_id = p_player_box_id AND pbm.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER';
  END IF;

  RETURN QUERY
  SELECT p.user_id, u.username, p.total_points, p.tournaments_played, p.best_tournament_pts, p.dropped_pts,
         RANK() OVER (ORDER BY p.total_points DESC, p.tournaments_played DESC)::int AS place
  FROM player_box_members m
  JOIN tennis_season_points(p_season_year) p ON p.user_id = m.user_id
  JOIN users u ON u.id = m.user_id
  WHERE m.player_box_id = p_player_box_id
  ORDER BY place;
END;
$$;
