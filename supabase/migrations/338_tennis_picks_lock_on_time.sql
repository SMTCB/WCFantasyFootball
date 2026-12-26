-- Tennis squads, and the group picks of the ATP Finals, lock when the countdown ends.
--   Only the status was checked, so both could change until an admin started the tournament.
--   A tournament without a lock time still follows its status.

CREATE OR REPLACE FUNCTION public.submit_tennis_roster(p_tournament_id uuid, p_tier1 uuid, p_tier2a uuid, p_tier2b uuid, p_tier3a uuid, p_tier3b uuid, p_tier4a uuid, p_tier4b uuid, p_ace_card text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$ DECLARE v_uid uuid := auth.uid(); v_tournament tennis_tournaments%ROWTYPE; v_player_ids uuid[]; v_existing_card text; BEGIN IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF; SELECT * INTO v_tournament FROM tennis_tournaments WHERE id = p_tournament_id; IF NOT FOUND THEN RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND'; END IF; IF v_tournament.tournament_type = 'atp_finals' THEN RAISE EXCEPTION 'USE_ATP_FINALS_SUBMISSION'; END IF; IF v_tournament.status <> 'roster_open' OR v_tournament.roster_lock_at <= now() THEN RAISE EXCEPTION 'ROSTER_LOCKED'; END IF; IF p_tier1 IS NULL OR p_tier2a IS NULL OR p_tier2b IS NULL OR p_tier3a IS NULL OR p_tier3b IS NULL OR p_tier4a IS NULL OR p_tier4b IS NULL THEN RAISE EXCEPTION 'ALL_SLOTS_REQUIRED'; END IF; v_player_ids := ARRAY[p_tier1,p_tier2a,p_tier2b,p_tier3a,p_tier3b,p_tier4a,p_tier4b]; IF (SELECT COUNT(DISTINCT x) FROM UNNEST(v_player_ids) AS t(x)) < 7 THEN RAISE EXCEPTION 'DUPLICATE_PLAYERS'; END IF; IF NOT EXISTS (SELECT 1 FROM tennis_tournament_players WHERE id=p_tier1  AND tournament_id=p_tournament_id AND tier=1) THEN RAISE EXCEPTION 'INVALID_PLAYER_TIER1';  END IF; IF NOT EXISTS (SELECT 1 FROM tennis_tournament_players WHERE id=p_tier2a AND tournament_id=p_tournament_id AND tier=2) THEN RAISE EXCEPTION 'INVALID_PLAYER_TIER2A'; END IF; IF NOT EXISTS (SELECT 1 FROM tennis_tournament_players WHERE id=p_tier2b AND tournament_id=p_tournament_id AND tier=2) THEN RAISE EXCEPTION 'INVALID_PLAYER_TIER2B'; END IF; IF NOT EXISTS (SELECT 1 FROM tennis_tournament_players WHERE id=p_tier3a AND tournament_id=p_tournament_id AND tier=3) THEN RAISE EXCEPTION 'INVALID_PLAYER_TIER3A'; END IF; IF NOT EXISTS (SELECT 1 FROM tennis_tournament_players WHERE id=p_tier3b AND tournament_id=p_tournament_id AND tier=3) THEN RAISE EXCEPTION 'INVALID_PLAYER_TIER3B'; END IF; IF NOT EXISTS (SELECT 1 FROM tennis_tournament_players WHERE id=p_tier4a AND tournament_id=p_tournament_id AND tier=4) THEN RAISE EXCEPTION 'INVALID_PLAYER_TIER4A'; END IF; IF NOT EXISTS (SELECT 1 FROM tennis_tournament_players WHERE id=p_tier4b AND tournament_id=p_tournament_id AND tier=4) THEN RAISE EXCEPTION 'INVALID_PLAYER_TIER4B'; END IF; IF p_ace_card IS NOT NULL THEN IF p_ace_card NOT IN ('underdog_boost','safety_net','surface_specialist','dark_horse_insurance') THEN RAISE EXCEPTION 'INVALID_ACE_CARD_TYPE'; END IF; IF NOT EXISTS (SELECT 1 FROM tennis_ace_cards WHERE user_id=v_uid AND season_year=v_tournament.season_year AND card_type=p_ace_card AND (used_tournament_id IS NULL OR used_tournament_id=p_tournament_id)) THEN RAISE EXCEPTION 'ACE_CARD_UNAVAILABLE'; END IF; END IF; SELECT ace_card_type INTO v_existing_card FROM tennis_rosters WHERE user_id=v_uid AND tournament_id=p_tournament_id; IF v_existing_card IS NOT NULL AND v_existing_card IS DISTINCT FROM p_ace_card THEN UPDATE tennis_ace_cards SET used_tournament_id=NULL,used_at=NULL WHERE user_id=v_uid AND season_year=v_tournament.season_year AND card_type=v_existing_card; END IF; IF p_ace_card IS NOT NULL THEN UPDATE tennis_ace_cards SET used_tournament_id=p_tournament_id,used_at=now() WHERE user_id=v_uid AND season_year=v_tournament.season_year AND card_type=p_ace_card; END IF; INSERT INTO tennis_rosters(user_id,tournament_id,tier1_player_id,tier2a_player_id,tier2b_player_id,tier3a_player_id,tier3b_player_id,tier4a_player_id,tier4b_player_id,ace_card_type,locked_at) VALUES(v_uid,p_tournament_id,p_tier1,p_tier2a,p_tier2b,p_tier3a,p_tier3b,p_tier4a,p_tier4b,p_ace_card,now()) ON CONFLICT(user_id,tournament_id) DO UPDATE SET tier1_player_id=EXCLUDED.tier1_player_id,tier2a_player_id=EXCLUDED.tier2a_player_id,tier2b_player_id=EXCLUDED.tier2b_player_id,tier3a_player_id=EXCLUDED.tier3a_player_id,tier3b_player_id=EXCLUDED.tier3b_player_id,tier4a_player_id=EXCLUDED.tier4a_player_id,tier4b_player_id=EXCLUDED.tier4b_player_id,ace_card_type=EXCLUDED.ace_card_type,locked_at=EXCLUDED.locked_at; RETURN jsonb_build_object('locked_at',now(),'ace_card',p_ace_card); END; $function$
;

CREATE OR REPLACE FUNCTION public.submit_atp_finals_group_picks(p_season_year integer, p_picks jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_uid       uuid := auth.uid();
  v_status    text;
  v_lock_at   timestamptz;
  v_pick      jsonb;
  v_match_num int;
  v_picked_id uuid;
  v_match     tennis_atp_finals_matches%ROWTYPE;
  v_count     int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;

  SELECT status, roster_lock_at INTO v_status, v_lock_at
  FROM tennis_tournaments
  WHERE season_year = p_season_year AND tournament_type = 'atp_finals';
  IF NOT FOUND THEN RAISE EXCEPTION 'ATP_FINALS_NOT_FOUND'; END IF;
  -- 'roster_open' is repurposed as "group picks open" for ATP Finals
  IF v_status <> 'roster_open' OR v_lock_at <= now() THEN RAISE EXCEPTION 'GROUP_PICKS_LOCKED'; END IF;

  IF jsonb_array_length(p_picks) <> 12 THEN
    RAISE EXCEPTION 'EXACTLY_12_PICKS_REQUIRED';
  END IF;

  FOR v_pick IN SELECT * FROM jsonb_array_elements(p_picks) LOOP
    v_match_num := (v_pick->>'match_number')::int;
    v_picked_id := (v_pick->>'picked_player_id')::uuid;

    IF v_match_num < 1 OR v_match_num > 12 THEN
      RAISE EXCEPTION 'INVALID_MATCH_NUMBER';
    END IF;

    SELECT * INTO v_match
    FROM tennis_atp_finals_matches
    WHERE season_year = p_season_year AND match_number = v_match_num;
    IF NOT FOUND THEN RAISE EXCEPTION 'MATCH_NOT_SEEDED'; END IF;

    IF v_picked_id IS DISTINCT FROM v_match.player_a_id
       AND v_picked_id IS DISTINCT FROM v_match.player_b_id
    THEN
      RAISE EXCEPTION 'INVALID_PICK_FOR_MATCH';
    END IF;

    INSERT INTO tennis_atp_finals_picks (user_id, season_year, match_number, picked_player_id, locked_at)
    VALUES (v_uid, p_season_year, v_match_num, v_picked_id, now())
    ON CONFLICT (user_id, season_year, match_number) DO UPDATE SET
      picked_player_id = EXCLUDED.picked_player_id,
      locked_at        = EXCLUDED.locked_at;

    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('locked_count', v_count, 'locked_at', now());
END;
$function$
;
