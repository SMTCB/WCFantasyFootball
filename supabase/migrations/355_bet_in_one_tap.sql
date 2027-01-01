-- A bet in one tap (phase 1, step 2).
--
--   * One sentence makes a bet: for the whole Clubhouse, yes or no, 50 coins, closing after 24 hours.
--     Each of those can be given, and changed until the first friend is in.
--   * An answer is how you join. Nobody puts coins down without one, the maker included.
--   * A bet can be about nothing but being right: 0 coins.
--   * Only Clubhouses in p2p_bet_circles see this in the app. It starts empty, so nothing changes yet.
--
-- The functions the app uses today stay. Four of them learn that a stake can be 0, and that the maker
-- of a bet for a few friends may join it, and the Room no longer says of who passes that they took the bet. Nothing here reads or writes a league.
-- tests/unit/bet-in-one-tap.test.js, leagues-untouched.test.js

-- ── Who has it ────────────────────────────────────────────────────────────────
CREATE TABLE p2p_bet_circles (
  circle_id uuid PRIMARY KEY REFERENCES circles(id) ON DELETE CASCADE,
  since     timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE p2p_bet_circles IS 'The Clubhouses that make bets in one tap. Filled by hand, with the yes of the owner of the app.';
ALTER TABLE p2p_bet_circles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON p2p_bet_circles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON p2p_bet_circles TO authenticated;
CREATE POLICY p2p_bet_circles_select ON p2p_bet_circles FOR SELECT TO authenticated USING (is_circle_member(circle_id));

-- ── 0 coins ───────────────────────────────────────────────────────────────────
-- The same rule as before, and 0 besides.
ALTER TABLE p2p_bets DROP CONSTRAINT p2p_bets_stake_coins_check;
ALTER TABLE p2p_bets ADD CONSTRAINT p2p_bets_stake_coins_check CHECK (stake_coins = 0 OR stake_coins BETWEEN 10 AND 10000);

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

  IF v_bet.target_mode = 'whole_clubhouse' OR v_bet.creator_id = auth.uid() THEN
    IF NOT is_circle_member(v_bet.circle_id) THEN
      RAISE EXCEPTION 'NOT_CIRCLE_MEMBER';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM p2p_bet_targets WHERE bet_id = p_bet_id AND user_id = auth.uid()) THEN
      RAISE EXCEPTION 'NOT_INVITED';
    END IF;
  END IF;

  IF v_bet.stake_coins > 0 THEN
    PERFORM debit_coins_to_escrow(auth.uid(), v_bet.stake_coins, NULL, jsonb_build_object('bet_id', p_bet_id), p_bet_id);
  END IF;

  INSERT INTO p2p_bet_participants (bet_id, user_id, status, stake_coins, joined_at)
  VALUES (p_bet_id, auth.uid(), 'joined', v_bet.stake_coins, now())
  ON CONFLICT (bet_id, user_id) DO UPDATE
    SET status = 'joined', stake_coins = v_bet.stake_coins, joined_at = now();
  UPDATE p2p_bets SET updated_at = now() WHERE id = p_bet_id; -- so that open screens see that somebody joined
END;
$function$;

CREATE OR REPLACE FUNCTION cancel_p2p_bet(p_bet_id uuid)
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
    SELECT user_id, stake_coins FROM p2p_bet_participants WHERE bet_id = p_bet_id AND status = 'joined' AND stake_coins > 0
  LOOP
    PERFORM release_escrow(v_participant.user_id, v_participant.stake_coins, NULL,
      jsonb_build_object('bet_id', p_bet_id, 'reason', 'cancelled'), p_bet_id);
  END LOOP;

  UPDATE p2p_bets SET status = 'cancelled', updated_at = now() WHERE id = p_bet_id;
END;
$function$;

