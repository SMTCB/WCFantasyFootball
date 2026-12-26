// One user (USER_A) with data in every area: used by the tests of erasing and of exporting an account.
import { getClient } from './helpers.js';

// ── Seed IDs (must match seed.sql) ───────────────────────────────────────────
export const USER_A       = 'aaaaaaaa-0000-4000-a000-000000000001'; // the account being deleted
export const USER_B       = 'aaaaaaaa-0000-4000-a000-000000000002';
export const COMMISSIONER = 'aaaaaaaa-0000-4000-a000-000000000099';
export const CIRCLE       = 'ffffffff-0000-4000-f000-000000000001';
export const LEAGUE       = 'bbbbbbbb-0000-4000-b000-000000000001';
export const SQUAD_A      = 'cccccccc-0000-4000-c000-000000000001';
export const SQUAD_B      = 'cccccccc-0000-4000-c000-000000000002';
export const MATCHDAY     = 'TEST_429-r1';

// ── Rows created by this file ────────────────────────────────────────────────
export const uid = (n) => `99999999-0000-4000-9000-${String(n).padStart(12, '0')}`;

export const CH_PENDING_OUT = uid(1);  // A → B, pending
export const CH_PENDING_IN  = uid(2);  // B → A, pending
export const CH_ACCEPTED    = uid(3);  // B → A, accepted
export const CH_RESOLVED    = uid(4);  // A → B, resolved
export const CH_CANCELLED   = uid(5);  // A → B, cancelled
export const CH_EXPIRED     = uid(6);  // A → B, expired

export const BET_OWN        = uid(11); // created by A, open
export const BET_OTHER      = uid(12); // created by B, closed, A joined
export const BET_DONE       = uid(13); // created by B, resolved, A answered

export const AUC_LEADING    = 'eeeeeeee-0000-4000-e000-000000000001'; // seeded: sold by B
export const AUC_ONLY_BID   = uid(21); // sold by B, A is the only bidder
export const AUC_SELLING    = uid(22); // sold by A
export const AUC_WON        = uid(23); // sold by B, A won, not yet confirmed

export const SPORT          = uid(31);
export const TOURNAMENT     = uid(32);
export const CHANNEL        = uid(41);
export const MESSAGE_B      = uid(42);

