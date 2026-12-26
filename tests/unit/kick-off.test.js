/** A match starts at its kick-off time, without waiting for the data feed (the job from migration 122, every 2 minutes). */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne } from './helpers.js';

const JOB = readFileSync('supabase/migrations/122_session78_live_timing_and_cup_seed.sql', 'utf8')
  .match(/'flip-fixtures-live',\s*'[^']+',\s*\$\$([\s\S]*?)\$\$/)[1];
const TEAM = 'cccccccc-0000-4000-c000-000000000001'; // seed.sql

describe('kick-off', () => {
  let match;

  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    match = await queryOne(`SELECT f.id, f.matchday_id FROM fixtures f JOIN squads s USING (matchday_id) WHERE s.id = $1 LIMIT 1`, [TEAM]);
  });
  afterEach(async () => { await rollbackTx(); });

  async function statusAfterJob(kickOff, status = 'scheduled') {
    await query(`UPDATE fixtures SET status = $1, kickoff_at = now() + $2::interval WHERE id = $3`, [status, kickOff, match.id]);
    await query(JOB);
    return (await queryOne('SELECT status FROM fixtures WHERE id = $1', [match.id])).status;
  }

  it('a match is live from its kick-off time, not before', async () => {
    assert.equal(await statusAfterJob('1 minute'), 'scheduled');
    assert.equal(await statusAfterJob('-1 minute'), 'live');
  });

  it('a finished match, or one that never got a result, does not come back', async () => {
    assert.equal(await statusAfterJob('-2 hours', 'finished'), 'finished');
    assert.equal(await statusAfterJob('-5 hours'), 'scheduled');
  });

  it('the teams are written down at the first kick-off of the round', async () => {
    const copies = async () => (await queryOne('SELECT count(*)::int AS n FROM squad_matchday_snapshots WHERE squad_id = $1 AND matchday_id = $2', [TEAM, match.matchday_id])).n;
    await query('DELETE FROM squad_matchday_snapshots WHERE squad_id = $1', [TEAM]);
    await statusAfterJob('1 minute');
    assert.equal(await copies(), 0);
    await statusAfterJob('-1 minute');
    assert.equal(await copies(), 1);
  });
});
