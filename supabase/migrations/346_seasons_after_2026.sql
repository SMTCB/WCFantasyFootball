-- Formula 1 and tennis after 2026. A group plays one season, as a football league does; the tables
-- already kept it, but these functions and defaults said 2026.

-- The season being played, or the next one when that is over. The last one when nothing is planned yet.
CREATE OR REPLACE FUNCTION public.current_season(p_sport text)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH seasons(year, over) AS (
    SELECT season, ends_at < now() FROM f1_seasons WHERE p_sport = 'f1'
    UNION ALL
    SELECT season_year, max(end_date) < CURRENT_DATE FROM tennis_tournaments WHERE p_sport = 'tennis' GROUP BY season_year
  )
  SELECT COALESCE(min(year) FILTER (WHERE NOT over), max(year)) FROM seasons;
$$;
REVOKE ALL ON FUNCTION public.current_season(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_season(text) TO anon, authenticated, service_role;

ALTER TABLE paddocks ALTER COLUMN season SET DEFAULT current_season('f1');
-- Everything that writes here names the season. Without it a write must fail, not land in 2026.
ALTER TABLE f1_races ALTER COLUMN season DROP DEFAULT;
ALTER TABLE f1_bets_race ALTER COLUMN season DROP DEFAULT;
ALTER TABLE f1_bets_year ALTER COLUMN season DROP DEFAULT;
ALTER TABLE f1_scores ALTER COLUMN season DROP DEFAULT;

-- Without a year these use the season of the group.
CREATE OR REPLACE FUNCTION public.create_player_box(p_name text, p_season_year integer DEFAULT NULL::integer, p_circle_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_box_id uuid;
  v_invite text;
  v_caller uuid := auth.uid();
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;

  IF p_circle_id IS NULL THEN
    RAISE EXCEPTION 'CIRCLE_REQUIRED: a player box must be linked to a Clubhouse';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM circle_members WHERE circle_id = p_circle_id AND user_id = v_caller) THEN
    RAISE EXCEPTION 'NOT_CIRCLE_MEMBER: you are not a member of this Clubhouse';
  END IF;

  INSERT INTO player_boxes (name, season_year, created_by, circle_id)
  VALUES (p_name, COALESCE(p_season_year, current_season('tennis')), v_caller, p_circle_id)
  RETURNING id, invite_code INTO v_box_id, v_invite;

  INSERT INTO player_box_members (player_box_id, user_id)
  VALUES (v_box_id, v_caller);

  INSERT INTO circle_player_boxes (circle_id, player_box_id)
  VALUES (p_circle_id, v_box_id)
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object('player_box_id', v_box_id, 'invite_code', v_invite);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_paddock_leaderboard(p_paddock_id uuid)
 RETURNS TABLE(user_id uuid, display_name text, avatar_url text, total_points bigint, race_points bigint, year_points bigint, races_scored bigint, rank bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    pm.user_id,
    u.username                              AS display_name,
    u.avatar_url,
    COALESCE(SUM(s.total_points), 0)        AS total_points,
    COALESCE(SUM(s.total_points) FILTER (WHERE s.score_type = 'race'), 0) AS race_points,
    COALESCE(SUM(s.total_points) FILTER (WHERE s.score_type = 'year'), 0) AS year_points,
    COUNT(s.id) FILTER (WHERE s.score_type = 'race')                       AS races_scored,
    RANK() OVER (ORDER BY COALESCE(SUM(s.total_points), 0) DESC)           AS rank
  FROM paddock_members pm
  JOIN paddocks p ON p.id = pm.paddock_id
  JOIN public.users u ON u.id = pm.user_id
  LEFT JOIN f1_scores s ON s.user_id = pm.user_id AND s.season = p.season
  WHERE pm.paddock_id = p_paddock_id
  GROUP BY pm.user_id, u.username, u.avatar_url;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_player_box_leaderboard(p_player_box_id uuid, p_season_year integer DEFAULT NULL::integer)
 RETURNS TABLE(user_id uuid, username text, total_points integer, tournaments_played integer, best_tournament_pts integer, worst_dropped integer, rank integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  JOIN tennis_season_points(COALESCE(p_season_year, (SELECT season_year FROM player_boxes WHERE id = p_player_box_id))) p ON p.user_id = m.user_id
  JOIN users u ON u.id = m.user_id
  WHERE m.player_box_id = p_player_box_id
  ORDER BY place;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_tennis_season_summary(p_player_box_id uuid, p_season_year integer DEFAULT NULL::integer)
 RETURNS TABLE(user_id uuid, username text, tournament_id uuid, tournament_name text, tournament_type text, sort_order integer, total_points integer, base_points integer, captain_bonus integer, ace_card_bonus integer, breakdown jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM player_box_members pbm
    WHERE pbm.player_box_id = p_player_box_id AND pbm.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER';
  END IF;

  RETURN QUERY
  SELECT
    pbm.user_id,
    u.username,
    tt.id,
    tt.name,
    tt.tournament_type::text,
    tt.sort_order,
    COALESCE(tts.total_points, 0)::int,
    COALESCE(tts.base_points, 0)::int,
    COALESCE(tts.captain_bonus, 0)::int,
    COALESCE(tts.ace_card_bonus, 0)::int,
    tts.breakdown
  FROM player_box_members pbm
  JOIN users u ON u.id = pbm.user_id
  CROSS JOIN tennis_tournaments tt
  LEFT JOIN tennis_tournament_scores tts
    ON tts.user_id = pbm.user_id AND tts.tournament_id = tt.id
  WHERE pbm.player_box_id = p_player_box_id
    AND tt.season_year = COALESCE(p_season_year, (SELECT season_year FROM player_boxes WHERE id = p_player_box_id))
    AND tt.status IN ('in_progress', 'qf_captain_open', 'completed')
  ORDER BY u.username, tt.sort_order;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_tennis_tournament_list(p_season_year integer DEFAULT NULL::integer)
 RETURNS TABLE(tournament_id uuid, name text, tournament_type text, surface text, draw_size integer, start_date date, end_date date, roster_lock_at timestamp with time zone, status text, sort_order integer, player_count bigint, has_my_roster boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF; RETURN QUERY SELECT tt.id, tt.name, tt.tournament_type::text, tt.surface::text, tt.draw_size, tt.start_date, tt.end_date, tt.roster_lock_at, tt.status, tt.sort_order, COUNT(DISTINCT ttp.id) AS player_count, EXISTS (SELECT 1 FROM tennis_rosters tr WHERE tr.tournament_id = tt.id AND tr.user_id = auth.uid()) AS has_my_roster FROM tennis_tournaments tt LEFT JOIN tennis_tournament_players ttp ON ttp.tournament_id = tt.id WHERE tt.season_year = COALESCE(p_season_year, current_season('tennis')) GROUP BY tt.id ORDER BY tt.sort_order; END; $function$;

-- It counted only the row of the person asking: every group had "1 members".
CREATE OR REPLACE FUNCTION public.get_my_paddocks()
 RETURNS TABLE(paddock_id uuid, name text, invite_code text, role text, member_count bigint, season integer, archived boolean, archived_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.name,
    p.invite_code,
    pm.role,
    (SELECT COUNT(*) FROM paddock_members all_of WHERE all_of.paddock_id = p.id) AS member_count,
    p.season,
    p.archived,
    p.archived_at
  FROM paddock_members pm
  JOIN paddocks p ON p.id = pm.paddock_id
  WHERE pm.user_id = auth.uid()
  ORDER BY pm.joined_at;
END;
$function$;
