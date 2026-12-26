-- 348: three promises that had nothing behind them.
--
-- 1. GDPR-2: export_user_data failed on every call (it asked player_availability_flags for a
--    column it does not have) and missed many tables. It is now one
--    list. tests/unit/export-user-data.test.js fails when a table with a person's data is in
--    neither this list nor the list of exceptions in that test.
-- 2. OPS-SENTRY: nobody can read edge_function_errors, so an alert about a failing job reached
--    no one. get_admin_alerts gives the app admin what needs their attention.
-- 3. SEASON-1: the data provider uses the same number for a competition every year.
--    provider_tournament_id lets each season be a tournament of its own (sync-fixtures).

ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS provider_tournament_id text;
COMMENT ON COLUMN tournaments.provider_tournament_id IS
  'The number the data provider knows this competition by, when it is not forza_id: every season after the first has its own forza_id (provider number + year).';

CREATE OR REPLACE FUNCTION public.export_user_data(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
  v_rows   jsonb;
  v_part   record;
BEGIN
  IF auth.uid() IS NOT NULL
     AND auth.uid() <> p_user_id
     AND NOT EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND is_admin = true)
  THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT jsonb_build_object(
    'exported_at', now(),
    'account', (SELECT jsonb_build_object('email', a.email, 'created_at', a.created_at)
                FROM auth.users a WHERE a.id = p_user_id),
    'identity', (SELECT to_jsonb(u) FROM users u WHERE u.id = p_user_id)
  ) INTO v_result;

  FOR v_part IN
    SELECT * FROM (VALUES
      -- Table, and which of its rows are this person's
      ('squads',                      't.user_id = $1'),
      ('fantasy_points',              't.squad_id IN (SELECT id FROM squads WHERE user_id = $1)'),
      ('matchday_scores',             't.user_id = $1'),
      ('matchday_recaps',             't.user_id = $1'),
      ('squad_matchday_snapshots',    't.user_id = $1'),
      ('squad_events',                't.user_id = $1'),
      ('projection_snapshots',        't.user_id = $1'),
      ('transfers',                   't.user_id = $1'),
      ('chips_used',                  't.user_id = $1'),
      ('daily_jokers',                't.user_id = $1'),
      ('draft_allocations',           't.user_id = $1'),
      ('draft_submissions',           't.user_id = $1'),
      ('wishlist_draft_submissions',  't.user_id = $1'),
      ('wishlist_draft_mode_changes', 't.changed_by = $1'),
      ('knockout_keep_submissions',   't.user_id = $1'),
      ('player_availability_flags',   't.created_by = $1'),
      ('trade_listings',              't.user_id = $1'),
      ('trade_proposals',             '(t.proposer_squad_id IN (SELECT id FROM squads WHERE user_id = $1) OR t.target_squad_id IN (SELECT id FROM squads WHERE user_id = $1))'),
      ('auction_listings',            't.seller_id IN (SELECT id FROM squads WHERE user_id = $1)'),
      ('auction_bids',                't.bidder_id = $1'),
      ('bet_submissions',             't.user_id = $1'),
      ('top_scorer_predictions',      't.user_id = $1'),
      ('h2h_schedule',                '$1 IN (t.home_user_id, t.away_user_id, t.bye_user_id)'),
      ('h2h_records',                 '$1 IN (t.user_a_id, t.user_b_id)'),
      ('p2p_challenges',              '$1 IN (t.challenger_id, t.opponent_id)'),
      ('p2p_bets',                    't.creator_id = $1'),
      ('p2p_bet_options',             't.bet_id IN (SELECT id FROM p2p_bets WHERE creator_id = $1)'),
      ('p2p_bet_targets',             't.user_id = $1'),
      ('p2p_bet_participants',        't.user_id = $1'),
      ('p2p_bet_participant_answers', 't.participant_id IN (SELECT id FROM p2p_bet_participants WHERE user_id = $1)'),
      ('coin_wallets',                't.user_id = $1'),
      ('coin_transactions',           't.user_id = $1'),
      ('trophy_ledger',               't.user_id = $1'),
      ('f1_bets_race',                't.user_id = $1'),
      ('f1_bets_year',                't.user_id = $1'),
      ('f1_scores',                   't.user_id = $1'),
      ('tennis_rosters',              't.user_id = $1'),
      ('tennis_qf_captains',          't.user_id = $1'),
      ('tennis_atp_finals_picks',     't.user_id = $1'),
      ('tennis_ace_cards',            't.user_id = $1'),
      ('tennis_tournament_scores',    't.user_id = $1'),
      ('chat_messages',               't.user_id = $1'),
      ('league_chat_read_status',     't.user_id = $1'),
      ('clubhouse_messages',          't.user_id = $1'),
      ('clubhouse_reactions',         't.user_id = $1'),
      ('direct_messages',             '$1 IN (t.from_user_id, t.to_user_id)'),
      ('frontpage_reactions',         't.user_id = $1'),
      ('frontpage_comments',          't.user_id = $1'),
      ('league_notifications',        't.user_id = $1'),
      ('clubhouse_notifications',     't.user_id = $1'),
      ('league_members',              't.user_id = $1'),
      ('circle_members',              't.user_id = $1'),
      ('paddock_members',             't.user_id = $1'),
      ('player_box_members',          't.user_id = $1'),
      ('competition_admins',          't.user_id = $1'),
      ('leagues',                     't.created_by = $1'),
      ('circles',                     't.created_by = $1'),
      ('paddocks',                    't.created_by = $1'),
      ('player_boxes',                't.created_by = $1'),
      ('clubhouse_channels',          't.created_by = $1'),
      ('product_events',              't.user_id = $1'),
      ('client_errors',               't.user_id = $1')
    ) AS part(name, mine)
  LOOP
    -- An invite code lets anyone in, also when this person has since left the group.
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(t) - ''join_code'' - ''invite_code''), ''[]''::jsonb) FROM %I t WHERE %s',
                   v_part.name, v_part.mine)
      INTO v_rows USING p_user_id;
    v_result := v_result || jsonb_build_object(v_part.name, v_rows);
  END LOOP;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_admin_alerts()
