-- The live test battery also cleans up its bets for the whole Clubhouse (phase 1, step 4).
--
-- Since 355 and 356 a bet can be made in one tap. The battery plays that in TEST_Clubhouse after every release, and a
-- person may make five bets a day in a Clubhouse: without this it would stop at its third run of the day.
--
-- Beside what it did (328), clean_up_my_test_run now removes the caller's own bets "Test bet ..." and "Who scores most ..."
-- on a TEST_auto_ league, with their lines in the Room. One that a failed run left open is cancelled first, so that
-- everybody in it gets their coins back. Never with a real person in it. The coin history stays.
-- Replaces one function that only TEST_ accounts can use. Changes no table and no existing row.

CREATE OR REPLACE FUNCTION public.clean_up_my_test_run(p_name text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ids    uuid[];
  v_bets   uuid[];
  v_groups uuid[];
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users u JOIN auth.users a ON a.id = u.id
    WHERE u.id = auth.uid() AND u.username LIKE 'TEST\_%' AND a.email LIKE 'test\_%@clubhouse.test'
  ) THEN
    RAISE EXCEPTION 'Only the automated test accounts can do this';
  END IF;

  SELECT array_agg(c.id) INTO v_bets
  FROM p2p_challenges c JOIN users o ON o.id = c.opponent_id
  WHERE c.challenger_id = auth.uid()
    AND o.username LIKE 'TEST\_%'
    AND c.question LIKE 'Test bet %'
    AND c.status = 'resolved';

  SELECT array_agg(b.id) INTO v_groups
  FROM p2p_bets b
  WHERE b.creator_id = auth.uid()
    AND (b.question LIKE 'Test bet %' OR (b.matchday_id IS NOT NULL AND b.question LIKE 'Who scores most in GW%? TEST\_auto\_%'))
    AND NOT EXISTS (
      SELECT 1 FROM p2p_bet_participants p JOIN users u ON u.id = p.user_id
      WHERE p.bet_id = b.id AND u.username NOT LIKE 'TEST\_%'
    );
  PERFORM cancel_p2p_bet(id) FROM p2p_bets
  WHERE id = ANY (v_groups) AND status = 'open'
    AND (matchday_id IS NULL OR (ends_at > now() AND NOT p2p_round_started(league_id, matchday_id)));
  SELECT array_agg(id) INTO v_groups FROM p2p_bets WHERE id = ANY (v_groups) AND status IN ('resolved', 'cancelled');

  DELETE FROM clubhouse_messages WHERE bet_ref ->> 'ref_id' = ANY ((v_bets || v_groups)::text[]);
  DELETE FROM p2p_challenges WHERE id = ANY (v_bets);
  DELETE FROM p2p_bets WHERE id = ANY (v_groups);

  SELECT array_agg(l.id) INTO v_ids
  FROM leagues l
  WHERE l.created_by = auth.uid()
    AND l.name LIKE 'TEST\_auto\_%'
    AND (l.name = p_name OR l.created_at < now() - interval '2 hours')
    AND NOT EXISTS (
      SELECT 1 FROM league_members m JOIN users u ON u.id = m.user_id
      WHERE m.league_id = l.id AND u.username NOT LIKE 'TEST\_%'
    );

  IF v_ids IS NULL THEN RETURN 0; END IF;

  DELETE FROM squad_events WHERE league_id = ANY (v_ids);
  DELETE FROM leagues WHERE id = ANY (v_ids);
  RETURN array_length(v_ids, 1);
END;
$$;
