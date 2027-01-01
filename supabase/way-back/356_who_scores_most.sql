-- The way back of 356_who_scores_most.sql: the two functions exactly as they were before it, and the job is paused.
-- First end the bets that are still running, so that everybody has their coins back. The new columns and functions stay:
-- nothing uses them once the app shows the forms of before.

DO $$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN RETURN; END IF;
  PERFORM cron.alter_job(jobid, active := false) FROM cron.job WHERE jobname = 'settle-round-p2p-bets';
END;
$$;

-- Coins back for bets on a round that are still running.
UPDATE p2p_bet_participants pp SET is_winner = false, declared_correct = false
FROM p2p_bets b WHERE b.id = pp.bet_id AND b.matchday_id IS NOT NULL AND b.status IN ('open', 'closed');
SELECT settle_bet_coins(id) FROM p2p_bets WHERE matchday_id IS NOT NULL AND status IN ('open', 'closed');
UPDATE p2p_bets SET status = 'cancelled', updated_at = now() WHERE matchday_id IS NOT NULL AND status IN ('open', 'closed');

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
