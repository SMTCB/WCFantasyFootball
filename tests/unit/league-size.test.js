// A league takes as many people as its own limit says: 20 unless it is set differently.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';

const ADMIN = 'aaaaaaaa-0000-4000-a000-000000000099';
const person = n => `aaaaaaaa-1111-4000-a000-${String(n).padStart(12, '0')}`;
let league;

const join = n => callRpc('join_league_by_code', { p_code: 'TSTCAP' }, { actingUserId: person(n) });

describe('the size of a league', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query("INSERT INTO auth.users (id, email) SELECT ('aaaaaaaa-1111-4000-a000-' || lpad(n::text, 12, '0'))::uuid, 'cap' || n || '@test.invalid' FROM generate_series(1, 21) n");
    await query("INSERT INTO users (id, username) SELECT ('aaaaaaaa-1111-4000-a000-' || lpad(n::text, 12, '0'))::uuid, 'TEST_cap' || n FROM generate_series(1, 21) n ON CONFLICT DO NOTHING");
    league = (await queryOne("INSERT INTO leagues (name, format, tournament_id, created_by, join_code, circle_id) SELECT 'TEST_Cap', 'classic', tournament_id, $1, 'TSTCAP', circle_id FROM leagues LIMIT 1 RETURNING id", [ADMIN])).id;
  });
  afterEach(async () => { await rollbackTx(); });

  it('a new league takes 20 people and refuses the next one', async () => {
    for (let n = 1; n <= 20; n++) assert.equal((await join(n)).success, true, `person ${n} joins`);
    assert.equal((await join(21)).error, 'LEAGUE_FULL');
  });

  it('a league with its own limit stops there', async () => {
    await query('UPDATE leagues SET max_members = 2 WHERE id = $1', [league]);
    assert.equal((await join(1)).success, true);
    assert.equal((await join(2)).success, true);
    assert.equal((await join(3)).error, 'LEAGUE_FULL');
  });
});
