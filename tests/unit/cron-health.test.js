/**
 * Which timed jobs keep failing: get_cron_failure_streaks (migrations 223 and 297), read every hour
 * by check-cron-health. Plain Postgres has no pg_cron, so its two tables are made up here.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, query } from './helpers.js';

// Runs of one job, newest last, one a minute: 's' went well, 'f' failed
const job = async (name, runs, active = true) => {
  const [{ jobid }] = await query('INSERT INTO cron.job (jobname, active) VALUES ($1, $2) RETURNING jobid', [name, active]);
  for (const [i, run] of [...runs].entries()) {
    await query(`INSERT INTO cron.job_run_details (jobid, status, start_time, return_message)
                 VALUES ($1, $2, now() - ($3 || ' minutes')::interval, $4)`,
    [jobid, run === 'f' ? 'failed' : 'succeeded', runs.length - i, `run ${i + 1}`]);
  }
};
const streaks = async (...args) =>
  (await query(`SELECT * FROM get_cron_failure_streaks(${args.join()})`)).map((r) => [r.jobname, r.consecutive_failures, r.last_message]);

describe('get_cron_failure_streaks', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query(`CREATE SCHEMA cron;
      CREATE TABLE cron.job (jobid bigserial, jobname text, active boolean);
      CREATE TABLE cron.job_run_details (runid bigserial, jobid bigint, status text, start_time timestamptz, return_message text)`);
  });
  afterEach(async () => { await rollbackTx(); });

  it('finds a job that failed three times in a row, not one that recovered or failed twice', async () => {
    await job('broken', 'sfff');
    await job('recovered', 'ffffs');
    await job('twice', 'sff');
    await job('fine', 'ssss');
    assert.deepEqual(await streaks(), [['broken', 3, 'run 4']]);
    assert.deepEqual(await streaks(2), [['broken', 3, 'run 4'], ['twice', 2, 'run 3']]);
  });

  it('finds a job that never worked, and leaves out one that is switched off', async () => {
    await job('never', 'ffff');
    await job('off', 'ffff', false);
    await job('new', '');
    assert.deepEqual(await streaks(), [['never', 4, 'run 4']]);
  });
});
