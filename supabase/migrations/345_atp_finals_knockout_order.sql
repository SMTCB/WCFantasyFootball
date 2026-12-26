-- The semi-finals can be picked before the final's players are known. Until now all three knockout
-- picks had to come together, and each had to be one of that match's players, so nobody could pick
-- anything until the semi-finals were played. A match that has a winner can no longer be picked.

CREATE OR REPLACE FUNCTION public.submit_atp_finals_knockout_picks(p_season_year integer, p_picks jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  v_uid            uuid := auth.uid();
  v_status         text;
  v_unresolved_grp int;
  v_pick           jsonb;
  v_match_num      int;
  v_picked_id      uuid;
  v_match          tennis_atp_finals_matches%ROWTYPE;
  v_count          int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;

  SELECT status INTO v_status
  FROM tennis_tournaments
  WHERE season_year = p_season_year AND tournament_type = 'atp_finals';
  IF NOT FOUND THEN RAISE EXCEPTION 'ATP_FINALS_NOT_FOUND'; END IF;
  IF v_status <> 'qf_captain_open' THEN RAISE EXCEPTION 'KNOCKOUT_PICKS_LOCKED'; END IF;

  -- All 12 group matches must have results before knockout picks open
  SELECT COUNT(*) INTO v_unresolved_grp
  FROM tennis_atp_finals_matches
  WHERE season_year = p_season_year AND match_type = 'group' AND result_entered_at IS NULL;
  IF v_unresolved_grp > 0 THEN RAISE EXCEPTION 'GROUP_STAGE_INCOMPLETE'; END IF;

  IF jsonb_array_length(p_picks) NOT BETWEEN 1 AND 3 THEN
    RAISE EXCEPTION 'ONE_TO_THREE_PICKS_REQUIRED';
  END IF;

  FOR v_pick IN SELECT * FROM jsonb_array_elements(p_picks) LOOP
    v_match_num := (v_pick->>'match_number')::int;
    v_picked_id := (v_pick->>'picked_player_id')::uuid;

    IF v_match_num < 13 OR v_match_num > 15 THEN
      RAISE EXCEPTION 'INVALID_KNOCKOUT_MATCH_NUMBER';
    END IF;

    SELECT * INTO v_match
    FROM tennis_atp_finals_matches
    WHERE season_year = p_season_year AND match_number = v_match_num;
    IF NOT FOUND OR v_match.player_a_id IS NULL OR v_match.player_b_id IS NULL THEN
      RAISE EXCEPTION 'KNOCKOUT_MATCH_NOT_SEEDED';
    END IF;
    IF v_match.winner_player_id IS NOT NULL THEN RAISE EXCEPTION 'MATCH_ALREADY_DECIDED'; END IF;

    IF v_picked_id IS DISTINCT FROM v_match.player_a_id
       AND v_picked_id IS DISTINCT FROM v_match.player_b_id
    THEN
      RAISE EXCEPTION 'INVALID_PICK_FOR_KNOCKOUT_MATCH';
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
$function$;
