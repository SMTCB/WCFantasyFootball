-- Who scores most this round (phase 1, step 3): a bet for everybody that the app settles itself.
--
--   * One tap: everybody plays with the team they have in the league. Your answer is yourself.
--   * It closes when the round starts, and nobody can come in after that.
--   * When the round is settled the highest score gets the pot. Level at the top: they share it.
--   * Nobody gives the result, so nobody can give a wrong one.
--
-- It only reads the leagues: the points of a round, who is in a league, when a round starts and whether it is settled.
-- Only for Clubhouses in p2p_bet_circles. Football first.
-- tests/unit/who-scores-most.test.js, leagues-untouched.test.js

ALTER TABLE p2p_bets
  ADD COLUMN league_id   uuid REFERENCES leagues(id) ON DELETE SET NULL,
  ADD COLUMN matchday_id text;
ALTER TABLE p2p_bet_participants ADD COLUMN points numeric;
COMMENT ON COLUMN p2p_bets.matchday_id IS 'Set = who scores most in this round of league_id. The app settles it.';
COMMENT ON COLUMN p2p_bet_participants.points IS 'What this person scored in the round the bet was about, as it was settled.';
CREATE UNIQUE INDEX p2p_bets_one_per_round ON p2p_bets (circle_id, league_id, matchday_id)
  WHERE matchday_id IS NOT NULL AND status = 'open'; -- a second one: join the first

