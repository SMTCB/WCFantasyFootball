-- 320: football bet scoring access rules (SEC-BET-1)
--
-- A pick is written only by submit_bet, resolve_bet, void_bet and the service
-- role; clients read bet_submissions and nothing more. Anonymous requests can
-- neither recalculate league points nor resolve a bet. Resolving a bet needs a
-- signed-in commissioner or the scheduled job. A manager has one pick per bet,
-- made with a squad from the bet's own league.
--
-- Access checks are written inside the functions. Keep it that way: do not
-- replace them by changing function grants.
--
-- Rollback: backups/pre_320_bet_scoring_rollback.sql

BEGIN;

-- ── bet_submissions: read only for clients ─────────────────────────────────
DROP POLICY IF EXISTS "users manage own bet_submissions" ON public.bet_submissions;
DROP POLICY IF EXISTS "squad owner submits bet"          ON public.bet_submissions;
DROP POLICY IF EXISTS "squad owner updates own bet"      ON public.bet_submissions;
-- Remaining: "league members view submissions" (SELECT).

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.bet_submissions FROM anon, authenticated;

-- ── points recalculation and bet resolution ────────────────────────────────
-- The checks live inside the functions; their EXECUTE grants stay as they are.
CREATE OR REPLACE FUNCTION public.aggregate_league_member_points(p_league_id uuid, p_user_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_fantasy_points NUMERIC(10,2) := 0;
  v_bet_rewards    NUMERIC(10,2) := 0;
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

  v_total := ROUND((v_fantasy_points + v_bet_rewards)::numeric, 2);

  UPDATE public.league_members
  SET total_points = v_total
  WHERE league_id = p_league_id
    AND user_id   = p_user_id;

  RETURN v_total;
END;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_bet(p_instance_id uuid, p_answers text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_league_id            UUID;
  v_reward_value         NUMERIC;
  v_reward_type          TEXT;
  v_status               TEXT;
  v_deadline_at          TIMESTAMPTZ;
  v_winners              INT := 0;
  v_total                INT := 0;
  v_is_commissioner      BOOLEAN;
  v_no_winner            BOOLEAN;
  v_user_id              UUID;
  v_title                TEXT;
  r                      RECORD;
  v_old_points_user_ids  UUID[];
BEGIN
  -- Without a signed-in user, only the scheduled job may resolve: the service
  -- role, or a direct database session (role 'none').
  IF auth.uid() IS NULL
     AND COALESCE(current_setting('role', true), 'none') NOT IN ('none', 'service_role') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  END IF;

  SELECT league_id, reward_value, reward_type, status, deadline_at, title
    INTO v_league_id, v_reward_value, v_reward_type, v_status, v_deadline_at, v_title
    FROM bet_instances WHERE id = p_instance_id;

  IF v_league_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BET_NOT_FOUND');
  END IF;

  -- Check commissioner status first — needed to decide whether ALREADY_RESOLVED
  -- is a hard block (non-commissioner) or an overrideable state (commissioner).
  v_is_commissioner := auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM league_members
     WHERE league_id = v_league_id AND user_id = auth.uid() AND role = 'commissioner'
  );

  IF v_status = 'resolved' THEN
    IF NOT v_is_commissioner THEN
      RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_RESOLVED');
    END IF;

    -- Commissioner override: reverse old rewards before re-resolving.
    IF v_reward_type = 'budget' THEN
      -- Subtract the old reward from previously-winning squads (floor at 0).
      UPDATE squads
         SET budget_remaining = GREATEST(0, budget_remaining - v_reward_value)
       WHERE id IN (
         SELECT squad_id FROM bet_submissions
          WHERE bet_instance_id = p_instance_id AND is_correct = true
       );
    ELSIF v_reward_type = 'points' THEN
      -- Capture old winner user IDs — must re-aggregate them after the override
      -- so their total_points no longer reflects the now-invalid reward.
      SELECT COALESCE(array_agg(DISTINCT s.user_id), '{}')
        INTO v_old_points_user_ids
        FROM bet_submissions bs
        JOIN squads s ON s.id = bs.squad_id
       WHERE bs.bet_instance_id = p_instance_id AND bs.is_correct = true;
    END IF;

    -- Reset to 'closed' so normal processing proceeds (including final status update
    -- back to 'resolved' with the new correct_answers).
    UPDATE bet_instances SET status = 'closed' WHERE id = p_instance_id;
    v_status := 'closed';
  END IF;

  -- Non-commissioner authenticated users are blocked
  IF auth.uid() IS NOT NULL AND NOT v_is_commissioner THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  END IF;

  -- BET_STILL_OPEN only blocks the auto-resolve cron (auth.uid() IS NULL).
  -- Commissioners can resolve at any time — the deadline is for submissions only.
  IF NOT v_is_commissioner
     AND v_status = 'open'
     AND v_deadline_at IS NOT NULL
     AND v_deadline_at > NOW() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BET_STILL_OPEN');
  END IF;

  -- NULL or empty array = "no winner" resolution
  v_no_winner := (p_answers IS NULL OR array_length(p_answers, 1) IS NULL OR array_length(p_answers, 1) = 0);

  SELECT COUNT(*) INTO v_total FROM bet_submissions WHERE bet_instance_id = p_instance_id;

  IF v_no_winner THEN
    UPDATE bet_submissions
       SET is_correct = false, reward_awarded = NULL
     WHERE bet_instance_id = p_instance_id;
    v_winners := 0;
  ELSE
    SELECT COUNT(*) FILTER (WHERE answer = ANY(p_answers))
      INTO v_winners
      FROM bet_submissions WHERE bet_instance_id = p_instance_id;

    UPDATE bet_submissions
       SET is_correct     = (answer = ANY(p_answers)),
           reward_awarded = CASE WHEN answer = ANY(p_answers) THEN v_reward_value ELSE NULL END
     WHERE bet_instance_id = p_instance_id;
  END IF;

  -- Mark the bet resolved BEFORE distributing/aggregating rewards below, so
  -- aggregate_league_member_points (which only sums bet rewards from bets
  -- with status = 'resolved') picks up this bet's reward on the very first
  -- pass instead of silently no-opping. This is the actual fix for the bug
  -- documented above.
  UPDATE bet_instances
     SET status            = 'resolved',
         correct_answer    = CASE WHEN v_no_winner THEN NULL ELSE p_answers[1] END,
         correct_answers   = COALESCE(p_answers, '{}'),
         winners_count     = v_winners,
         total_submissions = v_total
   WHERE id = p_instance_id;

  IF NOT v_no_winner THEN
    IF v_reward_type = 'budget' THEN
      UPDATE squads
         SET budget_remaining = budget_remaining + v_reward_value
       WHERE id IN (
         SELECT squad_id FROM bet_submissions
          WHERE bet_instance_id = p_instance_id AND answer = ANY(p_answers)
       );
    ELSIF v_reward_type = 'points' THEN
      -- Refresh total_points for new winners immediately — now correctly
      -- picks up this bet's reward since bet_instances.status is 'resolved'.
      FOR v_user_id IN
        SELECT DISTINCT s.user_id
          FROM bet_submissions bs
          JOIN squads s ON s.id = bs.squad_id
         WHERE bs.bet_instance_id = p_instance_id
           AND bs.answer = ANY(p_answers)
      LOOP
        PERFORM aggregate_league_member_points(v_league_id, v_user_id);
      END LOOP;
    END IF;

    -- Audit: log bet_win event for every winning submission
    FOR r IN
      SELECT bs.squad_id, bs.answer, s.user_id
        FROM bet_submissions bs
        JOIN squads s ON s.id = bs.squad_id
       WHERE bs.bet_instance_id = p_instance_id
         AND bs.answer = ANY(p_answers)
    LOOP
      PERFORM _log_squad_event(
        'bet_win',
        v_league_id,
        r.user_id,
        r.squad_id,
        NULL, NULL, NULL,
        jsonb_build_object(
          'bet_instance_id', p_instance_id,
          'bet_title',       v_title,
          'reward_type',     v_reward_type,
          'reward_value',    v_reward_value,
          'answer',          r.answer
        )
      );
    END LOOP;
  END IF;

  -- Commissioner override: after the new correct_answers are written and status
  -- is back to 'resolved', re-aggregate old points-type winners so that managers
  -- who are NO LONGER correct lose their reward from the leaderboard.
  IF v_old_points_user_ids IS NOT NULL AND array_length(v_old_points_user_ids, 1) > 0 THEN
    FOREACH v_user_id IN ARRAY v_old_points_user_ids LOOP
      PERFORM aggregate_league_member_points(v_league_id, v_user_id);
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'ok',                  true,
    'winners',             v_winners,
    'total',               v_total,
    'no_winner',           v_no_winner,
    'submissions_updated', v_total
  );