CREATE OR REPLACE FUNCTION _close_p2p_bet(p_bet_id uuid) RETURNS void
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
    IF v_p.stake_coins > 0 THEN
      PERFORM release_escrow(v_p.user_id, v_p.stake_coins, NULL,
        jsonb_build_object('bet_id', p_bet_id, 'reason', CASE WHEN v_in < 2 THEN 'nobody_else' ELSE 'no_answer' END), p_bet_id);
    END IF;
    -- In a bet that goes on they are out; one that ends here keeps its people, as a cancelled bet does.
    IF v_in >= 2 THEN UPDATE p2p_bet_participants SET status = 'declined' WHERE id = v_p.id; END IF;
  END LOOP;

  UPDATE p2p_bets SET status = CASE WHEN v_in < 2 THEN 'cancelled' ELSE 'closed' END, updated_at = now() WHERE id = p_bet_id;
  IF v_in < 2 THEN
    PERFORM post_bet_activity_message(
      v_bet.circle_id, v_bet.creator_id,
      CASE WHEN v_bet.stake_coins > 0 THEN '⚖️ Not enough answers, coins returned: ' ELSE '⚖️ Not enough answers: ' END || v_bet.question,
      jsonb_build_object('ref_kind', 'bet', 'ref_id', p_bet_id, 'event', 'resolved', 'question', v_bet.question, 'stake_coins', v_bet.stake_coins)
    );
  END IF;
END;
$function$;
REVOKE EXECUTE ON FUNCTION _close_p2p_bet(uuid) FROM PUBLIC, anon, authenticated;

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
  IF v_pot = 0 THEN RETURN; END IF; -- just to be right: no coins move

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

-- ── Answering is joining ──────────────────────────────────────────────────────
-- The first answer puts the coins down; a later one only changes the answer.
CREATE FUNCTION answer_p2p_bet(p_bet_id uuid, p_option_id uuid DEFAULT NULL, p_answer_text text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  PERFORM 1 FROM p2p_bets WHERE id = p_bet_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM p2p_bet_participants WHERE bet_id = p_bet_id AND user_id = auth.uid() AND status = 'joined') THEN
    PERFORM join_p2p_bet(p_bet_id);
  END IF;
  PERFORM submit_bet_answer(p_bet_id, p_answer_text, CASE WHEN p_option_id IS NULL THEN NULL ELSE ARRAY[p_option_id] END);
