-- Screens update by themselves.
--   The app has always listened for changes to these tables, but the database only sent those of the
--   chat. Everyone receives only rows their own access rules let them read.
--   player_match_stats and fixtures stay out: they change in bulk during matches, and live points
--   refresh once a minute.
--   A member's total is only written when it changes. It was rewritten every two minutes on match
--   days, and each of those would now reach every open screen.

DO $$
DECLARE
  v_table text;
BEGIN
  -- A plain Postgres, as in the unit tests, has no such list.
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RETURN;
  END IF;
  FOREACH v_table IN ARRAY ARRAY[
    'bet_instances',
    'bet_submissions',
    'clubhouse_notifications',
    'coin_wallets',
    'draft_allocations',
    'gazette_entries',
    'league_members',
    'league_notifications',
    'p2p_bet_participants',
    'p2p_bets',
    'p2p_challenges',
    'trade_proposals'
  ] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_table) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.aggregate_league_member_points(p_league_id uuid, p_user_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_fantasy_points NUMERIC(10,2) := 0;
  v_bet_rewards    NUMERIC(10,2) := 0;
  v_traded         NUMERIC(10,2) := 0;
  v_total          NUMERIC(10,2);
BEGIN
  -- Anonymous API requests may not recalculate points.
  IF current_setting('role', true) = 'anon' THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Sum fantasy_points for all squads owned by this user in this league.
  SELECT COALESCE(SUM(fp.total), 0)
  INTO v_fantasy_points
  FROM fantasy_points fp
  JOIN squads s ON s.id = fp.squad_id
  WHERE s.league_id = p_league_id
    AND s.user_id   = p_user_id;

  -- Sum resolved 'points'-type bet rewards only (L3.7: exclude 'budget' rewards).
  -- bet_submissions links to the manager through squad_id → squads.user_id.
  SELECT COALESCE(SUM(bs.reward_awarded), 0)
  INTO v_bet_rewards
  FROM bet_submissions bs
  JOIN bet_instances   bi ON bi.id = bs.bet_instance_id
  JOIN squads          s  ON s.id  = bs.squad_id
  WHERE bi.league_id      = p_league_id
    AND s.user_id          = p_user_id
    AND bs.reward_awarded IS NOT NULL
    AND bi.status          = 'resolved'
    AND bi.reward_type     = 'points';

  -- Points given or received as part of an accepted trade.
  SELECT COALESCE(SUM(CASE WHEN s.id = tp.target_squad_id THEN tp.points_sweetener ELSE -tp.points_sweetener END), 0)
  INTO v_traded
  FROM trade_proposals tp
  JOIN squads s ON s.id IN (tp.proposer_squad_id, tp.target_squad_id)
  WHERE tp.league_id = p_league_id
    AND tp.status    = 'accepted'
    AND s.user_id    = p_user_id;

  v_total := ROUND((v_fantasy_points + v_bet_rewards + v_traded)::numeric, 2);

  UPDATE public.league_members
  SET total_points = v_total
  WHERE league_id = p_league_id
    AND user_id   = p_user_id
    AND total_points IS DISTINCT FROM v_total;

  RETURN v_total;
END;
$function$
;
