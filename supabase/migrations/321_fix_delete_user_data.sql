-- 321_fix_delete_user_data.sql
-- GDPR-3: delete_user_data (migration 219) aborted on every call, so no account
-- could be erased. It referenced player_availability_flags.user_id (the column is
-- created_by), and set trophy_ledger.user_id and p2p_challenges.challenger_id to
-- NULL although both are NOT NULL.
--
-- Rules the rewrite follows:
--   * The users row stays as an anonymised tombstone. Rows that other members'
--     history depends on keep pointing at it (squads, trophies, finished bets and
--     challenges). squads.user_id must stay set: snapshot_squads_for_matchday
--     copies it into a NOT NULL column for every squad in the tournament.
--   * Coins held in escrow go back to their owners before anything is removed.
--   * Anything still live that depends on the user is cancelled or recomputed.
--
-- Same signature, so existing EXECUTE grants are untouched.
-- Running it twice for the same user is safe.

CREATE OR REPLACE FUNCTION delete_user_data(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_challenge   record;
  v_bet         record;
  v_stake       record;
  v_listing     record;
  v_next_bidder uuid;
  v_next_amount numeric;
BEGIN
  -- Auth check: must be the user themselves or an admin
  IF auth.uid() IS NOT NULL
     AND auth.uid() <> p_user_id
     AND NOT EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND is_admin = true)
  THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- ── 1. Head-to-head challenges ───────────────────────────────────────────
  -- Row locks first, wallets second: the same order the settlement functions use.

  FOR v_challenge IN
    SELECT id, challenger_id, opponent_id, status, stake_coins
    FROM p2p_challenges
    WHERE (challenger_id = p_user_id OR opponent_id = p_user_id)
      AND status IN ('pending', 'accepted', 'disputed')
    ORDER BY id
    FOR UPDATE
  LOOP
    -- A pending challenge only holds the challenger's stake
    PERFORM release_escrow(v_challenge.challenger_id, v_challenge.stake_coins, v_challenge.id,
      jsonb_build_object('reason', 'account_deleted'));

    IF v_challenge.status = 'pending' THEN
      DELETE FROM p2p_challenges WHERE id = v_challenge.id;
    ELSE
      PERFORM release_escrow(v_challenge.opponent_id, v_challenge.stake_coins, v_challenge.id,
        jsonb_build_object('reason', 'account_deleted'));
      UPDATE p2p_challenges SET status = 'cancelled', updated_at = now()
      WHERE id = v_challenge.id;
    END IF;
  END LOOP;

  DELETE FROM p2p_challenges
  WHERE (challenger_id = p_user_id OR opponent_id = p_user_id)
    AND status IN ('declined', 'expired');

  -- Finished challenges stay as the other member's record, without the free text
  UPDATE p2p_challenges SET message = NULL
  WHERE challenger_id = p_user_id AND message IS NOT NULL;

  -- ── 2. Group bets ────────────────────────────────────────────────────────

  FOR v_bet IN
    SELECT b.id, b.creator_id
    FROM p2p_bets b
    WHERE b.status IN ('open', 'closed', 'disputed')
      AND (
        b.creator_id = p_user_id
        OR EXISTS (SELECT 1 FROM p2p_bet_participants p WHERE p.bet_id = b.id AND p.user_id = p_user_id)
        OR EXISTS (SELECT 1 FROM p2p_bet_targets t WHERE t.bet_id = b.id AND t.user_id = p_user_id)
      )
    ORDER BY b.id
    FOR UPDATE OF b
  LOOP
    -- Their own bet is cancelled and everyone is refunded; on someone else's
    -- bet only their own stake is returned and they leave it
    FOR v_stake IN
      SELECT user_id, stake_coins
      FROM p2p_bet_participants
      WHERE bet_id = v_bet.id
        AND status = 'joined'
        AND stake_coins > 0
        AND (v_bet.creator_id = p_user_id OR user_id = p_user_id)
      ORDER BY user_id
    LOOP
      PERFORM release_escrow(v_stake.user_id, v_stake.stake_coins, NULL,
        jsonb_build_object('bet_id', v_bet.id, 'reason', 'account_deleted'), v_bet.id);
    END LOOP;

    IF v_bet.creator_id = p_user_id THEN
      UPDATE p2p_bets SET status = 'cancelled', updated_at = now() WHERE id = v_bet.id;
    ELSE
      DELETE FROM p2p_bet_participants WHERE bet_id = v_bet.id AND user_id = p_user_id;
      DELETE FROM p2p_bet_targets      WHERE bet_id = v_bet.id AND user_id = p_user_id;
    END IF;
  END LOOP;

  UPDATE p2p_bet_participants SET answer_text = NULL
  WHERE user_id = p_user_id AND answer_text IS NOT NULL;

  -- ── 3. Auctions and trades ───────────────────────────────────────────────

  PERFORM 1
  FROM auction_listings l
  WHERE l.status IN ('open', 'pending_confirmation')
    AND (
      l.seller_id IN (SELECT id FROM squads WHERE user_id = p_user_id)
      OR l.highest_bidder_id = p_user_id
      OR EXISTS (SELECT 1 FROM auction_bids b WHERE b.listing_id = l.id AND b.bidder_id = p_user_id)
    )
  ORDER BY l.id
  FOR UPDATE;

  UPDATE auction_listings SET status = 'cancelled', updated_at = now()
  WHERE status IN ('open', 'pending_confirmation')
    AND seller_id IN (SELECT id FROM squads WHERE user_id = p_user_id);

  DELETE FROM auction_bids b
  USING auction_listings l
  WHERE b.listing_id = l.id
    AND b.bidder_id = p_user_id
    AND l.status IN ('open', 'pending_confirmation');

  -- An auction they had already won cannot be confirmed any more
  UPDATE auction_listings SET status = 'cancelled', updated_at = now()
  WHERE status = 'pending_confirmation' AND highest_bidder_id = p_user_id;

  -- An auction they were leading falls back to the next best bid
  FOR v_listing IN
    SELECT id FROM auction_listings
    WHERE status = 'open' AND highest_bidder_id = p_user_id
    ORDER BY id
  LOOP
    SELECT bidder_id, amount INTO v_next_bidder, v_next_amount
    FROM auction_bids
    WHERE listing_id = v_listing.id
    ORDER BY amount DESC, placed_at ASC
    LIMIT 1;

    -- With no bid left, a listing is back to how it was created
    UPDATE auction_listings
    SET current_bid       = COALESCE(v_next_amount, starting_bid),
        highest_bidder_id = v_next_bidder,
        updated_at        = now()
    WHERE id = v_listing.id;
  END LOOP;

  UPDATE trade_listings SET status = 'cancelled'
  WHERE user_id = p_user_id AND status IN ('trade', 'auction');

  -- Only pending proposals; accepted and rejected ones are league history
  DELETE FROM trade_proposals
  WHERE status = 'pending'
    AND (
      proposer_squad_id IN (SELECT id FROM squads WHERE user_id = p_user_id)
      OR target_squad_id IN (SELECT id FROM squads WHERE user_id = p_user_id)
    );

  -- ── 4. Notifications, logs and user-written content ──────────────────────

  DELETE FROM league_notifications        WHERE user_id = p_user_id;
  DELETE FROM league_chat_read_status     WHERE user_id = p_user_id;
  DELETE FROM clubhouse_notifications     WHERE user_id = p_user_id;
  DELETE FROM client_errors               WHERE user_id = p_user_id;
  DELETE FROM product_events              WHERE user_id = p_user_id;
  DELETE FROM matchday_recaps             WHERE user_id = p_user_id;

  DELETE FROM chat_messages               WHERE user_id = p_user_id;
  DELETE FROM frontpage_reactions         WHERE user_id = p_user_id;
  DELETE FROM frontpage_comments          WHERE user_id = p_user_id;
  DELETE FROM clubhouse_reactions         WHERE user_id = p_user_id;
  DELETE FROM clubhouse_messages          WHERE user_id = p_user_id;
  DELETE FROM direct_messages             WHERE from_user_id = p_user_id OR to_user_id = p_user_id;

  -- ── 5. Picks and submissions ─────────────────────────────────────────────

  DELETE FROM draft_submissions           WHERE user_id = p_user_id;
  DELETE FROM wishlist_draft_submissions  WHERE user_id = p_user_id;
  DELETE FROM knockout_keep_submissions   WHERE user_id = p_user_id;
  DELETE FROM bet_submissions             WHERE user_id = p_user_id;
  DELETE FROM top_scorer_predictions      WHERE user_id = p_user_id;
  DELETE FROM projection_snapshots        WHERE user_id = p_user_id;
  DELETE FROM daily_jokers                WHERE user_id = p_user_id;
  DELETE FROM chips_used                  WHERE user_id = p_user_id;

  DELETE FROM player_availability_flags
  WHERE created_by = p_user_id
     OR squad_id IN (SELECT id FROM squads WHERE user_id = p_user_id);

  -- Tennis
  DELETE FROM tennis_rosters              WHERE user_id = p_user_id;
  DELETE FROM tennis_qf_captains          WHERE user_id = p_user_id;
  DELETE FROM tennis_atp_finals_picks     WHERE user_id = p_user_id;
  DELETE FROM tennis_ace_cards            WHERE user_id = p_user_id;
  DELETE FROM tennis_tournament_scores    WHERE user_id = p_user_id;

  -- F1
  DELETE FROM f1_bets_race                WHERE user_id = p_user_id;
  DELETE FROM f1_bets_year                WHERE user_id = p_user_id;
  DELETE FROM f1_scores                   WHERE user_id = p_user_id;

  -- ── 6. Coins ─────────────────────────────────────────────────────────────
  -- Neither table cascades from the other, so both are deleted

  DELETE FROM coin_transactions           WHERE user_id = p_user_id;
  DELETE FROM coin_wallets                WHERE user_id = p_user_id;

  -- ── 7. League history: unlink where the column allows it ─────────────────

  UPDATE squad_events      SET user_id = NULL WHERE user_id = p_user_id;
  UPDATE transfers         SET user_id = NULL WHERE user_id = p_user_id;
  UPDATE draft_allocations SET user_id = NULL WHERE user_id = p_user_id;

  UPDATE h2h_schedule SET home_user_id = NULL WHERE home_user_id = p_user_id;
  UPDATE h2h_schedule SET away_user_id = NULL WHERE away_user_id = p_user_id;
  UPDATE h2h_schedule SET bye_user_id  = NULL WHERE bye_user_id  = p_user_id;

  UPDATE h2h_records
  SET user_a_id = NULLIF(user_a_id, p_user_id),
      user_b_id = NULLIF(user_b_id, p_user_id),
      winner_id = NULLIF(winner_id, p_user_id)
  WHERE p_user_id IN (user_a_id, user_b_id, winner_id);

  -- ── 8. Memberships and roles ─────────────────────────────────────────────

  DELETE FROM competition_admins          WHERE user_id = p_user_id;
  DELETE FROM league_members              WHERE user_id = p_user_id;
  DELETE FROM circle_members              WHERE user_id = p_user_id;
  DELETE FROM paddock_members             WHERE user_id = p_user_id;
  DELETE FROM player_box_members          WHERE user_id = p_user_id;

  -- ── 9. Remove personal data from the users row ───────────────────────────

  UPDATE users
  SET username   = '[deleted-' || left(p_user_id::text, 8) || ']',
      avatar_url = NULL
  WHERE id = p_user_id;
END;
$$;

COMMENT ON FUNCTION delete_user_data(uuid) IS
  'GDPR right-to-erasure. Refunds escrow, cancels the user''s live bets, challenges and listings, '
  'deletes their content and memberships, and anonymises the users row, which squads, trophies and '
  'finished bets keep referencing. Does not touch auth.users. '
  'Callable by the user for their own id, or by any admin. '
  'See docs/platform_revision/due_diligence/DATA_CLASSIFICATION.md.';