-- ── What holds, whichever function is used ────────────────────────────────────
CREATE FUNCTION trg_round_p2p_participant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_bet p2p_bets%ROWTYPE;
BEGIN
  SELECT * INTO v_bet FROM p2p_bets WHERE id = NEW.bet_id;
  IF v_bet.matchday_id IS NULL OR NEW.status <> 'joined' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' OR OLD.status <> 'joined' THEN
    IF NOT EXISTS (SELECT 1 FROM league_members WHERE league_id = v_bet.league_id AND user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'NOT_LEAGUE_MEMBER';
    END IF;
    IF p2p_round_started(v_bet.league_id, v_bet.matchday_id) THEN -- also when a match was moved forward
      RAISE EXCEPTION 'ROUND_STARTED';
    END IF;
  END IF;
  SELECT username INTO NEW.answer_text FROM users WHERE id = NEW.user_id; -- who is in, is in for themselves
  NEW.answer_text := COALESCE(NEW.answer_text, '?');
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION trg_round_p2p_participant() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER round_p2p_participant BEFORE INSERT OR UPDATE OF status, answer_text ON p2p_bet_participants
  FOR EACH ROW EXECUTE FUNCTION trg_round_p2p_participant();

CREATE FUNCTION trg_round_p2p_bet() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF; -- the app itself
  IF (NEW.matchday_id, NEW.question, NEW.answer_mode, NEW.stake_coins, NEW.ends_at) IS DISTINCT FROM (OLD.matchday_id, OLD.question, OLD.answer_mode, OLD.stake_coins, OLD.ends_at)
     OR NEW.declared_by IS NOT NULL OR NEW.status = 'disputed' OR (NEW.status = 'closed' AND OLD.status = 'open' AND OLD.ends_at > now()) THEN
    RAISE EXCEPTION 'SETTLED_BY_THE_APP';
  END IF;
  IF NEW.status = 'cancelled' AND OLD.status = 'open' AND (OLD.ends_at <= now() OR p2p_round_started(OLD.league_id, OLD.matchday_id)) THEN
    RAISE EXCEPTION 'ROUND_STARTED'; -- not even before the job has closed it
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION trg_round_p2p_bet() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER round_p2p_bet BEFORE UPDATE ON p2p_bets
  FOR EACH ROW WHEN (OLD.matchday_id IS NOT NULL) EXECUTE FUNCTION trg_round_p2p_bet();

-- ── Making one ────────────────────────────────────────────────────────────────
-- The rounds I can make one about: the next of each of my leagues in this Clubhouse, and the one that is there already.
CREATE FUNCTION get_p2p_rounds(p_circle_id uuid)
RETURNS TABLE (league_id uuid, league_name text, matchday_id text, closes_at timestamptz, bet_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT l.id, l.name, r.matchday_id, r.closes_at,
         (SELECT b.id FROM p2p_bets b WHERE b.circle_id = p_circle_id AND b.league_id = l.id AND b.matchday_id = r.matchday_id AND b.status = 'open')
  FROM leagues l
  JOIN league_members m ON m.league_id = l.id AND m.user_id = auth.uid()
  LEFT JOIN p2p_config c ON c.league_id = l.id
  CROSS JOIN LATERAL (
    SELECT d.matchday_id, LEAST(d.deadline_at, (SELECT min(f.kickoff_at) FROM fixtures f WHERE f.tournament_id = l.tournament_id AND f.matchday_id = d.matchday_id)) AS closes_at
    FROM matchday_deadlines d
    WHERE d.tournament_id = l.tournament_id AND d.deadline_at > now()
    ORDER BY d.deadline_at LIMIT 1
  ) r
  WHERE l.circle_id = p_circle_id AND NOT COALESCE(l.archived, false) AND COALESCE(c.challenges_enabled, true)
    AND r.closes_at > now() AND is_circle_member(p_circle_id)
    AND EXISTS (SELECT 1 FROM p2p_bet_circles t WHERE t.circle_id = p_circle_id)
  ORDER BY r.closes_at, l.name;
$function$;
REVOKE EXECUTE ON FUNCTION get_p2p_rounds(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_p2p_rounds(uuid) TO authenticated;

-- Who makes it is in it.
CREATE FUNCTION put_round_p2p_bet(p_circle_id uuid, p_league_id uuid, p_stake_coins int DEFAULT 50) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_round  record;
  v_cfg    p2p_config%ROWTYPE;
  v_bet_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  SELECT * INTO v_round FROM get_p2p_rounds(p_circle_id) r WHERE r.league_id = p_league_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_ROUND_TO_BET_ON';
  END IF;
  PERFORM _check_p2p_bet(p_circle_id, 'round', true, p_stake_coins, v_round.closes_at, NULL, NULL);
  SELECT * INTO v_cfg FROM p2p_config WHERE league_id = p_league_id; -- the limits the league admin set
  IF FOUND AND p_stake_coins > 0 AND p_stake_coins NOT BETWEEN v_cfg.min_stake AND v_cfg.max_stake THEN
    RAISE EXCEPTION 'STAKE_OUTSIDE_LEAGUE_LIMITS';
  END IF;
  IF (SELECT count(*) FROM p2p_bets WHERE creator_id = auth.uid() AND circle_id = p_circle_id AND created_at > now() - interval '24 hours') >= 5 THEN
    RAISE EXCEPTION 'DAILY_BET_LIMIT_EXCEEDED';
  END IF;

  BEGIN
    INSERT INTO p2p_bets (circle_id, creator_id, question, answer_mode, allow_multiple_answers, target_mode, stake_coins, ends_at, league_id, matchday_id)
    VALUES (p_circle_id, auth.uid(), 'Who scores most in GW' || regexp_replace(v_round.matchday_id, '^.*-r', '') || '? ' || left(v_round.league_name, 100),
            'freeform_text', false, 'whole_clubhouse', p_stake_coins, v_round.closes_at, p_league_id, v_round.matchday_id)
    RETURNING id INTO v_bet_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'ROUND_BET_EXISTS';
  END;
  PERFORM join_p2p_bet(v_bet_id);
  PERFORM post_bet_activity_message(p_circle_id, auth.uid(), m.content, m.bet_ref) FROM _p2p_bet_message(v_bet_id) m;
  RETURN v_bet_id;
END;
$function$;
REVOKE EXECUTE ON FUNCTION put_round_p2p_bet(uuid, uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION put_round_p2p_bet(uuid, uuid, int) TO authenticated;

-- ── Settling ──────────────────────────────────────────────────────────────────
-- One bet, if its round is settled. The same points and the same sign as the duels on a round use.
CREATE FUNCTION _settle_round_p2p_bet(p_bet_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_bet     p2p_bets%ROWTYPE;
  v_settled boolean;
  v_top     numeric;
  v_names   text;
  v_first   uuid;
BEGIN
  SELECT * INTO v_bet FROM p2p_bets WHERE id = p_bet_id AND matchday_id IS NOT NULL AND status = 'closed' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  v_settled := EXISTS (SELECT 1 FROM gazette_entries WHERE league_id = v_bet.league_id AND entry_type = 'activity' AND full_data->>'matchday_id' = v_bet.matchday_id);
  IF v_settled THEN
    UPDATE p2p_bet_participants pp SET points = COALESCE((
      SELECT sum(fp.total) FROM fantasy_points fp JOIN squads s ON s.id = fp.squad_id
      WHERE s.league_id = v_bet.league_id AND fp.matchday_id = v_bet.matchday_id AND s.user_id = pp.user_id), 0)
    WHERE pp.bet_id = p_bet_id AND pp.status = 'joined';
    SELECT max(points) INTO v_top FROM p2p_bet_participants WHERE bet_id = p_bet_id AND status = 'joined';
  ELSIF v_bet.league_id IS NOT NULL AND v_bet.ends_at > now() - interval '14 days' THEN
    RETURN; -- wait for the round
  END IF;

  -- The league is gone, or the round never ended: nobody wins, so everybody gets their coins back.
  UPDATE p2p_bet_participants SET is_winner = (v_settled AND points = v_top), declared_correct = (v_settled AND points = v_top)
  WHERE bet_id = p_bet_id AND status = 'joined';
  PERFORM settle_bet_coins(p_bet_id);
  UPDATE p2p_bets SET status = 'resolved', declared_at = CASE WHEN v_settled THEN now() END, resolved_at = now(), updated_at = now() WHERE id = p_bet_id;

  SELECT string_agg(COALESCE(u.username, '?'), ' and ' ORDER BY pp.joined_at), (array_agg(pp.user_id ORDER BY pp.joined_at))[1] INTO v_names, v_first
  FROM p2p_bet_participants pp LEFT JOIN users u ON u.id = pp.user_id WHERE pp.bet_id = p_bet_id AND pp.status = 'joined' AND pp.is_winner;
  PERFORM post_bet_activity_message(v_bet.circle_id, COALESCE(v_first, v_bet.creator_id),
    CASE WHEN v_settled THEN '🏆 ' || v_names || ' scored most with ' || trim_scale(v_top) || ' points: ' || v_bet.question
         ELSE '⚖️ The round did not end' || CASE WHEN v_bet.stake_coins > 0 THEN ', coins returned: ' ELSE ': ' END || v_bet.question END,
    jsonb_build_object('ref_kind', 'bet', 'ref_id', p_bet_id, 'event', 'resolved', 'question', v_bet.question, 'stake_coins', v_bet.stake_coins));
END;
$function$;
REVOKE EXECUTE ON FUNCTION _settle_round_p2p_bet(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION settle_round_p2p_bets() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'ADMIN_ONLY';
  END IF;
  FOR v_id IN SELECT id FROM p2p_bets WHERE matchday_id IS NOT NULL AND (status = 'closed' OR (status = 'open' AND (ends_at <= now() OR p2p_round_started(league_id, matchday_id)))) ORDER BY created_at LOOP
    BEGIN
      PERFORM _close_p2p_bet(v_id); -- does nothing when it is closed
      PERFORM _settle_round_p2p_bet(v_id);
    EXCEPTION WHEN OTHERS THEN -- one that fails must not hold up the others
      RAISE WARNING 'settle_round_p2p_bets: failed for bet %: %', v_id, SQLERRM;
    END;
  END LOOP;
END;
$function$;
REVOKE EXECUTE ON FUNCTION settle_round_p2p_bets() FROM PUBLIC, anon, authenticated;

-- The job for bets people settle leaves these alone: nobody is asked for a result, and a late round is no reason to end one.
CREATE OR REPLACE FUNCTION public.finalize_declared_bets()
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
    WHERE status = 'closed' AND matchday_id IS NULL AND declared_at IS NULL AND updated_at <= now() - interval '7 days'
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
  WHERE b.status = 'closed' AND b.matchday_id IS NULL AND b.declared_at IS NULL AND b.updated_at <= now() - interval '3 days'
    AND NOT EXISTS (SELECT 1 FROM clubhouse_notifications n
                    WHERE n.source_id = b.id AND n.type = 'result_needed');
END;
$function$;

-- ── Reading ───────────────────────────────────────────────────────────────────
-- As before, with who is in it and their points. Only who plays in the league can take it.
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
      -- Who scores most: who is in it, and what they scored once it is settled.
      CASE WHEN bt.matchday_id IS NOT NULL THEN
        (SELECT jsonb_agg(jsonb_build_object('user_id', pp.user_id, 'username', u.username, 'points', pp.points) ORDER BY pp.points DESC NULLS LAST, pp.joined_at)
         FROM p2p_bet_participants pp LEFT JOIN users u ON u.id = pp.user_id WHERE pp.bet_id = bt.id AND pp.status = 'joined') END AS people,
      (bt.status = 'open' AND (bt.ends_at IS NULL OR bt.ends_at > now())
        AND NOT EXISTS (SELECT 1 FROM p2p_bet_participants pp WHERE pp.bet_id = bt.id AND pp.user_id = auth.uid())
        AND (bt.target_mode = 'whole_clubhouse' OR bt.creator_id = auth.uid()
             OR EXISTS (SELECT 1 FROM p2p_bet_targets t WHERE t.bet_id = bt.id AND t.user_id = auth.uid()))
        AND (bt.matchday_id IS NULL OR is_league_member(bt.league_id))) AS can_take
    FROM p2p_bets bt
    WHERE bt.circle_id = p_circle_id
  ) b;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$function$;

DO $$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN RETURN; END IF; -- a test database has no timed jobs
  PERFORM cron.schedule('settle-round-p2p-bets', '*/5 * * * *', 'SELECT settle_round_p2p_bets();');
END;
$$;
