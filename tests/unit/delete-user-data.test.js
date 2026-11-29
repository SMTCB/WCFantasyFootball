/**
 * Account erasure — delete_user_data (migration 321, GDPR-3)
 *
 * The migration 219 version aborted on every call: it referenced a column that
 * does not exist and set two NOT NULL columns to NULL. These tests run the
 * rewrite against a user who has data in every area it has to handle, so a
 * wrong column or constraint fails here.
 *
 * supabase/schema.sql predates migration 321, so each test applies it inside its
 * own transaction (rolled back in afterEach). clubhouse_reactions (migration
 * 312) is missing from the snapshot too, and 312 commits its own transaction, so
 * a minimal stand-in is created instead.
 */

import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';

const MIGRATION = readFileSync('supabase/migrations/321_fix_delete_user_data.sql', 'utf8');

// ── Seed IDs (must match seed.sql) ───────────────────────────────────────────
const USER_A       = 'aaaaaaaa-0000-4000-a000-000000000001'; // the account being deleted
const USER_B       = 'aaaaaaaa-0000-4000-a000-000000000002';
const COMMISSIONER = 'aaaaaaaa-0000-4000-a000-000000000099';
const CIRCLE       = 'ffffffff-0000-4000-f000-000000000001';
const LEAGUE       = 'bbbbbbbb-0000-4000-b000-000000000001';
const SQUAD_A      = 'cccccccc-0000-4000-c000-000000000001';
const SQUAD_B      = 'cccccccc-0000-4000-c000-000000000002';
const MATCHDAY     = 'TEST_429-r1';

// ── Rows created by this file ────────────────────────────────────────────────
const uid = (n) => `99999999-0000-4000-9000-${String(n).padStart(12, '0')}`;

const CH_PENDING_OUT = uid(1);  // A → B, pending
const CH_PENDING_IN  = uid(2);  // B → A, pending
const CH_ACCEPTED    = uid(3);  // B → A, accepted
const CH_RESOLVED    = uid(4);  // A → B, resolved
const CH_CANCELLED   = uid(5);  // A → B, cancelled
const CH_EXPIRED     = uid(6);  // A → B, expired

const BET_OWN        = uid(11); // created by A, open
const BET_OTHER      = uid(12); // created by B, closed, A joined
const BET_DONE       = uid(13); // created by B, resolved, A answered

const AUC_LEADING    = 'eeeeeeee-0000-4000-e000-000000000001'; // seeded: sold by B
const AUC_ONLY_BID   = uid(21); // sold by B, A is the only bidder
const AUC_SELLING    = uid(22); // sold by A
const AUC_WON        = uid(23); // sold by B, A won, not yet confirmed

const SPORT          = uid(31);
const TOURNAMENT     = uid(32);
const CHANNEL        = uid(41);
const MESSAGE_B      = uid(42);