RETURNS TABLE(message text, since timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH errors AS (
    SELECT e.function AS fn, e.severity, e.message, e.context, e.created_at
    FROM edge_function_errors e
    WHERE e.created_at > now() - interval '7 days'
      AND EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.is_admin)
  ),
  -- A job that keeps failing: check-cron-health repeats this every 6 hours until it is over
  jobs AS (
    SELECT DISTINCT ON (context->>'jobname') message, created_at
    FROM errors
    WHERE fn = 'check-cron-health' AND context ? 'jobname' AND created_at > now() - interval '8 hours'
    ORDER BY context->>'jobname', created_at DESC
  ),
  -- The job itself starts, but the server function behind it fails run after run
  functions AS (
    SELECT format('"%s" keeps failing on the server', fn) AS message, min(created_at) AS created_at
    FROM errors
    WHERE severity IN ('error', 'critical') AND created_at > now() - interval '24 hours'
      AND NOT coalesce(context, '{}') ? 'jobname' -- told above
    GROUP BY fn
    HAVING count(DISTINCT date_trunc('hour', created_at)) >= 3
       AND max(created_at) > now() - interval '3 hours'
  ),
  -- What a function says needs a person
  told AS (
    SELECT DISTINCT ON (message) message, created_at
    FROM errors
    WHERE context->>'tell_admin' = 'true'
    ORDER BY message, created_at
  )
  SELECT * FROM jobs UNION ALL SELECT * FROM functions UNION ALL SELECT * FROM told
  ORDER BY 2 DESC;
$function$;

REVOKE ALL ON FUNCTION public.get_admin_alerts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_alerts() TO authenticated, service_role;
