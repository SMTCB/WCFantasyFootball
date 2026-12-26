-- A whole transfer basket in one call: everything is saved, or nothing.
-- The app sent one call per player, about 24 seconds for a first team, and a failure halfway
-- left a team half changed.

-- p_max_other_owners: how many other managers may have the same player. NULL is no limit (classic).
-- The caller (process-transfer) has checked the market, the matches and the clubs.
CREATE OR REPLACE FUNCTION public.execute_transfers_atomic(
  p_squad_id         uuid,
  p_sells            text[],
  p_buys             text[],
  p_pos_limits       jsonb,
  p_squad_max        int,
  p_club_max         int,
  p_league_id        uuid,
  p_matchday_id      text,
  p_max_other_owners int DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_id      text;
  v_result  jsonb;
  v_penalty boolean := false;
  v_others  int;
BEGIN
  IF p_max_other_owners IS NOT NULL THEN
    -- Two managers who want the same player at the same moment wait for each other.
    PERFORM pg_advisory_xact_lock(hashtextextended('transfers:' || p_league_id, 0));
  END IF;

  -- The error at the end of this block undoes everything done inside it.
  BEGIN
    FOREACH v_id IN ARRAY p_sells LOOP
      v_result := execute_transfer_atomic(p_squad_id, 'sell', v_id, NULL, 99, 99, 99, p_league_id, p_matchday_id);
      IF NOT (v_result->>'ok')::boolean THEN RAISE EXCEPTION USING ERRCODE = 'TR001'; END IF;
    END LOOP;

    FOREACH v_id IN ARRAY p_buys LOOP
      IF p_max_other_owners IS NOT NULL THEN
        SELECT count(*) INTO v_others FROM squads
         WHERE league_id = p_league_id AND id <> p_squad_id AND players @> ARRAY[v_id]
           AND user_id <> (SELECT user_id FROM squads WHERE id = p_squad_id);
        IF v_others > p_max_other_owners THEN
          v_result := jsonb_build_object('ok', false, 'code', 'PLAYER_TAKEN', 'error', 'Another manager has this player');
          RAISE EXCEPTION USING ERRCODE = 'TR001';
        END IF;
      END IF;
      v_result := execute_transfer_atomic(p_squad_id, 'buy', v_id, NULL,
        COALESCE((SELECT (p_pos_limits->>position)::int FROM players WHERE id = v_id), 99),
        p_squad_max, p_club_max, p_league_id, p_matchday_id);
      IF NOT (v_result->>'ok')::boolean THEN RAISE EXCEPTION USING ERRCODE = 'TR001'; END IF;
      v_penalty := v_penalty OR (v_result->>'penalty_buy')::boolean;
    END LOOP;

    -- A player who is sold can no longer be won in an auction of this manager.
    UPDATE auction_listings SET status = 'cancelled', updated_at = now()
     WHERE league_id = p_league_id AND seller_id = p_squad_id AND status = 'open' AND player_id = ANY(p_sells);
  EXCEPTION WHEN SQLSTATE 'TR001' THEN
    RETURN v_result || jsonb_build_object('player_id', v_id);
  END;

  RETURN v_result || jsonb_build_object('penalty_buy', v_penalty);
END;
$$;

REVOKE ALL ON FUNCTION public.execute_transfers_atomic(uuid, text[], text[], jsonb, int, int, uuid, text, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.execute_transfers_atomic(uuid, text[], text[], jsonb, int, int, uuid, text, int) TO service_role;