END;
$function$;
REVOKE EXECUTE ON FUNCTION answer_p2p_bet(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION answer_p2p_bet(uuid, uuid, text) TO authenticated;

-- ── Passing is not taking ─────────────────────────────────────────────────────
-- Somebody who passed on a bet was told in the Room, and to its maker, as having taken it.
CREATE OR REPLACE FUNCTION trg_room_bet_taken()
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
  IF NEW.status <> 'joined' THEN RETURN NEW; END IF; -- who passes did not take it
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

-- ── Making and changing ───────────────────────────────────────────────────────
-- What making and changing have in common: the answers to pick from, the people it is for, and my own answer.
CREATE FUNCTION _fill_p2p_bet(p_bet_id uuid, p_options text[], p_target_user_ids uuid[], p_my_answer text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_bet    p2p_bets%ROWTYPE;
  v_option uuid;
BEGIN
  SELECT * INTO v_bet FROM p2p_bets WHERE id = p_bet_id;
  DELETE FROM p2p_bet_options WHERE bet_id = p_bet_id;
  DELETE FROM p2p_bet_targets WHERE bet_id = p_bet_id AND user_id <> ALL (COALESCE(p_target_user_ids, '{}'));
  INSERT INTO p2p_bet_options (bet_id, label, sort_order)
  SELECT p_bet_id, o.label, o.n - 1 FROM unnest(p_options) WITH ORDINALITY AS o(label, n) WHERE v_bet.answer_mode = 'multiple_choice';
  INSERT INTO p2p_bet_targets (bet_id, user_id) -- only who is new to it gets a notice
  SELECT p_bet_id, t FROM unnest(p_target_user_ids) t WHERE NOT EXISTS (SELECT 1 FROM p2p_bet_targets x WHERE x.bet_id = p_bet_id AND x.user_id = t);

  IF p_my_answer IS NULL THEN RETURN; END IF;
  IF v_bet.answer_mode = 'multiple_choice' THEN
    SELECT id INTO v_option FROM p2p_bet_options WHERE bet_id = p_bet_id AND label = trim(p_my_answer);
    IF v_option IS NULL THEN
      RAISE EXCEPTION 'INVALID_OPTION';
    END IF;
  END IF;
  PERFORM answer_p2p_bet(p_bet_id, v_option, CASE WHEN v_option IS NULL THEN trim(p_my_answer) END);
END;
$function$;
REVOKE EXECUTE ON FUNCTION _fill_p2p_bet(uuid, text[], uuid[], text) FROM PUBLIC, anon, authenticated;

-- Refuses what cannot be a bet, and gives back the answers and people as they are kept.
CREATE FUNCTION _check_p2p_bet(
  p_circle_id uuid, p_question text, p_typed boolean, p_stake_coins int, p_ends_at timestamptz,
  INOUT p_options text[], INOUT p_target_user_ids uuid[]
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF NOT is_circle_member(p_circle_id) THEN
    RAISE EXCEPTION 'NOT_CIRCLE_MEMBER';
  END IF;
  IF char_length(trim(coalesce(p_question, ''))) NOT BETWEEN 1 AND 140 THEN
    RAISE EXCEPTION 'INVALID_QUESTION';
  END IF;
  IF p_stake_coins IS NULL OR NOT (p_stake_coins = 0 OR p_stake_coins BETWEEN 10 AND 500) THEN
    RAISE EXCEPTION 'INVALID_STAKE';
  END IF;
  IF p_ends_at <= now() THEN
    RAISE EXCEPTION 'INVALID_TIME_WINDOW';
  END IF;

  IF p_typed THEN
    p_options := NULL;
  ELSE
    SELECT array_agg(trim(o.label) ORDER BY o.n) INTO p_options
    FROM unnest(COALESCE(p_options, ARRAY['Yes', 'No'])) WITH ORDINALITY AS o(label, n);
    IF COALESCE(cardinality(p_options), 0) NOT BETWEEN 2 AND 8
       OR EXISTS (SELECT 1 FROM unnest(p_options) o WHERE o IS NULL OR char_length(o) NOT BETWEEN 1 AND 80)
       OR (SELECT count(DISTINCT lower(o)) FROM unnest(p_options) o) <> cardinality(p_options) THEN
      RAISE EXCEPTION 'INVALID_OPTIONS';
    END IF;
  END IF;

  IF p_target_user_ids IS NOT NULL THEN
    SELECT COALESCE(array_agg(DISTINCT t), '{}') INTO p_target_user_ids FROM unnest(p_target_user_ids) t WHERE t <> auth.uid();
    IF cardinality(p_target_user_ids) NOT BETWEEN 1 AND 50 THEN
      RAISE EXCEPTION 'INVALID_TARGETS';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(p_target_user_ids) t
               WHERE NOT EXISTS (SELECT 1 FROM circle_members m WHERE m.circle_id = p_circle_id AND m.user_id = t)) THEN
      RAISE EXCEPTION 'TARGET_NOT_CIRCLE_MEMBER';
    END IF;
  END IF;
END;
$function$;
REVOKE EXECUTE ON FUNCTION _check_p2p_bet(uuid, text, boolean, int, timestamptz, text[], uuid[]) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION put_p2p_bet(
  p_circle_id uuid, p_question text, p_my_answer text DEFAULT NULL, p_options text[] DEFAULT NULL, p_typed boolean DEFAULT false,
  p_stake_coins int DEFAULT 50, p_target_user_ids uuid[] DEFAULT NULL, p_ends_at timestamptz DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_ends_at timestamptz := COALESCE(p_ends_at, now() + interval '24 hours');
  v_as      record;
  v_bet_id  uuid;
BEGIN
  SELECT * INTO v_as FROM _check_p2p_bet(p_circle_id, p_question, p_typed, p_stake_coins, v_ends_at, p_options, p_target_user_ids);
  IF (SELECT count(*) FROM p2p_bets WHERE creator_id = auth.uid() AND circle_id = p_circle_id AND created_at > now() - interval '24 hours') >= 5 THEN
    RAISE EXCEPTION 'DAILY_BET_LIMIT_EXCEEDED';
  END IF;

  INSERT INTO p2p_bets (circle_id, creator_id, question, answer_mode, allow_multiple_answers, target_mode, stake_coins, ends_at)
  VALUES (p_circle_id, auth.uid(), trim(p_question), CASE WHEN p_typed THEN 'freeform_text' ELSE 'multiple_choice' END, false,
          CASE WHEN p_target_user_ids IS NULL THEN 'whole_clubhouse' ELSE 'selected_users' END, p_stake_coins, v_ends_at)
  RETURNING id INTO v_bet_id;
  PERFORM _fill_p2p_bet(v_bet_id, v_as.p_options, v_as.p_target_user_ids, p_my_answer);
  PERFORM post_bet_activity_message(p_circle_id, auth.uid(), m.content, m.bet_ref) FROM _p2p_bet_message(v_bet_id) m;
  RETURN v_bet_id;
END;
$function$;

-- The line in the Room about a new bet.
CREATE FUNCTION _p2p_bet_message(p_bet_id uuid, OUT content text, OUT bet_ref jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT '🎲 New bet: ' || question || CASE WHEN stake_coins > 0 THEN ' · ' || stake_coins || ' coins' ELSE ' · just to be right' END,
         jsonb_build_object('ref_kind', 'bet', 'ref_id', id, 'event', 'created', 'question', question, 'stake_coins', stake_coins)
  FROM p2p_bets WHERE id = p_bet_id;
$function$;
REVOKE EXECUTE ON FUNCTION _p2p_bet_message(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION put_p2p_bet(uuid, text, text, text[], boolean, int, uuid[], timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION put_p2p_bet(uuid, text, text, text[], boolean, int, uuid[], timestamptz) TO authenticated;

-- Everything about my bet, as long as no friend is in it. Given whole: what is left out goes back to the default.
CREATE FUNCTION change_p2p_bet(
  p_bet_id uuid, p_question text, p_my_answer text DEFAULT NULL, p_options text[] DEFAULT NULL, p_typed boolean DEFAULT false,
  p_stake_coins int DEFAULT 50, p_target_user_ids uuid[] DEFAULT NULL, p_ends_at timestamptz DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_bet p2p_bets%ROWTYPE;
  v_me  p2p_bet_participants%ROWTYPE;
  v_as  record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  SELECT * INTO v_bet FROM p2p_bets WHERE id = p_bet_id FOR UPDATE; -- nobody joins while it changes
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BET_NOT_FOUND';
  END IF;
  IF v_bet.creator_id <> auth.uid() THEN
    RAISE EXCEPTION 'NOT_BET_CREATOR';
  END IF;
  IF v_bet.status <> 'open' OR v_bet.ends_at <= now() THEN
    RAISE EXCEPTION 'BET_NOT_OPEN';
  END IF;
  IF EXISTS (SELECT 1 FROM p2p_bet_participants WHERE bet_id = p_bet_id AND user_id <> auth.uid() AND status = 'joined') THEN
    RAISE EXCEPTION 'SOMEBODY_IS_IN';
  END IF;
  SELECT * INTO v_as FROM _check_p2p_bet(v_bet.circle_id, p_question, p_typed, p_stake_coins, COALESCE(p_ends_at, v_bet.ends_at), p_options, p_target_user_ids);

  -- My own coins: only the difference moves. Without an answer I am not in it.
  SELECT * INTO v_me FROM p2p_bet_participants WHERE bet_id = p_bet_id AND user_id = auth.uid() AND status = 'joined';
  IF FOUND THEN
    IF p_my_answer IS NULL THEN
      IF v_me.stake_coins > 0 THEN
        PERFORM release_escrow(auth.uid(), v_me.stake_coins, NULL, jsonb_build_object('bet_id', p_bet_id, 'reason', 'changed'), p_bet_id);
      END IF;
      DELETE FROM p2p_bet_participants WHERE id = v_me.id;
    ELSE
      IF p_stake_coins > v_me.stake_coins THEN
        PERFORM debit_coins_to_escrow(auth.uid(), p_stake_coins - v_me.stake_coins, NULL, jsonb_build_object('bet_id', p_bet_id), p_bet_id);
      ELSIF p_stake_coins < v_me.stake_coins THEN
        PERFORM release_escrow(auth.uid(), v_me.stake_coins - p_stake_coins, NULL, jsonb_build_object('bet_id', p_bet_id, 'reason', 'changed'), p_bet_id);
      END IF;
      UPDATE p2p_bet_participants SET stake_coins = p_stake_coins, answer_text = NULL WHERE id = v_me.id;
    END IF;
  END IF;
  DELETE FROM p2p_bet_participants WHERE bet_id = p_bet_id AND status = 'declined'; -- it is another bet now: ask again

  UPDATE p2p_bets SET question = trim(p_question), stake_coins = p_stake_coins, ends_at = COALESCE(p_ends_at, ends_at), updated_at = now(),
    answer_mode = CASE WHEN p_typed THEN 'freeform_text' ELSE 'multiple_choice' END,
    target_mode = CASE WHEN p_target_user_ids IS NULL THEN 'whole_clubhouse' ELSE 'selected_users' END
  WHERE id = p_bet_id;
  PERFORM _fill_p2p_bet(p_bet_id, v_as.p_options, v_as.p_target_user_ids, p_my_answer);

  UPDATE clubhouse_messages c SET content = m.content, bet_ref = m.bet_ref
  FROM _p2p_bet_message(p_bet_id) m
  WHERE c.kind = 'bet_activity' AND c.bet_ref->>'ref_id' = p_bet_id::text AND c.bet_ref->>'event' = 'created';
END;
$function$;
REVOKE EXECUTE ON FUNCTION change_p2p_bet(uuid, text, text, text[], boolean, int, uuid[], timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION change_p2p_bet(uuid, text, text, text[], boolean, int, uuid[], timestamptz) TO authenticated;

-- ── Reading ───────────────────────────────────────────────────────────────────
-- As before, with my own answer, whether I was right, and whether I can still change it.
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
      (SELECT COALESCE(pp.answer_text, (SELECT string_agg(o.label, ', ' ORDER BY o.sort_order) FROM p2p_bet_participant_answers a JOIN p2p_bet_options o ON o.id = a.option_id WHERE a.participant_id = pp.id))
       FROM p2p_bet_participants pp WHERE pp.bet_id = bt.id AND pp.user_id = auth.uid() AND pp.status = 'joined') AS my_answer,
      (bt.status = 'resolved' AND EXISTS (SELECT 1 FROM p2p_bet_participants pp WHERE pp.bet_id = bt.id AND pp.user_id = auth.uid() AND pp.status = 'joined' AND pp.is_winner)) AS i_was_right,
      (bt.status = 'open' AND bt.creator_id = auth.uid()
        AND NOT EXISTS (SELECT 1 FROM p2p_bet_participants pp WHERE pp.bet_id = bt.id AND pp.user_id <> auth.uid() AND pp.status = 'joined')) AS can_change,
      -- The result that was given, in words: the right answer, or who was right.
      CASE WHEN bt.declared_at IS NULL THEN NULL
           WHEN bt.answer_mode = 'multiple_choice' THEN (SELECT string_agg(o.label, ', ' ORDER BY o.sort_order) FROM p2p_bet_options o WHERE o.bet_id = bt.id AND o.is_correct)
           ELSE (SELECT string_agg(u.username, ', ' ORDER BY pp.joined_at) FROM p2p_bet_participants pp JOIN users u ON u.id = pp.user_id WHERE pp.bet_id = bt.id AND pp.declared_correct)
      END AS declared,
      (bt.status = 'open' AND (bt.ends_at IS NULL OR bt.ends_at > now())
        AND NOT EXISTS (SELECT 1 FROM p2p_bet_participants pp WHERE pp.bet_id = bt.id AND pp.user_id = auth.uid())
        AND (bt.target_mode = 'whole_clubhouse' OR bt.creator_id = auth.uid()
             OR EXISTS (SELECT 1 FROM p2p_bet_targets t WHERE t.bet_id = bt.id AND t.user_id = auth.uid()))) AS can_take
    FROM p2p_bets bt
    WHERE bt.circle_id = p_circle_id
  ) b;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$function$;

-- The page behind a bet link, for everybody: with the answers to tap, where the Clubhouse has that.
CREATE OR REPLACE FUNCTION get_bet_invite_preview(p_bet_id uuid)
RETURNS json LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT json_build_object(
    'bet_id',       b.id,
    'question',     b.question,
    'stake_coins',  b.stake_coins,
    'ends_at',      b.ends_at,
    'sender',       u.username,
    'clubhouse',    c.name,
    'options',      CASE WHEN EXISTS (SELECT 1 FROM p2p_bet_circles t WHERE t.circle_id = b.circle_id) THEN
                      (SELECT json_agg(json_build_object('id', o.id, 'label', o.label) ORDER BY o.sort_order) FROM p2p_bet_options o WHERE o.bet_id = b.id) END
  )
  FROM p2p_bets b
  JOIN circles c ON c.id = b.circle_id
  LEFT JOIN users u ON u.id = b.creator_id
  WHERE b.id = p_bet_id AND b.status = 'open';
$function$;