export async function seedAccountData() {
  const client = await getClient();
  await client.query(`
    INSERT INTO sports (id, slug, name, game_model, provider)
    VALUES ('${SPORT}', 'football', 'TEST_Football', 'fantasy_squad', 'forza')
    ON CONFLICT DO NOTHING;
    INSERT INTO tournaments (id, forza_id, name, slug, sport_id)
    VALUES ('${TOURNAMENT}', 'TEST_ERASE', 'TEST_Erase Cup', 'test-erase-cup',
            (SELECT id FROM sports WHERE slug = 'football'));
    INSERT INTO trophy_ledger (circle_id, league_id, user_id, sport_id, tournament_id, trophy_type)
    VALUES ('${CIRCLE}', '${LEAGUE}', '${USER_A}',
            (SELECT id FROM sports WHERE slug = 'football'), '${TOURNAMENT}', 'round_win');

    INSERT INTO p2p_challenges (id, circle_id, challenger_id, opponent_id, bet_type, question, stake_coins, status, message)
    VALUES
      ('${CH_PENDING_OUT}', '${CIRCLE}', '${USER_A}', '${USER_B}', 'freeform', 'TEST_ q1', 50, 'pending',   'TEST_ from A'),
      ('${CH_PENDING_IN}',  '${CIRCLE}', '${USER_B}', '${USER_A}', 'freeform', 'TEST_ q2', 15, 'pending',   NULL),
      ('${CH_ACCEPTED}',    '${CIRCLE}', '${USER_B}', '${USER_A}', 'freeform', 'TEST_ q3', 40, 'accepted',  'TEST_ from B'),
      ('${CH_RESOLVED}',    '${CIRCLE}', '${USER_A}', '${USER_B}', 'freeform', 'TEST_ q4', 10, 'resolved',  'TEST_ from A'),
      ('${CH_CANCELLED}',   '${CIRCLE}', '${USER_A}', '${USER_B}', 'freeform', 'TEST_ q5', 10, 'cancelled', NULL),
      ('${CH_EXPIRED}',     '${CIRCLE}', '${USER_A}', '${USER_B}', 'freeform', 'TEST_ q6', 10, 'expired',   NULL);

    INSERT INTO p2p_bets (id, circle_id, creator_id, question, answer_mode, target_mode, stake_coins, status)
    VALUES
      ('${BET_OWN}',   '${CIRCLE}', '${USER_A}', 'TEST_ bet 1', 'freeform_text', 'whole_clubhouse', 20, 'open'),
      ('${BET_OTHER}', '${CIRCLE}', '${USER_B}', 'TEST_ bet 2', 'freeform_text', 'whole_clubhouse', 30, 'closed'),
      ('${BET_DONE}',  '${CIRCLE}', '${USER_B}', 'TEST_ bet 3', 'freeform_text', 'whole_clubhouse', 10, 'resolved');
    INSERT INTO p2p_bet_participants (bet_id, user_id, status, stake_coins, answer_text)
    VALUES
      ('${BET_OWN}',   '${USER_A}',       'joined', 20, 'TEST_ answer'),
      ('${BET_OWN}',   '${USER_B}',       'joined', 20, 'TEST_ answer'),
      ('${BET_OTHER}', '${USER_A}',       'joined', 30, 'TEST_ answer'),
      ('${BET_OTHER}', '${USER_B}',       'joined', 30, 'TEST_ answer'),
      ('${BET_OTHER}', '${COMMISSIONER}', 'joined', 30, 'TEST_ answer'),
      ('${BET_DONE}',  '${USER_A}',       'joined', 10, 'TEST_ answer');
    INSERT INTO p2p_bet_targets (bet_id, user_id) VALUES ('${BET_OTHER}', '${USER_A}');

    -- Escrow matches the live stakes above: A 50+40+20+30, B 15+40+20+30, commissioner 30
    UPDATE coin_wallets SET escrow = 140 WHERE user_id = '${USER_A}';
    UPDATE coin_wallets SET escrow = 105 WHERE user_id = '${USER_B}';
    UPDATE coin_wallets SET escrow = 30  WHERE user_id = '${COMMISSIONER}';
    INSERT INTO coin_transactions (user_id, type, amount, challenge_id)
    VALUES ('${USER_A}', 'stake', 50, '${CH_PENDING_OUT}');

    UPDATE auction_listings SET current_bid = 4.0, highest_bidder_id = '${USER_A}' WHERE id = '${AUC_LEADING}';
    INSERT INTO auction_listings (id, league_id, seller_id, player_id, starting_bid, current_bid, highest_bidder_id, status, deadline_at)
    VALUES
      ('${AUC_ONLY_BID}', '${LEAGUE}', '${SQUAD_B}', 'test-def-fra-01', 2.0, 3.0, '${USER_A}', 'open',                 now() + interval '1 day'),
      ('${AUC_SELLING}',  '${LEAGUE}', '${SQUAD_A}', 'test-def-arg-02', 2.0, 3.0, '${USER_B}', 'open',                 now() + interval '1 day'),
      ('${AUC_WON}',      '${LEAGUE}', '${SQUAD_B}', 'test-def-ger-01', 2.0, 5.0, '${USER_A}', 'pending_confirmation', now() - interval '1 hour');
    INSERT INTO auction_bids (listing_id, league_id, bidder_id, amount)
    VALUES
      ('${AUC_LEADING}',  '${LEAGUE}', '${COMMISSIONER}', 3.0),
      ('${AUC_LEADING}',  '${LEAGUE}', '${USER_A}',       4.0),
      ('${AUC_ONLY_BID}', '${LEAGUE}', '${USER_A}',       3.0),
      ('${AUC_SELLING}',  '${LEAGUE}', '${USER_B}',       3.0),
      ('${AUC_WON}',      '${LEAGUE}', '${USER_A}',       5.0);

    INSERT INTO trade_listings (league_id, user_id, player_id, status)
    VALUES ('${LEAGUE}', '${USER_A}', 'test-gk-arg-01', 'trade');
    INSERT INTO trade_proposals (league_id, proposer_squad_id, target_squad_id, proposer_player_id, target_player_id)
    VALUES ('${LEAGUE}', '${SQUAD_B}', '${SQUAD_A}', 'test-def-fra-01', 'test-def-arg-02');

    INSERT INTO player_availability_flags (squad_id, player_id, league_id, created_by)
    VALUES
      ('${SQUAD_A}', 'test-gk-arg-01', '${LEAGUE}', '${USER_B}'),
      ('${SQUAD_B}', 'test-gk-arg-01', '${LEAGUE}', '${USER_A}'),
      ('${SQUAD_B}', 'test-def-fra-01', '${LEAGUE}', '${USER_B}');

    INSERT INTO clubhouse_channels (id, circle_id, name, created_by)
    VALUES ('${CHANNEL}', '${CIRCLE}', 'TEST_channel', '${COMMISSIONER}');
    INSERT INTO clubhouse_messages (id, channel_id, user_id, content)
    VALUES ('${MESSAGE_B}', '${CHANNEL}', '${USER_B}', 'TEST_ from B');
    INSERT INTO clubhouse_messages (channel_id, user_id, content)
    VALUES ('${CHANNEL}', '${USER_A}', 'TEST_ from A');
    INSERT INTO clubhouse_reactions (message_id, user_id, emoji) VALUES ('${MESSAGE_B}', '${USER_A}', '+1');
    INSERT INTO chat_messages (league_id, user_id, message) VALUES ('${LEAGUE}', '${USER_A}', 'TEST_ chat');

    INSERT INTO league_notifications (league_id, user_id, notification_type, title)
    VALUES ('${LEAGUE}', '${USER_A}', 'test', 'TEST_ notice');
    INSERT INTO product_events (user_id, event) VALUES ('${USER_A}', 'test_event');
    INSERT INTO matchday_recaps (user_id, league_id, matchday_id) VALUES ('${USER_A}', '${LEAGUE}', '${MATCHDAY}');
    INSERT INTO wishlist_draft_submissions (league_id, user_id, round_number) VALUES ('${LEAGUE}', '${USER_A}', 1);
    INSERT INTO competition_admins (competition_type, competition_id, user_id) VALUES ('league', '${LEAGUE}', '${USER_A}');

    INSERT INTO squad_events (event_type, league_id, user_id, squad_id)
    VALUES ('transfer_in', '${LEAGUE}', '${USER_A}', '${SQUAD_A}');
    INSERT INTO transfers (league_id, user_id, round_number) VALUES ('${LEAGUE}', '${USER_A}', 1);
    INSERT INTO h2h_schedule (league_id, matchday_id, home_user_id, away_user_id)
    VALUES ('${LEAGUE}', '${MATCHDAY}', '${USER_A}', '${USER_B}');
    INSERT INTO h2h_records (league_id, user_a_id, user_b_id, matchday_id, winner_id)
    VALUES ('${LEAGUE}', '${USER_A}', '${USER_B}', '${MATCHDAY}', '${USER_A}');
  `);
}
