/**
 * What the app admin is told: get_admin_alerts (migration 348, OPS-SENTRY)
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, query, as } from './helpers.js';
import { USER_A, COMMISSIONER } from './account-data.js';

const error = (fn, severity, message, context, ago) => query(
  `INSERT INTO edge_function_errors (function, severity, message, context, created_at)
   VALUES ($1, $2, $3, $4, now() - $5::interval)`, [fn, severity, message, context, ago]);
const alerts = async (person) => (await as(person, 'SELECT message FROM get_admin_alerts()')).map((r) => r.message);

describe('get_admin_alerts', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query('DELETE FROM edge_function_errors');
    await query('UPDATE users SET is_admin = (id = $1)', [COMMISSIONER]);
  });
  afterEach(async () => { await rollbackTx(); });

  it('tells the app admin about a job that keeps failing, with the latest count, until it is over', async () => {
    await error('check-cron-health', 'critical', 'Cron job "a" has failed 3 times in a row', { jobname: 'a' }, '7 hours');
    await error('check-cron-health', 'critical', 'Cron job "a" has failed 9 times in a row', { jobname: 'a' }, '1 hour');
    await error('check-cron-health', 'critical', 'Cron job "b" has failed 4 times in a row', { jobname: 'b' }, '9 hours');
    assert.deepEqual(await alerts(COMMISSIONER), ['Cron job "a" has failed 9 times in a row']);
  });

  it('tells about a server function that fails run after run, not about a single mistake', async () => {
    for (const ago of ['5 minutes', '65 minutes', '125 minutes']) await error('sync-fixtures', 'error', 'HTTP 500', {}, ago);
    for (const ago of ['5 minutes', '6 minutes', '7 minutes', '8 minutes']) await error('process-transfer', 'error', 'Buy failed', {}, ago);
    for (const ago of ['5 minutes', '65 minutes', '125 minutes']) await error('sync-players', 'warning', 'slow', {}, ago);
    for (const ago of ['4 hours', '5 hours', '6 hours']) await error('ingest-match-events', 'error', 'over by now', {}, ago);
    const told = await alerts(COMMISSIONER);
    assert.deepEqual(told, ['"sync-fixtures" keeps failing on the server']);
  });

  it('passes on what a function says needs a person, once, for a week', async () => {
    await error('sync-fixtures', 'warning', 'A new season', { tell_admin: true }, '6 days');
    await error('sync-fixtures', 'warning', 'A new season', { tell_admin: true }, '1 day');
    await error('sync-fixtures', 'warning', 'An old season', { tell_admin: true }, '8 days');
    assert.deepEqual(await alerts(COMMISSIONER), ['A new season']);
  });

  it('tells nobody else', async () => {
    await error('check-cron-health', 'critical', 'Cron job "a" has failed 3 times in a row', { jobname: 'a' }, '1 hour');
    assert.deepEqual(await alerts(USER_A), []);
    await assert.rejects(alerts(null), /permission denied/);
  });
});
