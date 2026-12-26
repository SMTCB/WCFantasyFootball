/**
 * Functions only the server may call (migration 331).
 *
 * They run with the owner's rights and believe their arguments, so a person,
 * signed in or not, must never reach them. This reads the permissions; the calls
 * themselves are tried in e2e/season/free-coins.spec.js. (Trying one here, as an
 * administrator posing as a visitor, crashes the local database image.)
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getClient, closeClient, beginTx, rollbackTx, query } from './helpers.js';

const MIGRATION = readFileSync('supabase/migrations/331_internal_functions_are_internal.sql', 'utf8');
const CLOSED = [...MIGRATION.split('p.proname IN (')[1].split('\n       )')[0].matchAll(/'([a-z_]+)'/g)].map(m => m[1]);

// The first two only read. The third recounts points, and refuses visitors itself in
// production; schema.sql still has the older version.
const OPEN_ON_PURPOSE = ['get_league_stats', 'get_paddock_leaderboard', 'aggregate_league_member_points'];

describe('functions only the server may call', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => { await beginTx(); await query(MIGRATION); });
  afterEach(async () => { await rollbackTx(); });

  it('no person can call one, the server still can', async () => {
    const rows = await query(`
      SELECT p.oid::regprocedure::text AS name,
             has_function_privilege('anon', p.oid, 'execute') AS visitor,
             has_function_privilege('authenticated', p.oid, 'execute') AS member,
             has_function_privilege('service_role', p.oid, 'execute') AS server
        FROM pg_proc p
       WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($1)`, [CLOSED]);
    assert.ok(rows.length >= 25, `only ${rows.length} of the functions exist here`);
    assert.deepEqual(rows.filter(r => r.visitor || r.member || !r.server).map(r => r.name), []);
  });

  // Catches the next one: a new function, or an old one recreated, starts open.
  it('no other function that changes data is open to visitors without asking who they are', async () => {
    const rows = await query(`
      SELECT p.proname AS name
        FROM pg_proc p
       WHERE p.pronamespace = 'public'::regnamespace
         AND p.prosecdef AND p.provolatile = 'v'
         AND p.prorettype <> 'trigger'::regtype
         AND has_function_privilege('anon', p.oid, 'execute')
         AND p.prosrc !~* 'auth\\.uid|auth\\.role|current_setting|resolve_bet\\(p_instance_id'`);
    assert.deepEqual([...new Set(rows.map(r => r.name))].filter(n => !OPEN_ON_PURPOSE.includes(n)).sort(), []);
  });
});
