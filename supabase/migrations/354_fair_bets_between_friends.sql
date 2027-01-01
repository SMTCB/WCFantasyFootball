-- Fair rules for bets between friends (phase 1, step 1).
--
-- Group bets
--   * The whole pot goes to the winners. Nothing is removed any more.
--   * A bet always closes: 24 hours after it was made, unless another time was given. It starts at once.
--   * One answer each. Other people's answers can be read once the bet has closed.
--   * Who gave no answer when it closes is not in it and gets the coins back. With fewer than two
--     people left there is no bet: everyone gets the coins back.
--   * A corrected result takes the place of the first one.
--   * It pays as soon as everyone in it has confirmed the result, otherwise after 24 hours as before.
-- Duels
--   * The winner gets both stakes.
--   * One on the points of a round has to be taken before the round starts. An offer that nobody took
--     by then ends, and the coins come back.
--   * Its result is told in the Room, no longer in the news of the league.
--
-- Nothing here reads or writes a league bet, and no league function changes.
-- tests/unit/group-bets.test.js, p2p-challenges.test.js, leagues-untouched.test.js

ALTER TABLE p2p_bet_participants ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
COMMENT ON COLUMN p2p_bet_participants.confirmed_at IS 'When this person agreed with the result that was given. Empty again when the result is corrected.';

-- ── Who can read what ─────────────────────────────────────────────────────────
-- While a bet is open: my own line and my own answer. Once it has closed: everyone's.
ALTER POLICY p2p_bet_participants_select ON p2p_bet_participants USING (
  user_id = auth.uid()
  OR EXISTS (SELECT 1 FROM p2p_bets b WHERE b.id = p2p_bet_participants.bet_id AND b.status <> 'open' AND is_circle_member(b.circle_id))
);
ALTER POLICY p2p_bet_participant_answers_select ON p2p_bet_participant_answers USING (
  EXISTS (SELECT 1 FROM p2p_bet_participants p JOIN p2p_bets b ON b.id = p.bet_id
          WHERE p.id = p2p_bet_participant_answers.participant_id
            AND (p.user_id = auth.uid() OR (b.status <> 'open' AND is_circle_member(b.circle_id))))
);

