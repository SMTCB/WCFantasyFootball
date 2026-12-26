-- A bet offered to chosen people now shows in their bell. Until now only the Room mentioned it.
-- A bet open to the whole Clubhouse gives no notice: the Room message is enough for that.

CREATE OR REPLACE FUNCTION public.trg_notice_bet_offered() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
    AS $$
BEGIN
  INSERT INTO clubhouse_notifications (circle_id, user_id, source_type, source_id, type, payload)
  SELECT b.circle_id, NEW.user_id, 'p2p_bet', b.id, 'bet_offered',
         jsonb_build_object('bet_id', b.id, 'actor_id', b.creator_id, 'question', b.question, 'stake_coins', b.stake_coins)
  FROM p2p_bets b
  WHERE b.id = NEW.bet_id AND b.creator_id <> NEW.user_id;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW; -- a missing notice must not stop the bet
END;
$$;
REVOKE ALL ON FUNCTION public.trg_notice_bet_offered() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notice_bet_offered ON public.p2p_bet_targets;
CREATE TRIGGER trg_notice_bet_offered AFTER INSERT ON public.p2p_bet_targets
  FOR EACH ROW EXECUTE FUNCTION public.trg_notice_bet_offered();

-- can_take: this bet is waiting for my answer. Not when it was offered to others, when I passed or when
-- its time is over: the app asked people to "take or pass" on those as well.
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
