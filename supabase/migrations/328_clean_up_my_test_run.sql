-- Migration 328: let the live test battery clean up after itself
--
-- The battery (e2e/live) signs in as ordinary TEST_ people and creates leagues named TEST_auto_*.
-- They cannot delete those leagues directly once a player is signed: squad_events refers to the
-- league and has no delete rule. This function removes them, and can reach nothing else. A league
-- goes only if ALL of these hold: the caller made it, the caller is a TEST_ account at
-- clubhouse.test, its name starts with TEST_auto_, and every member is a TEST_ account too.
--
-- It also removes the caller's finished "Test bet ..." bets against another TEST_ account, with their
-- lines in the Room. Otherwise the limit of 5 bets a day per person stops the battery on its third
-- run. Unfinished bets stay, because coins are still on the table. The coin history is kept: its
-- link to a removed bet becomes empty.
--
-- p_name removes one league by name. Leagues over two hours old (left by a crashed run) always go.
-- Adds one function. Changes no table and no existing row.

CREATE OR REPLACE FUNCTION public.clean_up_my_test_run(p_name text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ids  uuid[];
  v_bets uuid[];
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

  DELETE FROM clubhouse_messages WHERE bet_ref ->> 'ref_id' = ANY (v_bets::text[]);
  DELETE FROM p2p_challenges WHERE id = ANY (v_bets);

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

REVOKE ALL ON FUNCTION public.clean_up_my_test_run(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clean_up_my_test_run(text) TO authenticated;
