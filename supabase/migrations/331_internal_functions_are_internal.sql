-- 331: Functions that only the server uses can only be called by the server.
--
-- These run with the owner's rights and trust their arguments. The app never
-- calls them: Edge Functions (service role), scheduled jobs (postgres) and other
-- owner-rights functions do, and all three keep their access.
-- Dropping and recreating a function gives it the default access again, so
-- tests/unit/internal-functions.test.js checks the whole list on every change.
-- No data changes.

DO $$
DECLARE
  f regprocedure;
  n int := 0;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.proname IN (
         -- coins
         'credit_coins', 'debit_coins_to_escrow', 'release_escrow',
         'auto_close_expired_bets', 'finalize_declared_bets', 'auto_void_stale_bet_disputes',
         -- transfers, line-ups and league table
         'execute_transfer_atomic', '_log_squad_event', 'lock_lineups_for_fixture',
         'snapshot_squads_for_matchday', 'recompute_league_ranks', 'sync_cup_eliminations',
         -- auctions
         'process_auction_deadlines', 'resolve_auction_listing', 'sweep_void_auction_confirmations',
         -- draft
         'commit_wishlist_draft', 'create_wishlist_draft_round', 'sync_wishlist_draft_kickoffs',
         '_wishlist_carry_over', '_wishlist_default_mode', '_wishlist_is_draft_league',
         '_wishlist_next_round', '_wishlist_notify_members', '_wishlist_open_market',
         '_wishlist_pending_window', '_wishlist_transfers_in_window',
         -- health checks
         'get_cron_failure_streaks', 'get_score_discrepancies'
       )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'closed % functions', n;
END $$;
