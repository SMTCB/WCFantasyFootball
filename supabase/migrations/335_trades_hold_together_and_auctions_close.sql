-- Trades that hold together, and auctions that close.
--   A traded player's place on the pitch and the armband go to the player who comes for him: the
--   line-up used to drop to ten, and the captain could be someone who had left.
--   Nobody can be offered a player they already have (the team then had him twice).
--   Points that are part of a deal are counted whenever the total is worked out: the next score
--   update used to undo them.
--   The job that closes auctions is switched on. It was off, so auctions stayed open after their time.

CREATE OR REPLACE FUNCTION public.submit_trade_proposal(p_league_id uuid, p_proposer_squad_id uuid, p_target_squad_id uuid, p_proposer_player_id text, p_target_player_id text, p_cash_sweetener numeric DEFAULT 0, p_points_sweetener integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_proposer_user_id  UUID;
  v_proposer_players  TEXT[];
  v_target_players    TEXT[];
  v_proposer_budget   NUMERIC;
  v_proposer_points   NUMERIC;
  v_new_proposal_id   UUID;
  v_proposer_position TEXT;
  v_target_position   TEXT;
BEGIN
  SELECT user_id, players, budget_remaining
    INTO v_proposer_user_id, v_proposer_players, v_proposer_budget
    FROM squads WHERE id = p_proposer_squad_id AND league_id = p_league_id;

  IF v_proposer_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SQUAD_NOT_FOUND');
  END IF;

  IF v_proposer_user_id <> auth.uid() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_YOUR_SQUAD');
  END IF;

  SELECT players INTO v_target_players
    FROM squads WHERE id = p_target_squad_id AND league_id = p_league_id;

  IF v_target_players IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TARGET_SQUAD_NOT_FOUND');
  END IF;

  IF NOT (p_proposer_player_id = ANY(v_proposer_players)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PROPOSER_PLAYER_NOT_IN_SQUAD');
  END IF;

  IF NOT (p_target_player_id = ANY(v_target_players)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TARGET_PLAYER_NOT_IN_SQUAD');
  END IF;

  SELECT position INTO v_proposer_position FROM players WHERE id = p_proposer_player_id;
  SELECT position INTO v_target_position   FROM players WHERE id = p_target_player_id;
  IF v_proposer_position IS DISTINCT FROM v_target_position THEN
    RETURN jsonb_build_object('ok', false, 'error', 'POSITION_MISMATCH');
  END IF;

  IF p_target_player_id = ANY(v_proposer_players) OR p_proposer_player_id = ANY(v_target_players) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_IN_SQUAD');
  END IF;

  IF p_cash_sweetener < 0 OR p_points_sweetener < 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_SWEETENER');
  END IF;

  IF p_cash_sweetener > 0 AND v_proposer_budget < p_cash_sweetener THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INSUFFICIENT_BUDGET');
  END IF;

  IF p_points_sweetener > 0 THEN
    SELECT total_points INTO v_proposer_points
      FROM league_members WHERE league_id = p_league_id AND user_id = auth.uid();
    IF v_proposer_points < p_points_sweetener THEN
      RETURN jsonb_build_object('ok', false, 'error', 'INSUFFICIENT_POINTS');
    END IF;
  END IF;

  INSERT INTO trade_proposals (
    league_id, proposer_squad_id, target_squad_id,
    proposer_player_id, target_player_id,
    cash_sweetener, points_sweetener
  ) VALUES (
    p_league_id, p_proposer_squad_id, p_target_squad_id,
    p_proposer_player_id, p_target_player_id,
    p_cash_sweetener, p_points_sweetener
  ) RETURNING id INTO v_new_proposal_id;

  INSERT INTO league_notifications (
    league_id, user_id, notification_type,
    triggered_by_user_id, title, description,
    related_entity_id, related_entity_type
  )
  SELECT
    p_league_id, s.user_id, 'trade_proposal', auth.uid(),
    'New Trade Offer',
    (SELECT name FROM players WHERE id = p_proposer_player_id)
      || ' for '
      || (SELECT name FROM players WHERE id = p_target_player_id),
    v_new_proposal_id, 'trade_proposal'
  FROM squads s WHERE s.id = p_target_squad_id;

  PERFORM _log_squad_event('trade_propose', p_league_id, auth.uid(), p_proposer_squad_id, NULL,
    p_target_player_id, p_proposer_player_id,
    jsonb_build_object('proposal_id', v_new_proposal_id,
                       'cash_sweetener', p_cash_sweetener,
                       'points_sweetener', p_points_sweetener));

  RETURN jsonb_build_object('ok', true);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.accept_trade_proposal(p_proposal_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_proposal          trade_proposals%ROWTYPE;
  v_target_user_id    UUID;
  v_proposer_user_id  UUID;
  v_proposer_budget   NUMERIC;
  v_target_budget     NUMERIC;
  v_prop_players      TEXT[];
  v_tgt_players       TEXT[];
  v_prop_player_name  TEXT;
  v_tgt_player_name   TEXT;
  v_proposer_username TEXT;
  v_target_username   TEXT;
  v_proposer_position TEXT;
  v_target_position   TEXT;
  v_window_status     JSON;
BEGIN
  SELECT * INTO v_proposal FROM trade_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF v_proposal.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PROPOSAL_NOT_FOUND');
  END IF;
  IF v_proposal.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PROPOSAL_NOT_PENDING');
  END IF;
  IF v_proposal.expires_at < NOW() THEN
    UPDATE trade_proposals SET status = 'expired', resolved_at = NOW() WHERE id = p_proposal_id;
    RETURN jsonb_build_object('ok', false, 'error', 'PROPOSAL_EXPIRED');
  END IF;

  SELECT user_id INTO v_target_user_id   FROM squads WHERE id = v_proposal.target_squad_id;
  SELECT user_id INTO v_proposer_user_id FROM squads WHERE id = v_proposal.proposer_squad_id;

  IF v_target_user_id <> auth.uid() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_TARGET_SQUAD_OWNER');
  END IF;

  SELECT get_transfer_window_status(v_proposal.league_id) INTO v_window_status;
  IF (v_window_status->>'window_type') = 'wishlist_running' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'DRAFT_RUNNING');
  END IF;
  IF (v_window_status->>'status') <> 'open' AND (v_window_status->>'window_type') IS DISTINCT FROM 'wishlist' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'WINDOW_CLOSED');
  END IF;

  IF v_proposal.proposer_squad_id < v_proposal.target_squad_id THEN
    SELECT players, budget_remaining INTO v_prop_players, v_proposer_budget FROM squads WHERE id = v_proposal.proposer_squad_id FOR UPDATE;
    SELECT players, budget_remaining INTO v_tgt_players,  v_target_budget   FROM squads WHERE id = v_proposal.target_squad_id   FOR UPDATE;
  ELSE
    SELECT players, budget_remaining INTO v_tgt_players,  v_target_budget   FROM squads WHERE id = v_proposal.target_squad_id   FOR UPDATE;
    SELECT players, budget_remaining INTO v_prop_players, v_proposer_budget FROM squads WHERE id = v_proposal.proposer_squad_id FOR UPDATE;
  END IF;

  IF NOT (v_proposal.proposer_player_id = ANY(v_prop_players)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PROPOSER_PLAYER_NO_LONGER_IN_SQUAD');
  END IF;
  IF NOT (v_proposal.target_player_id = ANY(v_tgt_players)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TARGET_PLAYER_NO_LONGER_IN_SQUAD');
  END IF;

  IF v_proposal.target_player_id = ANY(v_prop_players) OR v_proposal.proposer_player_id = ANY(v_tgt_players) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_IN_SQUAD');
  END IF;

  SELECT position INTO v_proposer_position FROM players WHERE id = v_proposal.proposer_player_id;
  SELECT position INTO v_target_position   FROM players WHERE id = v_proposal.target_player_id;
  IF v_proposer_position IS DISTINCT FROM v_target_position THEN
    RETURN jsonb_build_object('ok', false, 'error', 'POSITION_MISMATCH');
  END IF;

  IF v_proposal.cash_sweetener > 0 AND v_proposer_budget < v_proposal.cash_sweetener THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PROPOSER_INSUFFICIENT_BUDGET');
  END IF;

  UPDATE squads
    SET players          = array_replace(players, v_proposal.proposer_player_id, v_proposal.target_player_id),
        starting_xi      = array_replace(starting_xi, v_proposal.proposer_player_id, v_proposal.target_player_id),
        captain_id       = CASE WHEN captain_id = v_proposal.proposer_player_id THEN v_proposal.target_player_id ELSE captain_id END,
        budget_remaining = budget_remaining - v_proposal.cash_sweetener
    WHERE id = v_proposal.proposer_squad_id;

  UPDATE squads
    SET players          = array_replace(players, v_proposal.target_player_id, v_proposal.proposer_player_id),
        starting_xi      = array_replace(starting_xi, v_proposal.target_player_id, v_proposal.proposer_player_id),
        captain_id       = CASE WHEN captain_id = v_proposal.target_player_id THEN v_proposal.proposer_player_id ELSE captain_id END,
        budget_remaining = budget_remaining + v_proposal.cash_sweetener
    WHERE id = v_proposal.target_squad_id;

  IF v_proposal.points_sweetener > 0 THEN
    UPDATE league_members
      SET total_points = total_points - v_proposal.points_sweetener
      WHERE league_id = v_proposal.league_id AND user_id = v_proposer_user_id;
    UPDATE league_members
      SET total_points = total_points + v_proposal.points_sweetener
      WHERE league_id = v_proposal.league_id AND user_id = v_target_user_id;
  END IF;

  UPDATE trade_proposals SET status = 'accepted', resolved_at = NOW() WHERE id = p_proposal_id;
  UPDATE trade_proposals SET status = 'cancelled', resolved_at = NOW()
    WHERE id <> p_proposal_id AND status = 'pending'
      AND (proposer_player_id IN (v_proposal.proposer_player_id, v_proposal.target_player_id)
        OR target_player_id  IN (v_proposal.proposer_player_id, v_proposal.target_player_id))
      AND (proposer_squad_id IN (v_proposal.proposer_squad_id, v_proposal.target_squad_id)
        OR target_squad_id   IN (v_proposal.proposer_squad_id, v_proposal.target_squad_id));

  INSERT INTO league_notifications (
    league_id, user_id, notification_type, triggered_by_user_id,
    title, description, related_entity_id, related_entity_type
  )
  SELECT v_proposal.league_id, s.user_id, 'trade_accepted', auth.uid(),
    'Trade Accepted',
    (SELECT name FROM players WHERE id = v_proposal.target_player_id) || ' is now in your squad',
    p_proposal_id, 'trade_proposal'
  FROM squads s WHERE s.id = v_proposal.proposer_squad_id;

  SELECT name INTO v_prop_player_name FROM players WHERE id = v_proposal.proposer_player_id;
  SELECT name INTO v_tgt_player_name  FROM players WHERE id = v_proposal.target_player_id;
  SELECT username INTO v_proposer_username FROM users WHERE id = v_proposer_user_id;
  SELECT username INTO v_target_username   FROM users WHERE id = v_target_user_id;

  INSERT INTO gazette_entries (league_id, entry_type, headline, bullets, published_at)
  VALUES (
    v_proposal.league_id,
    'trade_result',
    chr(129309) || ' ' || COALESCE(v_proposer_username, 'Manager')
      || ' ' || chr(8644) || ' ' || COALESCE(v_target_username, 'Manager')
      || ' ' || chr(8212) || ' deal done',
    jsonb_build_array(
      COALESCE(v_proposer_username, 'Manager') || ' sends ' || COALESCE(v_prop_player_name, '?')
        || ' to ' || COALESCE(v_target_username, 'Manager')
        || ' for ' || COALESCE(v_tgt_player_name, '?')
        || CASE WHEN v_proposal.cash_sweetener <> 0
                THEN ' + ' || chr(8364) || ABS(v_proposal.cash_sweetener) || 'M'
                ELSE '' END
        || CASE WHEN v_proposal.points_sweetener > 0
                THEN ' + ' || v_proposal.points_sweetener || 'pts'
                ELSE '' END
    ),
    NOW()
  );

  PERFORM _log_squad_event('trade_accept', v_proposal.league_id, v_proposer_user_id,
    v_proposal.proposer_squad_id, NULL,
    v_proposal.target_player_id, v_proposal.proposer_player_id,
    jsonb_build_object('proposal_id', p_proposal_id,
                       'cash_sweetener', v_proposal.cash_sweetener,
                       'points_sweetener', v_proposal.points_sweetener,
                       'counterparty_user_id', v_target_user_id));

  PERFORM _log_squad_event('trade_accept', v_proposal.league_id, v_target_user_id,
    v_proposal.target_squad_id, NULL,
    v_proposal.proposer_player_id, v_proposal.target_player_id,
    jsonb_build_object('proposal_id', p_proposal_id,
                       'cash_sweetener', -v_proposal.cash_sweetener,
                       'points_sweetener', -v_proposal.points_sweetener,
                       'counterparty_user_id', v_proposer_user_id));

  RETURN jsonb_build_object('ok', true);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.aggregate_league_member_points(p_league_id uuid, p_user_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_fantasy_points NUMERIC(10,2) := 0;
  v_bet_rewards    NUMERIC(10,2) := 0;
  v_traded         NUMERIC(10,2) := 0;
  v_total          NUMERIC(10,2);
BEGIN
  -- Anonymous API requests may not recalculate points.
  IF current_setting('role', true) = 'anon' THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Sum fantasy_points for all squads owned by this user in this league.
  SELECT COALESCE(SUM(fp.total), 0)
  INTO v_fantasy_points
  FROM fantasy_points fp
  JOIN squads s ON s.id = fp.squad_id
  WHERE s.league_id = p_league_id
    AND s.user_id   = p_user_id;

  -- Sum resolved 'points'-type bet rewards only (L3.7: exclude 'budget' rewards).
  -- bet_submissions links to the manager through squad_id → squads.user_id.
  SELECT COALESCE(SUM(bs.reward_awarded), 0)
  INTO v_bet_rewards
  FROM bet_submissions bs
  JOIN bet_instances   bi ON bi.id = bs.bet_instance_id
  JOIN squads          s  ON s.id  = bs.squad_id
  WHERE bi.league_id      = p_league_id
    AND s.user_id          = p_user_id
    AND bs.reward_awarded IS NOT NULL
    AND bi.status          = 'resolved'
    AND bi.reward_type     = 'points';

  -- Points given or received as part of an accepted trade.
  SELECT COALESCE(SUM(CASE WHEN s.id = tp.target_squad_id THEN tp.points_sweetener ELSE -tp.points_sweetener END), 0)
  INTO v_traded
  FROM trade_proposals tp
  JOIN squads s ON s.id IN (tp.proposer_squad_id, tp.target_squad_id)
  WHERE tp.league_id = p_league_id
    AND tp.status    = 'accepted'
    AND s.user_id    = p_user_id;

  v_total := ROUND((v_fantasy_points + v_bet_rewards + v_traded)::numeric, 2);

  UPDATE public.league_members
  SET total_points = v_total
  WHERE league_id = p_league_id
    AND user_id   = p_user_id;

  RETURN v_total;
END;
$function$
;

DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN -- not there in the unit test database
    PERFORM cron.alter_job(jobid, active := true) FROM cron.job WHERE jobname = 'resolve-expired-auctions';
  END IF;
END $$;
