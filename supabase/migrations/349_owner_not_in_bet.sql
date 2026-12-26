-- 349: nobody decides about their own coins (owner's decision, 2026-12-26).
-- A Clubhouse owner who takes part in a disputed bet can no longer settle it, in duels and in group bets,
-- and is no longer told "you decide". If nobody else can decide, everybody gets their coins back after
-- 7 days (auto_void_stale_disputes and auto_void_stale_bet_disputes, unchanged).
-- Same names and arguments as before, so rights stay as they are.

CREATE OR REPLACE FUNCTION public.arbitrate_bet_outcome(p_bet_id uuid, p_winning_option_ids uuid[] DEFAULT NULL::uuid[], p_winning_user_ids uuid[] DEFAULT NULL::uuid[])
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
  IF v_bet.status <> 'disputed' THEN
    RAISE EXCEPTION 'BET_NOT_DISPUTED';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM circle_members WHERE circle_id = v_bet.circle_id AND user_id = auth.uid() AND role = 'owner'
  ) THEN
    RAISE EXCEPTION 'NOT_CIRCLE_OWNER';
  END IF;
  IF EXISTS (SELECT 1 FROM p2p_bet_participants WHERE bet_id = p_bet_id AND user_id = auth.uid() AND status = 'joined') THEN
    RAISE EXCEPTION 'OWNER_IN_BET';
  END IF;

  UPDATE p2p_bet_participants SET declared_correct = false, is_winner = false WHERE bet_id = p_bet_id;
  UPDATE p2p_bet_options SET is_correct = false WHERE bet_id = p_bet_id;

  IF v_bet.answer_mode = 'multiple_choice' THEN
    IF p_winning_option_ids IS NOT NULL AND array_length(p_winning_option_ids, 1) > 0 THEN
      IF (SELECT COUNT(*) FROM p2p_bet_options WHERE bet_id = p_bet_id AND id = ANY(p_winning_option_ids))
         <> array_length(p_winning_option_ids, 1) THEN
        RAISE EXCEPTION 'INVALID_OPTION';
      END IF;
      UPDATE p2p_bet_options SET is_correct = true WHERE bet_id = p_bet_id AND id = ANY(p_winning_option_ids);
      UPDATE p2p_bet_participants pp SET is_winner = true
      WHERE pp.bet_id = p_bet_id AND pp.status = 'joined' AND EXISTS (
        SELECT 1 FROM p2p_bet_participant_answers pa
        WHERE pa.participant_id = pp.id AND pa.option_id = ANY(p_winning_option_ids)
      );
    END IF;
  ELSE
    IF p_winning_user_ids IS NOT NULL AND array_length(p_winning_user_ids, 1) > 0 THEN
      UPDATE p2p_bet_participants SET is_winner = true
      WHERE bet_id = p_bet_id AND status = 'joined' AND user_id = ANY(p_winning_user_ids);
    END IF;
  END IF;

  PERFORM settle_bet_coins(p_bet_id);

  UPDATE p2p_bets SET status = 'resolved', resolved_at = now(), updated_at = now() WHERE id = p_bet_id;

  PERFORM post_bet_activity_message(
    v_bet.circle_id, auth.uid(),
    '✅ Bet resolved: ' || v_bet.question,
    jsonb_build_object('ref_kind', 'bet', 'ref_id', p_bet_id, 'event', 'resolved', 'question', v_bet.question, 'stake_coins', v_bet.stake_coins)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.arbitrate_freeform_result(p_challenge_id uuid, p_winner_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ch  p2p_challenges;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  SELECT * INTO v_ch FROM p2p_challenges WHERE id = p_challenge_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHALLENGE_NOT_FOUND'; END IF;
  IF v_ch.bet_type <> 'freeform' THEN RAISE EXCEPTION 'NOT_FREEFORM'; END IF;
  IF v_ch.status <> 'disputed' THEN RAISE EXCEPTION 'INVALID_STATUS (status=%)', v_ch.status; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM circle_members
    WHERE circle_id = v_ch.circle_id AND user_id = v_uid AND role = 'owner'
  ) THEN
    RAISE EXCEPTION 'NOT_CIRCLE_OWNER';
  END IF;
  IF v_uid IN (v_ch.challenger_id, v_ch.opponent_id) THEN RAISE EXCEPTION 'OWNER_IN_BET'; END IF;
  IF p_winner_id IS NOT NULL AND p_winner_id NOT IN (v_ch.challenger_id, v_ch.opponent_id) THEN
    RAISE EXCEPTION 'INVALID_WINNER';
  END IF;

  PERFORM settle_freeform_challenge(p_challenge_id, p_winner_id,
    CASE WHEN p_winner_id IS NULL THEN 'freeform_voided' ELSE 'freeform_arbitrated' END, v_uid);
  RETURN jsonb_build_object('status', 'resolved', 'winner_id', p_winner_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.dispute_bet_outcome(p_bet_id uuid)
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
  IF v_bet.status <> 'closed' OR v_bet.declared_at IS NULL THEN
    RAISE EXCEPTION 'BET_NOT_DECLARED';
  END IF;
  IF v_bet.objection_deadline IS NOT NULL AND v_bet.objection_deadline <= now() THEN
    RAISE EXCEPTION 'OBJECTION_WINDOW_CLOSED';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM p2p_bet_participants WHERE bet_id = p_bet_id AND user_id = auth.uid() AND status = 'joined') THEN
    RAISE EXCEPTION 'NOT_A_PARTICIPANT';
  END IF;

  UPDATE p2p_bets
  SET status = 'disputed', dispute_deadline = now() + interval '7 days', updated_at = now()
  WHERE id = p_bet_id;

  INSERT INTO clubhouse_notifications (circle_id, user_id, source_type, source_id, type, payload)
  SELECT v_bet.circle_id, cm.user_id, 'p2p_bet', p_bet_id, 'dispute',
         jsonb_build_object('bet_id', p_bet_id, 'question', v_bet.question)
  FROM circle_members cm
  WHERE cm.circle_id = v_bet.circle_id AND cm.role = 'owner'
    AND NOT EXISTS (SELECT 1 FROM p2p_bet_participants p WHERE p.bet_id = p_bet_id AND p.user_id = cm.user_id AND p.status = 'joined');
END;
$function$;

CREATE OR REPLACE FUNCTION public.dispute_freeform_result(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ch  p2p_challenges;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  SELECT * INTO v_ch FROM p2p_challenges WHERE id = p_challenge_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHALLENGE_NOT_FOUND'; END IF;
  IF v_ch.bet_type <> 'freeform' THEN RAISE EXCEPTION 'NOT_FREEFORM'; END IF;
  IF v_ch.status <> 'accepted' THEN RAISE EXCEPTION 'INVALID_STATUS (status=%)', v_ch.status; END IF;
  IF v_ch.proposed_by IS NULL THEN RAISE EXCEPTION 'NO_PROPOSAL'; END IF;
  IF v_uid = v_ch.proposed_by THEN RAISE EXCEPTION 'CANNOT_DISPUTE_OWN_PROPOSAL'; END IF;
  IF v_uid NOT IN (v_ch.challenger_id, v_ch.opponent_id) THEN
    RAISE EXCEPTION 'NOT_PARTICIPANT';
  END IF;
  IF v_ch.dispute_deadline IS NOT NULL AND v_ch.dispute_deadline <= now() THEN
    RAISE EXCEPTION 'OBJECTION_WINDOW_CLOSED';
  END IF;

  UPDATE p2p_challenges
  SET status = 'disputed', dispute_deadline = now() + interval '7 days', updated_at = now()
  WHERE id = p_challenge_id;

  INSERT INTO clubhouse_notifications (circle_id, user_id, source_type, source_id, type, payload)
  SELECT v_ch.circle_id, cm.user_id, 'p2p_challenge', p_challenge_id, 'arbitration_needed',
         jsonb_build_object('question', v_ch.question, 'stake_coins', v_ch.stake_coins)
  FROM circle_members cm
  WHERE cm.circle_id = v_ch.circle_id AND cm.role = 'owner'
    AND cm.user_id NOT IN (v_ch.challenger_id, v_ch.opponent_id);

  RETURN jsonb_build_object('ok', true);
END;
$function$;
