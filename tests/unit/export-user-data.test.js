/**
 * "Download my data": export_user_data (migrations 225 and 348, GDPR-2)
 *
 * The version of migration 225 failed on every call. The last test here is the one that keeps it
 * complete: a new table with a person's data has to be added to the export or to the exceptions.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, as } from './helpers.js';
import { seedAccountData, USER_A, USER_B, COMMISSIONER, SQUAD_A, MESSAGE_B, BET_OWN, BET_OTHER, BET_DONE, AUC_SELLING } from './account-data.js';

const exported = (userId, actingUserId = userId) => callRpc('export_user_data', { p_user_id: userId }, { actingUserId });
const ids = (rows) => rows.map((r) => r.id).sort();

// Columns that name a person in a record that is not theirs: who did something to, or in, someone else's row.
const NOT_THEIRS = [
  'auction_listings.highest_bidder_id', // their own bids are in auction_bids
  'chat_messages.edited_by', 'competition_admins.assigned_by', 'league_notifications.triggered_by_user_id',
  'p2p_bets.declared_by', 'p2p_challenges.proposed_by', 'p2p_challenges.proposed_winner_id', 'p2p_challenges.winner_id',
  'h2h_records.winner_id', 'trade_listings.winner_id',
  'wishlist_draft_windows.run_requested_by', // the server: which league admin pressed the button
];

describe('export_user_data', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => { await beginTx(); await seedAccountData(); });
  afterEach(async () => { await rollbackTx(); });

  it('gives a person their profile, teams, picks, bets, coins and messages', async () => {
    await query("UPDATE auth.users SET email = 'a@example.test' WHERE id = $1", [USER_A]);
    const mine = await exported(USER_A);
    assert.equal(mine.identity.id, USER_A);
    assert.equal(mine.account.email, 'a@example.test');
    assert.ok(mine.exported_at);
    assert.ok(ids(mine.squads).includes(SQUAD_A));
    assert.deepEqual(ids(mine.p2p_bets), [BET_OWN]);
    assert.deepEqual(mine.p2p_bet_participants.map((r) => r.bet_id).sort(), [BET_OWN, BET_OTHER, BET_DONE].sort());
    assert.deepEqual(ids(mine.auction_listings), [AUC_SELLING]);
    for (const table of ['transfers', 'squad_events', 'p2p_challenges', 'coin_wallets', 'coin_transactions', 'trophy_ledger',
      'auction_bids', 'trade_listings', 'trade_proposals', 'player_availability_flags', 'chat_messages', 'clubhouse_messages',
      'clubhouse_reactions', 'league_notifications', 'product_events', 'matchday_recaps', 'wishlist_draft_submissions',
      'competition_admins', 'league_members', 'circle_members', 'h2h_schedule', 'h2h_records', 'p2p_bet_targets']) {
      assert.ok(mine[table].length > 0, `${table} is empty`);
    }
  });

  it('holds nothing that belongs to someone else, and no invite codes', async () => {
    await query('UPDATE leagues SET created_by = $1', [USER_A]);
    const mine = await exported(USER_A);
    for (const [table, rows] of Object.entries(mine)) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) if (row.user_id) assert.equal(row.user_id, USER_A, table);
    }
    assert.ok(!ids(mine.clubhouse_messages).includes(MESSAGE_B));
    assert.ok(mine.player_availability_flags.every((f) => f.created_by === USER_A));
    assert.ok(mine.auction_bids.every((b) => b.bidder_id === USER_A));
    assert.ok(mine.leagues.length > 0);
    assert.ok(mine.leagues.every((l) => !('join_code' in l)));
  });

  it('refuses the data of another person, except to the app admin', async () => {
    await assert.rejects(exported(USER_A, USER_B), /UNAUTHORIZED/);
    await rollbackTx(); await beginTx(); await seedAccountData();
    await query('UPDATE users SET is_admin = true WHERE id = $1', [COMMISSIONER]);
    assert.equal((await exported(USER_A, COMMISSIONER)).identity.id, USER_A);
    await assert.rejects(as(null, 'SELECT export_user_data($1)', [USER_A]), /permission denied/);
  });

  it('covers every table that holds data of a person', async () => {
    const mine = await exported(USER_A);
    const columns = await query(`
      SELECT DISTINCT c.relname AS "table", a.attname AS "column"
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.atttypid = 'uuid'::regtype
      LEFT JOIN pg_constraint f ON f.conrelid = c.oid AND f.contype = 'f' AND a.attnum = ANY (f.conkey)
      WHERE c.relkind = 'r'
        AND (f.confrelid IN ('public.users'::regclass, 'auth.users'::regclass) OR a.attname ~ '(user_id|_by)$')`);
    assert.ok(columns.length > 60);
    const forgotten = columns.filter((c) => c.table !== 'users')
      .filter((c) => !(c.table in mine) && !NOT_THEIRS.includes(`${c.table}.${c.column}`));
    assert.deepEqual(forgotten, [], 'add these to export_user_data or to NOT_THEIRS');
  });
});