END;
$function$;

-- ── one pick per manager per bet ───────────────────────────────────────────
-- A manager has one squad row per matchday, so the (squad_id, bet_instance_id)
-- index alone allows a second pick after the matchday changes.
CREATE UNIQUE INDEX IF NOT EXISTS bet_submissions_unique_user_bet
  ON public.bet_submissions (bet_instance_id, user_id);

CREATE OR REPLACE FUNCTION public.submit_bet(p_squad_id uuid, p_instance_id uuid, p_answer text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status   TEXT;
  v_deadline TIMESTAMPTZ;
  v_league   UUID;
BEGIN
  -- Caller must own the squad they're submitting for
  IF NOT EXISTS (
    SELECT 1 FROM squads WHERE id = p_squad_id AND user_id = auth.uid()
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  END IF;

  SELECT status, deadline_at, league_id INTO v_status, v_deadline, v_league
    FROM bet_instances WHERE id = p_instance_id;

  IF v_status IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BET_NOT_FOUND');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM squads WHERE id = p_squad_id AND league_id = v_league
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'WRONG_LEAGUE');
  END IF;

  IF v_status NOT IN ('open') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BET_CLOSED');
  END IF;

  IF v_deadline IS NOT NULL AND NOW() > v_deadline THEN
    RETURN jsonb_build_object('ok', false, 'error', 'DEADLINE_PASSED');
  END IF;

  INSERT INTO bet_submissions (squad_id, bet_instance_id, user_id, answer, is_correct, reward_awarded)
  VALUES (p_squad_id, p_instance_id, auth.uid(), p_answer, NULL, NULL)
  ON CONFLICT (bet_instance_id, user_id)
  DO UPDATE SET
    squad_id       = EXCLUDED.squad_id,
    answer         = EXCLUDED.answer,
    submitted_at   = NOW(),
    is_correct     = NULL,
    reward_awarded = NULL;

  RETURN jsonb_build_object('ok', true);
END;
$$;

COMMIT;
