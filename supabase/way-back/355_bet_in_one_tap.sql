-- The way back of 355_bet_in_one_tap.sql: the seven functions exactly as they were live before it (read on 2027-01-01).
-- The new functions, the list of Clubhouses and the rule that allows 0 coins stay: nothing uses them any more once the
-- list is empty, and a bet for 0 coins that exists would not fit the old rule. End such bets before going back.

DELETE FROM p2p_bet_circles; -- the app shows the forms of before

CREATE OR REPLACE FUNCTION public._close_p2p_bet(p_bet_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.cancel_p2p_bet(p_bet_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_participant RECORD;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM p2p_bets WHERE id = p_bet_id AND creator_id = auth.uid() AND status = 'open' FOR UPDATE) THEN
    RAISE EXCEPTION 'BET_NOT_FOUND_OR_NOT_OPEN';
  END IF;

  FOR v_participant IN
    SELECT user_id, stake_coins FROM p2p_bet_participants WHERE bet_id = p_bet_id AND status = 'joined'
  LOOP
    PERFORM release_escrow(v_participant.user_id, v_participant.stake_coins, NULL,
      jsonb_build_object('bet_id', p_bet_id, 'reason', 'cancelled'), p_bet_id);
  END LOOP;

  UPDATE p2p_bets SET status = 'cancelled', updated_at = now() WHERE id = p_bet_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_bet_invite_preview(p_bet_id uuid)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT json_build_object(
    'bet_id',       b.id,
    'question',     b.question,
    'stake_coins',  b.stake_coins,
    'ends_at',      b.ends_at,
    'sender',       u.username,
    'clubhouse',    c.name
  )
  FROM p2p_bets b
  JOIN circles c ON c.id = b.circle_id
  LEFT JOIN users u ON u.id = b.creator_id
  WHERE b.id = p_bet_id AND b.status = 'open';
$function$
;

CREATE OR REPLACE FUNCTION public.get_clubhouse_bets(p_circle_id uuid)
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
$function$
;

CREATE OR REPLACE FUNCTION public.join_p2p_bet(p_bet_id uuid)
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
$function$
;

CREATE OR REPLACE FUNCTION public.settle_bet_coins(p_bet_id uuid)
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
$function$
;

CREATE OR REPLACE FUNCTION public.trg_room_bet_taken()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_bet record;
  v_channel uuid;
  v_msg uuid;
BEGIN
  SELECT id, circle_id, creator_id, question, stake_coins INTO v_bet FROM p2p_bets WHERE id = NEW.bet_id;
  IF v_bet.id IS NULL OR v_bet.circle_id IS NULL OR NEW.user_id = v_bet.creator_id THEN RETURN NEW; END IF;

  SELECT id INTO v_channel FROM clubhouse_channels WHERE circle_id = v_bet.circle_id AND is_default = true LIMIT 1;
  IF v_channel IS NULL THEN RETURN NEW; END IF;

  INSERT INTO clubhouse_messages (channel_id, user_id, content, kind, bet_ref)
  VALUES (v_channel, NEW.user_id, 'took the bet: ' || left(v_bet.question, 200), 'bet_activity',
    jsonb_build_object('ref_kind', 'bet', 'ref_id', v_bet.id, 'event', 'taken',
                       'question', v_bet.question, 'stake_coins', v_bet.stake_coins))
  RETURNING id INTO v_msg;

  INSERT INTO clubhouse_notifications (circle_id, user_id, source_type, source_id, type, payload)
  VALUES (v_bet.circle_id, v_bet.creator_id, 'clubhouse', v_bet.circle_id, 'friend_took_bet',
          jsonb_build_object('actor_id', NEW.user_id, 'message_id', v_msg, 'question', v_bet.question));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$function$
;