-- Who is in a bet, without what they answered.
CREATE FUNCTION p2p_bet_people(p_bet_id uuid) RETURNS TABLE (user_id uuid, username text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT u.id, u.username
  FROM p2p_bets b JOIN p2p_bet_participants pp ON pp.bet_id = b.id AND pp.status = 'joined' JOIN users u ON u.id = pp.user_id
  WHERE b.id = p_bet_id AND is_circle_member(b.circle_id)
  ORDER BY pp.joined_at, pp.id;
$function$;
REVOKE EXECUTE ON FUNCTION p2p_bet_people(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION p2p_bet_people(uuid) TO authenticated;

-- ── Making, joining, answering ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION create_p2p_bet(p_circle_id uuid, p_question text, p_answer_mode text, p_allow_multiple_answers boolean, p_target_mode text, p_target_user_ids uuid[], p_options text[], p_stake_coins integer, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_bet_id      uuid;
  v_option_id   uuid;
  v_label       text;
  v_idx         int := 0;
  v_target      uuid;
  v_daily_count int;
  v_ends_at     timestamptz := COALESCE(p_ends_at, now() + interval '24 hours');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF NOT is_circle_member(p_circle_id) THEN
    RAISE EXCEPTION 'NOT_CIRCLE_MEMBER';
  END IF;
  IF p_answer_mode NOT IN ('freeform_text', 'multiple_choice') THEN
    RAISE EXCEPTION 'INVALID_ANSWER_MODE';
  END IF;
  IF p_target_mode NOT IN ('selected_users', 'whole_clubhouse') THEN
    RAISE EXCEPTION 'INVALID_TARGET_MODE';
  END IF;
  IF p_stake_coins < 10 OR p_stake_coins > 500 THEN
    RAISE EXCEPTION 'INVALID_STAKE';
  END IF;
  IF char_length(coalesce(p_question, '')) NOT BETWEEN 1 AND 140 THEN
    RAISE EXCEPTION 'INVALID_QUESTION';
  END IF;
  IF v_ends_at <= now() THEN
    RAISE EXCEPTION 'INVALID_TIME_WINDOW';
  END IF;

  IF p_answer_mode = 'multiple_choice' THEN
    IF p_options IS NULL OR array_length(p_options, 1) < 2 OR array_length(p_options, 1) > 8 THEN
      RAISE EXCEPTION 'INVALID_OPTIONS';
    END IF;
  ELSE
    IF p_options IS NOT NULL AND array_length(p_options, 1) > 0 THEN
      RAISE EXCEPTION 'OPTIONS_NOT_ALLOWED';
    END IF;
  END IF;

  IF p_target_mode = 'selected_users' THEN
    IF p_target_user_ids IS NULL OR array_length(p_target_user_ids, 1) < 1 OR array_length(p_target_user_ids, 1) > 50 THEN
      RAISE EXCEPTION 'INVALID_TARGETS';
    END IF;
    FOREACH v_target IN ARRAY p_target_user_ids LOOP
      IF NOT EXISTS (SELECT 1 FROM circle_members WHERE circle_id = p_circle_id AND user_id = v_target) THEN
        RAISE EXCEPTION 'TARGET_NOT_CIRCLE_MEMBER';
      END IF;
    END LOOP;
  ELSE
    IF p_target_user_ids IS NOT NULL AND array_length(p_target_user_ids, 1) > 0 THEN
      RAISE EXCEPTION 'TARGETS_NOT_ALLOWED';
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_daily_count
  FROM p2p_bets
  WHERE creator_id = auth.uid() AND circle_id = p_circle_id AND created_at > now() - interval '24 hours';
  IF v_daily_count >= 5 THEN
    RAISE EXCEPTION 'DAILY_BET_LIMIT_EXCEEDED';
  END IF;

  INSERT INTO p2p_bets (
    circle_id, creator_id, question, answer_mode, allow_multiple_answers,
    target_mode, stake_coins, ends_at
  ) VALUES (
    p_circle_id, auth.uid(), p_question, p_answer_mode, false,
    p_target_mode, p_stake_coins, v_ends_at
  ) RETURNING id INTO v_bet_id;

  IF p_answer_mode = 'multiple_choice' THEN
    FOREACH v_label IN ARRAY p_options LOOP
      INSERT INTO p2p_bet_options (bet_id, label, sort_order) VALUES (v_bet_id, v_label, v_idx);
      v_idx := v_idx + 1;
    END LOOP;
  END IF;

  IF p_target_mode = 'selected_users' THEN
    FOREACH v_target IN ARRAY p_target_user_ids LOOP
      INSERT INTO p2p_bet_targets (bet_id, user_id) VALUES (v_bet_id, v_target);
    END LOOP;
  END IF;

  -- Creator auto-joins as the first participant (mirrors the 1:1 challenge flow,
  -- where the challenger's stake moves to escrow the moment they send it).
  PERFORM debit_coins_to_escrow(auth.uid(), p_stake_coins, NULL, jsonb_build_object('bet_id', v_bet_id), v_bet_id);
  INSERT INTO p2p_bet_participants (bet_id, user_id, status, stake_coins, joined_at)
  VALUES (v_bet_id, auth.uid(), 'joined', p_stake_coins, now());

  PERFORM post_bet_activity_message(
    p_circle_id, auth.uid(),
    '🎲 New bet: ' || p_question || ' · ' || p_stake_coins || ' coins',
    jsonb_build_object('ref_kind', 'bet', 'ref_id', v_bet_id, 'event', 'created', 'question', p_question, 'stake_coins', p_stake_coins)
  );

  RETURN v_bet_id;
END;
$function$;

CREATE OR REPLACE FUNCTION join_p2p_bet(p_bet_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_bet p2p_bets%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_bet FROM p2p_bets WHERE id = p_bet_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BET_NOT_FOUND';
  END IF;
  IF v_bet.status <> 'open' THEN
    RAISE EXCEPTION 'BET_NOT_OPEN';
  END IF;
  IF v_bet.ends_at IS NOT NULL AND v_bet.ends_at <= now() THEN
    RAISE EXCEPTION 'BET_WINDOW_CLOSED';
  END IF;
  IF EXISTS (SELECT 1 FROM p2p_bet_participants WHERE bet_id = p_bet_id AND user_id = auth.uid() AND status = 'joined') THEN
    RAISE EXCEPTION 'ALREADY_JOINED';
  END IF;

  IF v_bet.target_mode = 'whole_clubhouse' THEN
    IF NOT is_circle_member(v_bet.circle_id) THEN
      RAISE EXCEPTION 'NOT_CIRCLE_MEMBER';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM p2p_bet_targets WHERE bet_id = p_bet_id AND user_id = auth.uid()) THEN
      RAISE EXCEPTION 'NOT_INVITED';
    END IF;
  END IF;

  PERFORM debit_coins_to_escrow(auth.uid(), v_bet.stake_coins, NULL, jsonb_build_object('bet_id', p_bet_id), p_bet_id);

  INSERT INTO p2p_bet_participants (bet_id, user_id, status, stake_coins, joined_at)
  VALUES (p_bet_id, auth.uid(), 'joined', v_bet.stake_coins, now())
  ON CONFLICT (bet_id, user_id) DO UPDATE
    SET status = 'joined', stake_coins = v_bet.stake_coins, joined_at = now();
  UPDATE p2p_bets SET updated_at = now() WHERE id = p_bet_id; -- so that open screens see that somebody joined
END;
$function$;

-- ── Closing ───────────────────────────────────────────────────────────────────
CREATE FUNCTION _close_p2p_bet(p_bet_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_bet p2p_bets%ROWTYPE;
  v_p   RECORD;
  v_in  int;
BEGIN
  SELECT * INTO v_bet FROM p2p_bets WHERE id = p_bet_id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  -- Who gave no answer is not in it. With one person left nobody is in it.
  SELECT count(*) INTO v_in FROM p2p_bet_participants pp
  WHERE pp.bet_id = p_bet_id AND pp.status = 'joined'
    AND (pp.answer_text IS NOT NULL OR EXISTS (SELECT 1 FROM p2p_bet_participant_answers a WHERE a.participant_id = pp.id));

  FOR v_p IN
    SELECT pp.id, pp.user_id, pp.stake_coins FROM p2p_bet_participants pp
    WHERE pp.bet_id = p_bet_id AND pp.status = 'joined'
      AND (v_in < 2 OR (pp.answer_text IS NULL AND NOT EXISTS (SELECT 1 FROM p2p_bet_participant_answers a WHERE a.participant_id = pp.id)))
  LOOP
    PERFORM release_escrow(v_p.user_id, v_p.stake_coins, NULL,
      jsonb_build_object('bet_id', p_bet_id, 'reason', CASE WHEN v_in < 2 THEN 'nobody_else' ELSE 'no_answer' END), p_bet_id);
    -- In a bet that goes on they are out; one that ends here keeps its people, as a cancelled bet does.
    IF v_in >= 2 THEN UPDATE p2p_bet_participants SET status = 'declined' WHERE id = v_p.id; END IF;
  END LOOP;

  UPDATE p2p_bets SET status = CASE WHEN v_in < 2 THEN 'cancelled' ELSE 'closed' END, updated_at = now() WHERE id = p_bet_id;
  IF v_in < 2 THEN
    PERFORM post_bet_activity_message(
      v_bet.circle_id, v_bet.creator_id,
      '⚖️ Not enough answers, coins returned: ' || v_bet.question,
      jsonb_build_object('ref_kind', 'bet', 'ref_id', p_bet_id, 'event', 'resolved', 'question', v_bet.question, 'stake_coins', v_bet.stake_coins)
    );
  END IF;
END;
$function$;
REVOKE EXECUTE ON FUNCTION _close_p2p_bet(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION close_p2p_bet(p_bet_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM p2p_bets WHERE id = p_bet_id AND creator_id = auth.uid() AND status = 'open' FOR UPDATE) THEN
    RAISE EXCEPTION 'BET_NOT_FOUND_OR_NOT_OPEN';
  END IF;
  PERFORM _close_p2p_bet(p_bet_id);
END;
$function$;

CREATE OR REPLACE FUNCTION auto_close_expired_bets()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'ADMIN_ONLY';
  END IF;

  FOR v_id IN SELECT id FROM p2p_bets WHERE status = 'open' AND ends_at <= now() LOOP
    BEGIN
      PERFORM _close_p2p_bet(v_id);
    EXCEPTION WHEN OTHERS THEN -- one bet that cannot close must not hold up the others
      RAISE WARNING 'auto_close_expired_bets: failed for bet %: %', v_id, SQLERRM;
    END;
  END LOOP;
END;
$function$;

-- ── The result ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION declare_bet_outcome(p_bet_id uuid, p_winning_option_ids uuid[] DEFAULT NULL::uuid[], p_winning_user_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_bet p2p_bets%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_bet FROM p2p_bets WHERE id = p_bet_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BET_NOT_FOUND';
  END IF;
  IF v_bet.creator_id <> auth.uid() THEN
    RAISE EXCEPTION 'NOT_BET_CREATOR';
  END IF;
  IF v_bet.status <> 'closed' THEN
    RAISE EXCEPTION 'BET_NOT_CLOSED';
  END IF;

  -- A corrected result takes the place of the first one, and everyone is asked again.
  UPDATE p2p_bet_options SET is_correct = false WHERE bet_id = p_bet_id;
  UPDATE p2p_bet_participants SET declared_correct = false, confirmed_at = NULL WHERE bet_id = p_bet_id;

  IF v_bet.answer_mode = 'multiple_choice' THEN
    IF p_winning_option_ids IS NOT NULL AND array_length(p_winning_option_ids, 1) > 0 THEN
      IF (SELECT COUNT(*) FROM p2p_bet_options WHERE bet_id = p_bet_id AND id = ANY(p_winning_option_ids))
         <> array_length(p_winning_option_ids, 1) THEN
        RAISE EXCEPTION 'INVALID_OPTION';
      END IF;
      UPDATE p2p_bet_options SET is_correct = true WHERE bet_id = p_bet_id AND id = ANY(p_winning_option_ids);
      UPDATE p2p_bet_participants pp SET declared_correct = true
      WHERE pp.bet_id = p_bet_id AND pp.status = 'joined' AND EXISTS (
        SELECT 1 FROM p2p_bet_participant_answers pa
        WHERE pa.participant_id = pp.id AND pa.option_id = ANY(p_winning_option_ids)
      );
    END IF;
  ELSE
    IF p_winning_user_ids IS NOT NULL AND array_length(p_winning_user_ids, 1) > 0 THEN
      UPDATE p2p_bet_participants SET declared_correct = true
      WHERE bet_id = p_bet_id AND status = 'joined' AND user_id = ANY(p_winning_user_ids);
    END IF;
  END IF;

  UPDATE p2p_bets
  SET declared_by = auth.uid(), declared_at = now(), objection_deadline = now() + interval '24 hours', updated_at = now()
  WHERE id = p_bet_id;
END;
$function$;

CREATE OR REPLACE FUNCTION settle_bet_coins(p_bet_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pot          int;
  v_winner_count int;
  v_share        int;
  v_left         int;
  v_gets         int;
  v_p            RECORD;
BEGIN
  SELECT COALESCE(SUM(stake_coins), 0) INTO v_pot
  FROM p2p_bet_participants WHERE bet_id = p_bet_id AND status = 'joined';

  SELECT COUNT(*) INTO v_winner_count
  FROM p2p_bet_participants WHERE bet_id = p_bet_id AND status = 'joined' AND is_winner = true;

  IF v_winner_count = 0 THEN
    FOR v_p IN SELECT user_id, stake_coins FROM p2p_bet_participants WHERE bet_id = p_bet_id AND status = 'joined' LOOP
      PERFORM release_escrow(v_p.user_id, v_p.stake_coins, NULL,
        jsonb_build_object('bet_id', p_bet_id, 'reason', 'push'), p_bet_id);
    END LOOP;
    RETURN;
  END IF;

  -- The whole pot is shared. What does not divide goes to the first who joined, a coin each.
  v_share := v_pot / v_winner_count;
  v_left  := v_pot % v_winner_count;

  FOR v_p IN SELECT user_id, stake_coins, is_winner FROM p2p_bet_participants WHERE bet_id = p_bet_id AND status = 'joined' ORDER BY joined_at, id LOOP
    IF v_p.is_winner THEN
      -- One 'win' row for the full payout: the stake already left the balance as a
      -- 'stake' row, so the payout is what comes back.
      v_gets := v_share + CASE WHEN v_left > 0 THEN 1 ELSE 0 END;
      v_left := v_left - 1;
      UPDATE coin_wallets SET balance = balance + v_gets, escrow = escrow - v_p.stake_coins
      WHERE user_id = v_p.user_id AND escrow >= v_p.stake_coins;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'INSUFFICIENT_ESCROW';
      END IF;
      INSERT INTO coin_transactions (user_id, type, amount, bet_id, meta)
      VALUES (v_p.user_id, 'win', v_gets, p_bet_id,
        jsonb_build_object('bet_id', p_bet_id, 'stake', v_p.stake_coins, 'payout', v_gets));
    ELSE
      UPDATE coin_wallets SET escrow = escrow - v_p.stake_coins WHERE user_id = v_p.user_id;
      INSERT INTO coin_transactions (user_id, type, amount, bet_id, meta)
      VALUES (v_p.user_id, 'loss', 0, p_bet_id,
        jsonb_build_object('bet_id', p_bet_id, 'stake_lost', v_p.stake_coins));
    END IF;
  END LOOP;
END;
$function$;

CREATE FUNCTION _pay_declared_p2p_bet(p_bet_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_bet p2p_bets%ROWTYPE;
BEGIN
  SELECT * INTO v_bet FROM p2p_bets WHERE id = p_bet_id AND status = 'closed' AND declared_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE p2p_bet_participants SET is_winner = declared_correct WHERE bet_id = p_bet_id;
  PERFORM settle_bet_coins(p_bet_id);
  UPDATE p2p_bets SET status = 'resolved', resolved_at = now(), updated_at = now() WHERE id = p_bet_id;
  PERFORM post_bet_activity_message(
    v_bet.circle_id, v_bet.creator_id,
    '✅ Bet resolved: ' || v_bet.question,
    jsonb_build_object('ref_kind', 'bet', 'ref_id', p_bet_id, 'event', 'resolved', 'question', v_bet.question, 'stake_coins', v_bet.stake_coins)
  );
END;
$function$;
REVOKE EXECUTE ON FUNCTION _pay_declared_p2p_bet(uuid) FROM PUBLIC, anon, authenticated;

-- "That is right", from somebody in the bet. The last one pays it out.
CREATE FUNCTION confirm_p2p_bet(p_bet_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_bet     p2p_bets%ROWTYPE;
  v_waiting int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  SELECT * INTO v_bet FROM p2p_bets WHERE id = p_bet_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BET_NOT_FOUND';
  END IF;
  IF v_bet.status <> 'closed' OR v_bet.declared_at IS NULL THEN
    RAISE EXCEPTION 'BET_NOT_DECLARED';
  END IF;
  UPDATE p2p_bet_participants SET confirmed_at = COALESCE(confirmed_at, now())
  WHERE bet_id = p_bet_id AND user_id = auth.uid() AND status = 'joined';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_A_PARTICIPANT';
  END IF;

  -- Whoever gave the result agrees with it.
  SELECT count(*) INTO v_waiting FROM p2p_bet_participants
  WHERE bet_id = p_bet_id AND status = 'joined' AND confirmed_at IS NULL AND user_id <> v_bet.declared_by;
  IF v_waiting = 0 THEN
    PERFORM _pay_declared_p2p_bet(p_bet_id);
  END IF;
  RETURN jsonb_build_object('paid', v_waiting = 0, 'waiting_for', v_waiting);
END;
$function$;
REVOKE EXECUTE ON FUNCTION confirm_p2p_bet(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION confirm_p2p_bet(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION finalize_declared_bets()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_bet RECORD;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'ADMIN_ONLY';
  END IF;

  -- Declared, objection window passed -> pay out
  FOR v_bet IN
    SELECT id FROM p2p_bets
    WHERE status = 'closed' AND declared_at IS NOT NULL AND objection_deadline <= now()
    FOR UPDATE SKIP LOCKED
  LOOP
    PERFORM _pay_declared_p2p_bet(v_bet.id);
  END LOOP;

  -- Nobody declared within 7 days of closing -> void, everyone gets their stake back
  FOR v_bet IN
    SELECT id, circle_id, creator_id, question, stake_coins FROM p2p_bets
    WHERE status = 'closed' AND declared_at IS NULL AND updated_at <= now() - interval '7 days'
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE p2p_bet_participants SET is_winner = false, declared_correct = false WHERE bet_id = v_bet.id;
    PERFORM settle_bet_coins(v_bet.id);
    UPDATE p2p_bets SET status = 'resolved', resolved_at = now(), updated_at = now() WHERE id = v_bet.id;
    PERFORM post_bet_activity_message(
      v_bet.circle_id, v_bet.creator_id,
      '⚖️ Bet voided (no result declared, stakes returned): ' || v_bet.question,
      jsonb_build_object('ref_kind', 'bet', 'ref_id', v_bet.id, 'event', 'resolved', 'question', v_bet.question, 'stake_coins', v_bet.stake_coins)
    );
  END LOOP;

  -- Reminder to the creator after 3 days, once
  INSERT INTO clubhouse_notifications (circle_id, user_id, source_type, source_id, type, payload)
  SELECT b.circle_id, b.creator_id, 'p2p_bet', b.id, 'result_needed',
         jsonb_build_object('bet_id', b.id, 'question', b.question)
  FROM p2p_bets b
  WHERE b.status = 'closed' AND b.declared_at IS NULL AND b.updated_at <= now() - interval '3 days'
    AND NOT EXISTS (SELECT 1 FROM clubhouse_notifications n
                    WHERE n.source_id = b.id AND n.type = 'result_needed');
END;
$function$;

CREATE OR REPLACE FUNCTION get_clubhouse_bets(p_circle_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF NOT is_circle_member(p_circle_id) THEN
    RAISE EXCEPTION 'NOT_CIRCLE_MEMBER';
  END IF;

  SELECT jsonb_agg(row_to_json(b) ORDER BY b.created_at DESC) INTO v_result
  FROM (
    SELECT
      bt.*,
      (SELECT jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'sort_order', o.sort_order, 'is_correct', o.is_correct) ORDER BY o.sort_order)
       FROM p2p_bet_options o WHERE o.bet_id = bt.id) AS options,
      (SELECT COUNT(*) FROM p2p_bet_participants pp WHERE pp.bet_id = bt.id AND pp.status = 'joined') AS participant_count,
      EXISTS (SELECT 1 FROM p2p_bet_participants pp WHERE pp.bet_id = bt.id AND pp.user_id = auth.uid() AND pp.status = 'joined') AS is_participant,
      EXISTS (SELECT 1 FROM p2p_bet_participants pp WHERE pp.bet_id = bt.id AND pp.user_id = auth.uid() AND pp.status = 'joined' AND pp.confirmed_at IS NOT NULL) AS i_confirmed,
      -- The result that was given, in words: the right answer, or who was right.
      CASE WHEN bt.declared_at IS NULL THEN NULL
           WHEN bt.answer_mode = 'multiple_choice' THEN (SELECT string_agg(o.label, ', ' ORDER BY o.sort_order) FROM p2p_bet_options o WHERE o.bet_id = bt.id AND o.is_correct)
           ELSE (SELECT string_agg(u.username, ', ' ORDER BY pp.joined_at) FROM p2p_bet_participants pp JOIN users u ON u.id = pp.user_id WHERE pp.bet_id = bt.id AND pp.declared_correct)
      END AS declared,
      (bt.status = 'open' AND (bt.ends_at IS NULL OR bt.ends_at > now())
        AND NOT EXISTS (SELECT 1 FROM p2p_bet_participants pp WHERE pp.bet_id = bt.id AND pp.user_id = auth.uid())
        AND (bt.target_mode = 'whole_clubhouse'
             OR EXISTS (SELECT 1 FROM p2p_bet_targets t WHERE t.bet_id = bt.id AND t.user_id = auth.uid()))) AS can_take
    FROM p2p_bets bt
    WHERE bt.circle_id = p_circle_id
  ) b;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$function$;

-- ── Duels ─────────────────────────────────────────────────────────────────────
-- Has this round of this league begun? Only reads.
CREATE FUNCTION p2p_round_started(p_league_id uuid, p_matchday_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (SELECT 1 FROM leagues l JOIN matchday_deadlines d ON d.tournament_id = l.tournament_id
                 WHERE l.id = p_league_id AND d.matchday_id = p_matchday_id AND d.deadline_at <= now())
      OR EXISTS (SELECT 1 FROM leagues l JOIN fixtures f ON f.tournament_id = l.tournament_id
                 WHERE l.id = p_league_id AND f.matchday_id = p_matchday_id AND f.kickoff_at <= now());
$function$;
REVOKE EXECUTE ON FUNCTION p2p_round_started(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION create_p2p_challenge(p_circle_id uuid, p_opponent_id uuid, p_bet_type text, p_stake_coins integer, p_message text DEFAULT NULL::text, p_league_id uuid DEFAULT NULL::uuid, p_matchday_id text DEFAULT NULL::text, p_question text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_challenger_id   uuid := auth.uid();
  v_challenge_id    uuid;
  v_min_stake       int  := 10;
  v_max_stake       int  := 500;
  v_enabled         boolean := true;
  v_daily_limit     int  := 5;
  v_today_count     int  := 0;
  v_cfg             p2p_config;
  v_resolution_mode text;
BEGIN
  IF v_challenger_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF p_bet_type NOT IN ('gw_total', 'freeform') THEN
    RAISE EXCEPTION 'BET_TYPE_NOT_SUPPORTED';
  END IF;

  -- Both parties must be members of the circle (shared by both bet types).
  -- An open challenge (p_opponent_id IS NULL) has no opponent yet — skip.
  IF NOT is_circle_member(p_circle_id) THEN
    RAISE EXCEPTION 'NOT_CIRCLE_MEMBER';
  END IF;
  IF p_opponent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM circle_members
    WHERE circle_id = p_circle_id AND user_id = p_opponent_id
  ) THEN
    RAISE EXCEPTION 'OPPONENT_NOT_CIRCLE_MEMBER';
  END IF;

  IF p_bet_type = 'gw_total' THEN
    v_resolution_mode := 'auto';
    p_question := NULL;

    IF p_league_id IS NULL OR p_matchday_id IS NULL THEN
      RAISE EXCEPTION 'LEAGUE_AND_MATCHDAY_REQUIRED';
    END IF;

    IF p2p_round_started(p_league_id, p_matchday_id) THEN
      RAISE EXCEPTION 'ROUND_STARTED';
    END IF;

    -- The league must actually belong to this circle
    IF NOT EXISTS (
      SELECT 1 FROM leagues WHERE id = p_league_id AND circle_id = p_circle_id
    ) THEN
      RAISE EXCEPTION 'LEAGUE_NOT_IN_CIRCLE';
    END IF;

    -- Load league p2p config (use defaults if no row)
    SELECT * INTO v_cfg FROM p2p_config WHERE league_id = p_league_id;
    IF FOUND THEN
      v_min_stake   := v_cfg.min_stake;
      v_max_stake   := v_cfg.max_stake;
      v_daily_limit := v_cfg.daily_challenge_limit;
      v_enabled     := v_cfg.challenges_enabled;
    END IF;

    IF NOT v_enabled THEN
      RAISE EXCEPTION 'CHALLENGES_DISABLED';
    END IF;

    -- Daily challenge limit (challenges created today by this user in this league)
    SELECT COUNT(*) INTO v_today_count
    FROM p2p_challenges
    WHERE challenger_id = v_challenger_id
      AND league_id     = p_league_id
      AND created_at    > now() - interval '24 hours';

    IF v_today_count >= v_daily_limit THEN
      RAISE EXCEPTION 'DAILY_LIMIT_REACHED (limit=%)', v_daily_limit;
    END IF;

    -- Both parties must also be members of the specific league this bet is on.
    -- Open challenges check this for the claimant at claim time instead.
    IF NOT EXISTS (
      SELECT 1 FROM league_members
      WHERE league_id = p_league_id AND user_id = v_challenger_id
    ) THEN
      RAISE EXCEPTION 'NOT_LEAGUE_MEMBER';
    END IF;
    IF p_opponent_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM league_members
      WHERE league_id = p_league_id AND user_id = p_opponent_id
    ) THEN
      RAISE EXCEPTION 'OPPONENT_NOT_MEMBER';
    END IF;

    -- No duplicate pending/accepted challenge between same pair in same matchday
    IF EXISTS (
      SELECT 1 FROM p2p_challenges
      WHERE league_id = p_league_id
        AND matchday_id = p_matchday_id
        AND status IN ('pending', 'accepted')
        AND (
          (challenger_id = v_challenger_id AND opponent_id = p_opponent_id)
          OR (challenger_id = p_opponent_id AND opponent_id = v_challenger_id)
        )
    ) THEN
      RAISE EXCEPTION 'DUPLICATE_CHALLENGE';
    END IF;
  ELSE
    -- freeform: no league/matchday, no per-league config -- just circle-scoped
    -- daily limit + a matching question required.
    v_resolution_mode := 'manual';
    p_league_id   := NULL;
    p_matchday_id := NULL;

    IF p_question IS NULL OR char_length(trim(p_question)) = 0 THEN
      RAISE EXCEPTION 'QUESTION_REQUIRED';
    END IF;

    IF char_length(p_question) > 140 THEN
      RAISE EXCEPTION 'QUESTION_TOO_LONG';
    END IF;

    SELECT COUNT(*) INTO v_today_count
    FROM p2p_challenges
    WHERE challenger_id = v_challenger_id
      AND circle_id     = p_circle_id
      AND bet_type      = 'freeform'
      AND created_at    > now() - interval '24 hours';

    IF v_today_count >= v_daily_limit THEN
      RAISE EXCEPTION 'DAILY_LIMIT_REACHED (limit=%)', v_daily_limit;
    END IF;

    -- No duplicate pending/accepted identical-question challenge between same pair
    IF EXISTS (
      SELECT 1 FROM p2p_challenges
      WHERE circle_id = p_circle_id
        AND bet_type  = 'freeform'
        AND question  = p_question
        AND status IN ('pending', 'accepted')
        AND (
          (challenger_id = v_challenger_id AND opponent_id = p_opponent_id)
          OR (challenger_id = p_opponent_id AND opponent_id = v_challenger_id)
        )
    ) THEN
      RAISE EXCEPTION 'DUPLICATE_CHALLENGE';
    END IF;
  END IF;

  IF p_stake_coins < v_min_stake THEN
    RAISE EXCEPTION 'STAKE_TOO_LOW (min=%)', v_min_stake;
  END IF;

  IF p_stake_coins > v_max_stake THEN
    RAISE EXCEPTION 'STAKE_TOO_HIGH (max=%)', v_max_stake;
  END IF;

  -- Deduct challenger stake to escrow
  PERFORM debit_coins_to_escrow(
    v_challenger_id,
    p_stake_coins,
    NULL,
    jsonb_build_object('reason', 'challenge_stake', 'bet_type', p_bet_type, 'matchday_id', p_matchday_id)
  );

  INSERT INTO p2p_challenges (
    circle_id, league_id, challenger_id, opponent_id, matchday_id,
    bet_type, resolution_mode, stake_coins, message, question, status
  ) VALUES (
    p_circle_id, p_league_id, v_challenger_id, p_opponent_id, p_matchday_id,
    p_bet_type, v_resolution_mode, p_stake_coins, p_message, p_question, 'pending'
  )
  RETURNING id INTO v_challenge_id;

  -- Back-fill challenge_id on the stake transaction
  UPDATE coin_transactions
  SET challenge_id = v_challenge_id
  WHERE user_id    = v_challenger_id
    AND type       = 'stake'
    AND challenge_id IS NULL
    AND created_at > now() - interval '5 seconds';

  PERFORM post_bet_activity_message(
    p_circle_id, v_challenger_id,
    '⚔ New challenge: ' || COALESCE(p_question, 'GW ' || p_matchday_id) || ' · ' || p_stake_coins || ' coins',
    jsonb_build_object('ref_kind', 'challenge', 'ref_id', v_challenge_id, 'event', 'created', 'question', COALESCE(p_question, 'GW ' || p_matchday_id), 'stake_coins', p_stake_coins)
  );

  RETURN jsonb_build_object('challenge_id', v_challenge_id);
END;
$function$;

CREATE OR REPLACE FUNCTION claim_p2p_challenge(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_ch      p2p_challenges;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  SELECT * INTO v_ch FROM p2p_challenges WHERE id = p_challenge_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHALLENGE_NOT_FOUND'; END IF;
  IF v_ch.opponent_id IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_CLAIMED'; END IF;
  IF v_ch.status <> 'pending' THEN RAISE EXCEPTION 'CHALLENGE_NOT_PENDING'; END IF;
  IF v_ch.expires_at < now() THEN RAISE EXCEPTION 'CHALLENGE_EXPIRED'; END IF;
  IF v_ch.bet_type = 'gw_total' AND p2p_round_started(v_ch.league_id, v_ch.matchday_id) THEN RAISE EXCEPTION 'ROUND_STARTED'; END IF;
  IF v_ch.challenger_id = v_user_id THEN RAISE EXCEPTION 'CANNOT_CLAIM_OWN_CHALLENGE'; END IF;

  IF NOT is_circle_member(v_ch.circle_id) THEN
    RAISE EXCEPTION 'NOT_CIRCLE_MEMBER';
  END IF;

  IF v_ch.bet_type = 'gw_total' AND NOT EXISTS (
    SELECT 1 FROM league_members
    WHERE league_id = v_ch.league_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'NOT_LEAGUE_MEMBER';
  END IF;

  UPDATE p2p_challenges
  SET opponent_id = v_user_id, updated_at = now()
  WHERE id = p_challenge_id;

  RETURN jsonb_build_object('status', 'claimed');
END;
$function$;

CREATE OR REPLACE FUNCTION accept_p2p_challenge(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id  uuid := auth.uid();
  v_ch       p2p_challenges;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  SELECT * INTO v_ch FROM p2p_challenges WHERE id = p_challenge_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHALLENGE_NOT_FOUND'; END IF;
  IF v_ch.opponent_id <> v_user_id THEN RAISE EXCEPTION 'NOT_OPPONENT'; END IF;
  IF v_ch.status <> 'pending' THEN RAISE EXCEPTION 'CHALLENGE_NOT_PENDING'; END IF;
  IF v_ch.expires_at < now() THEN RAISE EXCEPTION 'CHALLENGE_EXPIRED'; END IF;
  IF v_ch.bet_type = 'gw_total' AND p2p_round_started(v_ch.league_id, v_ch.matchday_id) THEN RAISE EXCEPTION 'ROUND_STARTED'; END IF;

  -- Deduct opponent stake to escrow
  PERFORM debit_coins_to_escrow(
    v_user_id,
    v_ch.stake_coins,
    p_challenge_id,
    jsonb_build_object('reason', 'challenge_stake', 'matchday_id', v_ch.matchday_id)
  );

  UPDATE p2p_challenges
  SET status = 'accepted', updated_at = now()
  WHERE id = p_challenge_id;

  RETURN jsonb_build_object('status', 'accepted');
END;
$function$;

CREATE OR REPLACE FUNCTION expire_stale_challenges()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ch    p2p_challenges;
  v_count int := 0;
BEGIN
  FOR v_ch IN
    SELECT * FROM p2p_challenges
    WHERE status = 'pending'
      AND (expires_at < now() OR (bet_type = 'gw_total' AND p2p_round_started(league_id, matchday_id)))
    FOR UPDATE SKIP LOCKED
  LOOP
    -- Refund challenger stake (release_escrow logs its own 'refund' transaction)
    BEGIN
      PERFORM release_escrow(
        v_ch.challenger_id,
        v_ch.stake_coins,
        v_ch.id,
        jsonb_build_object('reason', 'challenge_expired')
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'expire_stale_challenges: refund failed for challenge %: %', v_ch.id, SQLERRM;
    END;

    UPDATE p2p_challenges
    SET status = 'expired', updated_at = now()
    WHERE id = v_ch.id;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION resolve_p2p_challenge(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ch              p2p_challenges;
  v_challenger_pts  numeric;
  v_opponent_pts    numeric;
  v_winner_id       uuid;
  v_is_tie          boolean := false;
  v_total_pot       int;
  v_prize           int;
  v_loser_id        uuid;
  v_challenger_name text;
  v_opponent_name   text;
  v_loser_escrow    int;
BEGIN
  -- Service role / cron check — authenticated users cannot call this
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'ADMIN_ONLY';
  END IF;

  SELECT * INTO v_ch FROM p2p_challenges WHERE id = p_challenge_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHALLENGE_NOT_FOUND'; END IF;
  IF v_ch.status <> 'accepted' THEN
    RAISE EXCEPTION 'CHALLENGE_NOT_ACCEPTED (status=%)', v_ch.status;
  END IF;

  -- Guard: only resolve when the matchday is settled (gazette activity entry exists for this league+round)
  IF NOT EXISTS (
    SELECT 1 FROM gazette_entries
    WHERE league_id   = v_ch.league_id
      AND entry_type  = 'activity'
      AND full_data->>'matchday_id' = v_ch.matchday_id
  ) THEN
    RAISE EXCEPTION 'MATCHDAY_NOT_SETTLED';
  END IF;

  -- Get pts for both managers (latest squad in this league for each user)
  SELECT fp.total INTO v_challenger_pts
  FROM fantasy_points fp
  JOIN squads s ON s.id = fp.squad_id
  WHERE fp.matchday_id = v_ch.matchday_id
    AND s.league_id    = v_ch.league_id
    AND s.user_id      = v_ch.challenger_id
  ORDER BY s.created_at DESC
  LIMIT 1;

  SELECT fp.total INTO v_opponent_pts
  FROM fantasy_points fp
  JOIN squads s ON s.id = fp.squad_id
  WHERE fp.matchday_id = v_ch.matchday_id
    AND s.league_id    = v_ch.league_id
    AND s.user_id      = v_ch.opponent_id
  ORDER BY s.created_at DESC
  LIMIT 1;

  -- Default missing pts to 0 (no squad / no score yet)
  v_challenger_pts := COALESCE(v_challenger_pts, 0);
  v_opponent_pts   := COALESCE(v_opponent_pts, 0);

  -- Determine outcome
  IF v_challenger_pts > v_opponent_pts THEN
    v_winner_id := v_ch.challenger_id;
    v_loser_id  := v_ch.opponent_id;
  ELSIF v_opponent_pts > v_challenger_pts THEN
    v_winner_id := v_ch.opponent_id;
    v_loser_id  := v_ch.challenger_id;
  ELSE
    v_is_tie := true;
  END IF;

  -- Coin math
  v_total_pot := v_ch.stake_coins * 2;
  v_prize     := v_total_pot;  -- the winner gets both stakes (on a tie each gets their own back)

  IF v_is_tie THEN
    -- Each player's own stake goes back to their own balance — release_escrow()
    -- already logs its own 'refund' transaction, so nothing further to credit.
    PERFORM release_escrow(v_ch.challenger_id, v_ch.stake_coins, p_challenge_id,
      jsonb_build_object('reason', 'challenge_tie'));
    PERFORM release_escrow(v_ch.opponent_id, v_ch.stake_coins, p_challenge_id,
      jsonb_build_object('reason', 'challenge_tie'));
  ELSE
    -- Winner: their own escrowed stake is unlocked back to their balance...
    PERFORM release_escrow(v_winner_id, v_ch.stake_coins, p_challenge_id,
      jsonb_build_object('reason', 'challenge_resolved'));
    -- ...then the loser's stake is credited on top.
    PERFORM credit_coins(v_winner_id, v_prize - v_ch.stake_coins, 'win', p_challenge_id,
      jsonb_build_object(
        'reason',        'challenge_won',
        'stake',         v_ch.stake_coins,
        'prize',         v_prize,
        'opponent_pts',  CASE WHEN v_winner_id = v_ch.challenger_id THEN v_opponent_pts ELSE v_challenger_pts END,
        'winner_pts',    CASE WHEN v_winner_id = v_ch.challenger_id THEN v_challenger_pts ELSE v_opponent_pts END
      ));

    -- Loser: stake is forfeited — decrement escrow directly (never released back
    -- to their balance), then log an audit-only transaction. Not routed through
    -- credit_coins(): it rejects non-positive amounts, and this is not a credit.
    SELECT escrow INTO v_loser_escrow FROM coin_wallets WHERE user_id = v_loser_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'WALLET_NOT_FOUND'; END IF;
    IF v_loser_escrow < v_ch.stake_coins THEN RAISE EXCEPTION 'INSUFFICIENT_ESCROW'; END IF;

    UPDATE coin_wallets
    SET escrow     = escrow - v_ch.stake_coins,
        updated_at = now()
    WHERE user_id = v_loser_id;

    INSERT INTO coin_transactions (user_id, type, amount, challenge_id, meta)
    VALUES (v_loser_id, 'loss', 0, p_challenge_id,
      jsonb_build_object('reason', 'challenge_lost', 'stake_lost', v_ch.stake_coins));
  END IF;

  -- Update challenge row
  UPDATE p2p_challenges SET
    status          = 'resolved',
    winner_id       = v_winner_id,  -- NULL on tie
    challenger_pts  = v_challenger_pts,
    opponent_pts    = v_opponent_pts,
    resolved_at     = now(),
    updated_at      = now()
  WHERE id = p_challenge_id;

  -- Told in the Room of the Clubhouse, not in the news of the league.
  SELECT username INTO v_challenger_name FROM users WHERE id = v_ch.challenger_id;
  SELECT username INTO v_opponent_name   FROM users WHERE id = v_ch.opponent_id;

  PERFORM post_bet_activity_message(
    v_ch.circle_id,
    COALESCE(v_winner_id, v_ch.challenger_id),
    CASE
      WHEN v_is_tie THEN v_challenger_name || ' vs ' || v_opponent_name || ' — draw, coins returned'
      ELSE (CASE WHEN v_winner_id = v_ch.challenger_id THEN v_challenger_name ELSE v_opponent_name END) || ' won ' || v_prize || ' coins'
    END,
    jsonb_build_object('ref_kind', 'challenge', 'ref_id', p_challenge_id, 'event', 'resolved', 'question', COALESCE(v_ch.question, 'GW ' || v_ch.matchday_id), 'stake_coins', v_ch.stake_coins)
  );

  RETURN jsonb_build_object(
    'status',          'resolved',
    'is_tie',          v_is_tie,
    'winner_id',       v_winner_id,
    'challenger_pts',  v_challenger_pts,
    'opponent_pts',    v_opponent_pts,
    'prize',           v_prize
  );
END;
$function$;

CREATE OR REPLACE FUNCTION settle_freeform_challenge(p_challenge_id uuid, p_winner_id uuid, p_reason text, p_actor uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ch           p2p_challenges;
  v_loser_id     uuid;
  v_total_pot    int;
  v_prize        int;
  v_loser_escrow int;
BEGIN
  SELECT * INTO v_ch FROM p2p_challenges WHERE id = p_challenge_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHALLENGE_NOT_FOUND'; END IF;

  IF p_winner_id IS NULL THEN
    PERFORM release_escrow(v_ch.challenger_id, v_ch.stake_coins, p_challenge_id,
      jsonb_build_object('reason', p_reason || '_push'));
    PERFORM release_escrow(v_ch.opponent_id, v_ch.stake_coins, p_challenge_id,
      jsonb_build_object('reason', p_reason || '_push'));
  ELSE
    v_loser_id  := CASE WHEN p_winner_id = v_ch.challenger_id THEN v_ch.opponent_id ELSE v_ch.challenger_id END;
    v_total_pot := v_ch.stake_coins * 2;
    v_prize     := v_total_pot;

    PERFORM release_escrow(p_winner_id, v_ch.stake_coins, p_challenge_id,
      jsonb_build_object('reason', p_reason));
    PERFORM credit_coins(p_winner_id, v_prize - v_ch.stake_coins, 'win', p_challenge_id,
      jsonb_build_object('reason', p_reason || '_win', 'stake', v_ch.stake_coins, 'prize', v_prize));

    SELECT escrow INTO v_loser_escrow FROM coin_wallets WHERE user_id = v_loser_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'WALLET_NOT_FOUND'; END IF;
    IF v_loser_escrow < v_ch.stake_coins THEN RAISE EXCEPTION 'INSUFFICIENT_ESCROW'; END IF;

    UPDATE coin_wallets SET escrow = escrow - v_ch.stake_coins, updated_at = now()
    WHERE user_id = v_loser_id;

    INSERT INTO coin_transactions (user_id, type, amount, challenge_id, meta)
    VALUES (v_loser_id, 'loss', 0, p_challenge_id,
      jsonb_build_object('reason', p_reason || '_loss', 'stake_lost', v_ch.stake_coins));
  END IF;

  UPDATE p2p_challenges
  SET status = 'resolved', winner_id = p_winner_id, resolved_at = now(), updated_at = now()
  WHERE id = p_challenge_id;

  PERFORM post_bet_activity_message(
    v_ch.circle_id, COALESCE(p_actor, v_ch.challenger_id),
    CASE WHEN p_winner_id IS NULL THEN '⚖️ Challenge voided (stakes returned): ' ELSE '✅ Challenge resolved: ' END || v_ch.question,
    jsonb_build_object('ref_kind', 'challenge', 'ref_id', p_challenge_id, 'event', 'resolved', 'question', v_ch.question, 'stake_coins', v_ch.stake_coins)
  );
END;
$function$;