async function seedAccountData() {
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

// Every (table, column) that must hold nothing about a deleted user
const ERASED = [
  ['chat_messages', 'user_id'],
  ['clubhouse_messages', 'user_id'],
  ['clubhouse_reactions', 'user_id'],
  ['league_notifications', 'user_id'],
  ['product_events', 'user_id'],
  ['matchday_recaps', 'user_id'],
  ['wishlist_draft_submissions', 'user_id'],
  ['competition_admins', 'user_id'],
  ['coin_wallets', 'user_id'],
  ['coin_transactions', 'user_id'],
  ['league_members', 'user_id'],
  ['circle_members', 'user_id'],
  ['squad_events', 'user_id'],
  ['transfers', 'user_id'],
  ['player_availability_flags', 'created_by'],
  ['auction_bids', 'bidder_id'],
  ['h2h_schedule', 'home_user_id'],
  ['h2h_records', 'user_a_id'],
  ['h2h_records', 'winner_id'],
];

const erase = (userId, actingUserId = userId) =>
  callRpc('delete_user_data', { p_user_id: userId }, { actingUserId });

const wallet = (userId) =>
  queryOne('SELECT balance, escrow FROM coin_wallets WHERE user_id = $1', [userId]);

async function statusById(table, ids) {
  const rows = await query(`SELECT id, status FROM ${table} WHERE id = ANY($1)`, [ids]);
  return Object.fromEntries(rows.map((r) => [r.id, r.status]));
}

describe('delete_user_data', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });

  beforeEach(async () => {
    await beginTx();
    const client = await getClient();
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.clubhouse_reactions (
        id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
        message_id uuid        NOT NULL REFERENCES public.clubhouse_messages(id) ON DELETE CASCADE,
        user_id    uuid        NOT NULL,
        emoji      text        NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await client.query(MIGRATION);
    await seedAccountData();
  });

  afterEach(async () => { await rollbackTx(); });

  it('lets a user erase their own account and leaves nothing personal behind', async () => {
    await erase(USER_A);

    const user = await queryOne('SELECT username, avatar_url FROM users WHERE id = $1', [USER_A]);
    assert.deepEqual(user, { username: '[deleted-aaaaaaaa]', avatar_url: null });

    for (const [table, column] of ERASED) {
      const { n } = await queryOne(`SELECT count(*)::int AS n FROM ${table} WHERE ${column} = $1`, [USER_A]);
      assert.equal(n, 0, `${table}.${column} still references the deleted user`);
    }
  });

  it('keeps squads and trophies, so later squad snapshots still work', async () => {
    await erase(USER_A);

    const squad = await queryOne('SELECT user_id FROM squads WHERE id = $1', [SQUAD_A]);
    assert.equal(squad.user_id, USER_A);
    const { n } = await queryOne('SELECT count(*)::int AS n FROM trophy_ledger WHERE user_id = $1', [USER_A]);
    assert.equal(n, 1);

    const snapshot = await queryOne('SELECT snapshot_squads_for_matchday($1) AS inserted', [MATCHDAY]);
    assert.ok(snapshot.inserted >= 2);
  });

  it('returns escrowed coins to the other members', async () => {
    await erase(USER_A);

    // B gets back 15 (pending), 40 (accepted) and 20 (A's bet); 30 stays on B's own bet
    assert.deepEqual(await wallet(USER_B), { balance: 275, escrow: 30 });
    assert.deepEqual(await wallet(COMMISSIONER), { balance: 1000, escrow: 30 });
  });

  it('cancels or removes live challenges and keeps finished ones', async () => {
    await erase(USER_A);

    const ids = [CH_PENDING_OUT, CH_PENDING_IN, CH_ACCEPTED, CH_RESOLVED, CH_CANCELLED, CH_EXPIRED];
    assert.deepEqual(await statusById('p2p_challenges', ids), {
      [CH_ACCEPTED]: 'cancelled',
      [CH_RESOLVED]: 'resolved',
      [CH_CANCELLED]: 'cancelled',
    });
    const resolved = await queryOne('SELECT challenger_id, message FROM p2p_challenges WHERE id = $1', [CH_RESOLVED]);
    assert.deepEqual(resolved, { challenger_id: USER_A, message: null });
    const accepted = await queryOne('SELECT message FROM p2p_challenges WHERE id = $1', [CH_ACCEPTED]);
    assert.equal(accepted.message, 'TEST_ from B');
  });

  it('cancels their own bet, takes them out of others, and others can still settle', async () => {
    await erase(USER_A);

    assert.deepEqual(await statusById('p2p_bets', [BET_OWN, BET_OTHER, BET_DONE]), {
      [BET_OWN]: 'cancelled',
      [BET_OTHER]: 'closed',
      [BET_DONE]: 'resolved',
    });
    const others = await query(
      'SELECT user_id FROM p2p_bet_participants WHERE bet_id = $1 ORDER BY user_id', [BET_OTHER]);
    assert.deepEqual(others.map((r) => r.user_id), [USER_B, COMMISSIONER]);
    const done = await queryOne(
      'SELECT answer_text FROM p2p_bet_participants WHERE bet_id = $1 AND user_id = $2', [BET_DONE, USER_A]);
    assert.equal(done.answer_text, null);

    await query('SELECT settle_bet_coins($1)', [BET_OTHER]);
    assert.deepEqual(await wallet(USER_B), { balance: 305, escrow: 0 });
    assert.deepEqual(await wallet(COMMISSIONER), { balance: 1030, escrow: 0 });
  });

  it('cancels their auctions and trades and hands the lead to the next bidder', async () => {
    await erase(USER_A);

    const rows = await query(
      `SELECT id, status, current_bid::float AS bid, highest_bidder_id AS bidder
       FROM auction_listings WHERE id = ANY($1)`,
      [[AUC_LEADING, AUC_ONLY_BID, AUC_SELLING, AUC_WON]]);
    const auction = Object.fromEntries(rows.map(({ id, ...rest }) => [id, rest]));

    assert.deepEqual(auction[AUC_LEADING], { status: 'open', bid: 3, bidder: COMMISSIONER });
    assert.deepEqual(auction[AUC_ONLY_BID], { status: 'open', bid: 2, bidder: null });
    assert.equal(auction[AUC_SELLING].status, 'cancelled');
    assert.equal(auction[AUC_WON].status, 'cancelled');

    const listing = await queryOne('SELECT status FROM trade_listings WHERE user_id = $1', [USER_A]);
    assert.equal(listing.status, 'cancelled');
    const { n } = await queryOne(
      'SELECT count(*)::int AS n FROM trade_proposals WHERE target_squad_id = $1', [SQUAD_A]);
    assert.equal(n, 0);
  });

  it('leaves other members\' rows alone', async () => {
    await erase(USER_A);

    const flags = await query('SELECT created_by FROM player_availability_flags');
    assert.deepEqual(flags.map((r) => r.created_by), [USER_B]);
    const message = await queryOne('SELECT user_id FROM clubhouse_messages WHERE id = $1', [MESSAGE_B]);
    assert.equal(message.user_id, USER_B);
    const match = await queryOne(
      'SELECT home_user_id, away_user_id FROM h2h_schedule WHERE league_id = $1 AND matchday_id = $2',
      [LEAGUE, MATCHDAY]);
    assert.deepEqual(match, { home_user_id: null, away_user_id: USER_B });
    const other = await queryOne('SELECT username FROM users WHERE id = $1', [USER_B]);
    assert.equal(other.username, 'test_user_b');
  });

  it('can be run twice without moving any coins again', async () => {
    await erase(USER_A);
    const first = await wallet(USER_B);
    await erase(USER_A);
    assert.deepEqual(await wallet(USER_B), first);
  });

  it('works from the service context', async () => {
    await erase(USER_A, null);
    const user = await queryOne('SELECT username FROM users WHERE id = $1', [USER_A]);
    assert.equal(user.username, '[deleted-aaaaaaaa]');
  });

  it('lets an admin erase another account', async () => {
    await query('UPDATE users SET is_admin = true WHERE id = $1', [COMMISSIONER]);
    await erase(USER_A, COMMISSIONER);
    const user = await queryOne('SELECT username FROM users WHERE id = $1', [USER_A]);
    assert.equal(user.username, '[deleted-aaaaaaaa]');
  });

  it('refuses a member who tries to erase someone else', async () => {
    await assert.rejects(erase(USER_A, USER_B), /UNAUTHORIZED/);
  });
});
