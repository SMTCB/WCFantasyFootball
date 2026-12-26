/**
 * Players, matches, points and scoring rules are the same for everyone, so nobody can change them from
 * the app: not a member, not a league admin, not a visitor. Only the server functions write them.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne, as } from './helpers.js';

const LEAGUE_ADMIN = 'aaaaaaaa-0000-4000-a000-000000000099'; // seed.sql: commissioner of both leagues
const SHARED = ['players', 'fixtures', 'match_events', 'player_match_stats', 'fantasy_points', 'matchday_deadlines', 'scoring_rules', 'tournaments', 'coin_transactions', 'coin_wallets', 'trophy_ledger'];

describe('shared data is not changed from the app', () => {
  before(getClient);
  after(closeClient);
  beforeEach(beginTx);
  afterEach(rollbackTx);

  for (const table of SHARED) {
    it(`${table} cannot be changed from the app`, async () => {
      const { column } = await queryOne(`SELECT column_name AS column FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1 AND column_name NOT IN ('id') AND is_generated = 'NEVER' ORDER BY ordinal_position LIMIT 1`, [table]);
      for (const person of [LEAGUE_ADMIN, null]) {
        for (const sql of [`UPDATE ${table} SET "${column}" = "${column}" RETURNING 1`, `DELETE FROM ${table} RETURNING 1`, `INSERT INTO ${table} DEFAULT VALUES RETURNING 1`]) {
          await query('SAVEPOINT attempt');
          let changed = 0;
          let why = '';
          try { changed = (await as(person, sql)).length; } catch (e) { why = e.message; }
          await query('ROLLBACK TO attempt');
          assert.equal(changed, 0, `${person ? 'a league admin' : 'a visitor'} could run: ${sql}`);
          if (sql.startsWith('INSERT')) assert.match(why, /row-level security|permission denied/, sql);
        }
      }
    });
  }
});
