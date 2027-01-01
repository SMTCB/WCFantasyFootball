#!/usr/bin/env node
/**
 * e2e-local.mjs — Tier 3 (Local Full-Stack E2E) local-run orchestrator.
 * See docs/testing/TESTING_STRATEGY.md.
 *
 * Bootstraps the local `npx supabase start` stack's schema the same way
 * scripts/rehearse-schema.sh already does for Tier 2 (and for the same
 * reason): a from-scratch replay of supabase/migrations/ is broken partway
 * through (migration 09 declares a uuid FK against players.id, which is
 * actually text — a real, uncaptured prod schema fix) and CLAUDE.md's
 * append-only migration rule means that can't just be patched. So instead
 * of `supabase db reset` (which replays migrations), this script:
 *
 *   1. loads supabase/schema.sql directly (the verified prod snapshot)
 *   2. loads supabase/seed.sql on top (synthetic multi-sport E2E dataset)
 *   3. reads the local stack's API URL + anon key
 *   4. execs `playwright test` on the specs of the asked part(s) with
 *      SUPABASE_URL/SUPABASE_ANON_KEY set from that for the Playwright/Node
 *      side (e2e/supabase-target.js), AND VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY
 *      set from the same creds for playwright.config.js's webServer, which
 *      runs `npm run build && npm run preview` — without the VITE_-prefixed
 *      vars explicitly set here, Vite falls back to whatever's in .env.local,
 *      which is the LIVE PRODUCTION project. Discovered and fixed 2026-08-27
 *      after a read-only prod check confirmed no writes had actually landed
 *      (RLS/FK/JWT-signature mismatches blocked every write attempt) — but
 *      the app itself was silently built against prod for every UI-driven
 *      spec until this fix.
 *
 * [db.migrations] and [db.seed] are both disabled in supabase/config.toml
 * for exactly this reason — this script is the one thing that loads schema
 * and seed data into the local stack now, not the Supabase CLI's own hooks.
 *
 * Usage:
 *   npx supabase start     # once, if the local stack isn't already up
 *   npm run test:e2e:local               # everything
 *   npm run test:e2e:local -- season     # one part: screens, journeys or season
 */

import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DB_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

function log(msg) {
  console.log(`[e2e-local] ${msg}`);
}

async function runSqlFile(client, path, label) {
  log(`Loading ${label} (${path})…`);
  const sql = readFileSync(path, 'utf8');
  await client.query(sql);
  log(`${label} loaded OK.`);
}

// Migrations newer than supabase/schema.sql's prod snapshot. Not a full replay (see the file
// header), so a new migration must be added here, or the browser tests run on an older database
// than the app's. Start the list again when the snapshot is regenerated.
const PENDING_MIGRATIONS = [
  // schema.sql is prod as of migration 311, minus these two older ones.
  '260_fix_paddock_playerbox_members_rls_recursion.sql',
  '281_clubhouse_archive.sql',
  // Everything after it, except 326: that one only schedules a job with a private key.
  // With these, functions, access rules, triggers and indexes equal prod's (checked 2026-12-26).
  '312_room_people_reactions_notices.sql',
  '313_live_league_table.sql',
  '314_wishlist_strip_owned_targets.sql',
  '316_set_lineup_deduction_fix.sql',
  '317_captain_bench_rule.sql',
  '318_player_boxes_member_read.sql',
  '319_football_league_access.sql',
  '320_football_bet_scoring_access.sql',
  '321_fix_delete_user_data.sql',
  '324_score_detector_joker_double.sql',
  '325_match_events_unique_all_rows.sql',
  '327_frontpage_recap_bets_sections.sql',
  '328_clean_up_my_test_run.sql',
  '329_private_lists_and_picks.sql',
  '330_picks_close_at_the_deadline.sql',
  '331_internal_functions_are_internal.sql',
  '332_own_team_follows_the_rules.sql',
  '333_the_team_that_played_is_the_one_scored.sql',
  '334_h2h_regen_keeps_decided_rounds.sql',
  '335_trades_hold_together_and_auctions_close.sql',
  '336_a_bet_offered_to_you_gives_a_notice.sql',
  '337_cancelled_league_bets.sql',
  '338_tennis_picks_lock_on_time.sql',
  '339_screens_update_by_themselves.sql',
  '340_league_size_limit.sql',
  '341_tennis_season_total.sql',
  '342_f1_season_bet_points.sql',
  '343_season_trophies_on.sql',
  '344_transfers_in_one_go.sql',
  '345_atp_finals_knockout_order.sql',
  '346_seasons_after_2026.sql',
  '347_ace_cards_on_joining.sql',
  '348_my_data_admin_alerts_seasons.sql',
  '349_owner_not_in_bet.sql',
  '350_tennis_calendar_2027.sql',
  '351_f1_season_2027.sql',
  '352_join_a_group_of_my_clubhouse.sql',
  '353_no_papers_nobody_can_open.sql',
  '354_fair_bets_between_friends.sql',
  '355_bet_in_one_tap.sql',
  '356_who_scores_most.sql',
  '357_clean_up_test_group_bets.sql',
  '358_one_tap_for_everybody.sql',
];

async function applyPendingMigrations(client) {
  for (const filename of PENDING_MIGRATIONS) {
    await runSqlFile(client, join(REPO_ROOT, 'supabase', 'migrations', filename), `supabase/migrations/${filename} (pending, not yet in schema.sql)`);
  }
}

async function bootstrapDb() {
  const client = new pg.Client({ connectionString: DB_URL });
  await client.connect();
  try {
    log('Resetting public schema…');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; GRANT ALL ON SCHEMA public TO postgres; GRANT ALL ON SCHEMA public TO public;');
    await runSqlFile(client, join(REPO_ROOT, 'supabase', 'schema.sql'), 'supabase/schema.sql');
    // schema.sql (a pg_dump) pins search_path to '' for the rest of the
    // session so its DDL resolves unambiguously — that empty search_path
    // otherwise leaks into seed.sql on this same connection and breaks
    // unqualified calls like gen_salt()/crypt() (pgcrypto lives in `extensions`).
    await client.query('SET search_path = public, extensions;');
    // Sign-in accounts live outside the public schema, so the reset above leaves them behind.
    await client.query("DELETE FROM auth.users WHERE email LIKE '%@clubhouse.test'");
    await applyPendingMigrations(client);
    await runSqlFile(client, join(REPO_ROOT, 'supabase', 'seed.sql'), 'supabase/seed.sql');
  } finally {
    await client.end();
  }
}

function ensureStackRunning() {
  log('Ensuring local Supabase stack is up (npx supabase start)…');
  const res = spawnSync('npx', ['supabase', 'start'], { cwd: REPO_ROOT, stdio: 'inherit', shell: true });
  if (res.status !== 0) {
    console.error('[e2e-local] `npx supabase start` failed — see output above.');
    process.exit(1);
  }
  dropIdleConnectionsInTime();
}

// The database's API closes a connection that was idle for 30 to 60 seconds; the gateway before it keeps using
// one for 60. A write sent in between gets a 502, which failed a run now and then. With 20 the gateway is first.
function dropIdleConnectionsInTime() {
  const gateway = execSync('docker ps -qf name=supabase_kong', { encoding: 'utf8' }).trim();
  execSync(`docker exec -e KONG_UPSTREAM_KEEPALIVE_IDLE_TIMEOUT=20 ${gateway} kong reload`, { stdio: 'inherit' });
}

function getStackCreds() {
  const out = execSync('npx supabase status -o json', { cwd: REPO_ROOT, encoding: 'utf8' });
  const jsonStart = out.indexOf('{');
  const status = JSON.parse(out.slice(jsonStart));
  return { url: status.API_URL, anonKey: status.ANON_KEY, serviceRoleKey: status.SERVICE_ROLE_KEY };
}

// Separate parts, so CI can run them side by side on a database each.
//   screens:  platform*.spec.js, every screen in demo mode. Reads only, so its tests can overlap.
//   journeys: the other specs in e2e/.
//   season:   e2e/season, whole rounds played by the TEST_ people with real sign-in.
const PARTS = {
  screens: { files: (f) => f.startsWith('platform'), flags: ['--fully-parallel', '--workers=3'] },
  journeys: { files: (f) => !f.startsWith('platform'), flags: [] },
  season: { config: 'playwright.season.config.js', people: true },
};

// Makes the TEST_ accounts and their league, as a person would with the same script, and returns
// their password. Each run makes a new one.
function makeTestPeople({ url, anonKey, serviceRoleKey }) {
  const out = execSync('node scripts/test-league.mjs setup --tournament 426 --yes', {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    env: { ...process.env, SUPABASE_URL: url, SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey },
  });
  return out.match(/Password for all three: (\S+)/)[1];
}

function runPlaywright(part, { url, anonKey, serviceRoleKey }) {
  const { files, flags, config, people } = PARTS[part];
  const args = config ? ['--config', config]
    : [...flags, ...readdirSync(join(REPO_ROOT, 'e2e')).filter((f) => f.endsWith('.spec.js') && files(f)).map((f) => `e2e/${f}`)];
  const password = people ? makeTestPeople({ url, anonKey, serviceRoleKey }) : undefined;
  log(`Running Playwright against the local stack (${part})…`);
  const res = spawnSync(
    'npx',
    ['playwright', 'test', ...args],
    {
      cwd: REPO_ROOT,
      stdio: 'inherit',
      shell: true,
      env: {
        ...process.env,
        SUPABASE_URL: url,
        SUPABASE_ANON_KEY: anonKey,
        // Local stack's service-role key — the F1/tennis specs use it (when
        // present) to reset rows that RLS/table policy restrict to
        // admin/service-role writes (e.g. trophy_ledger has no
        // client-writable policy at all) so cross-project (desktop-chrome →
        // mobile-chrome) reruns of the same admin-scoring/roster specs
        // against this one shared local DB stay idempotent. The draft specs stop without it.
        E2E_LOCAL_SERVICE_ROLE_KEY: serviceRoleKey,
        // Must override any VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY already
        // present (e.g. from .env.local, which points at production) —
        // playwright.config.js's webServer spawns `npm run build`, and Vite
        // only prefers .env.local over ambient process.env, not the reverse.
        VITE_SUPABASE_URL: url,
        VITE_SUPABASE_ANON_KEY: anonKey,
        ...(password && { TEST_PEOPLE_PASSWORD: password }),
      },
    }
  );
  return res.status ?? 1;
}

// The service that sends live updates keeps the old tables in mind when the schema is rebuilt under
// it, and then sends nothing any more.
function restartLiveUpdates() {
  const docker = (...args) => spawnSync('docker', args, { encoding: 'utf8' }).stdout?.trim() ?? '';
  const id = docker('ps', '-q', '--filter', 'name=supabase_realtime');
  if (!id) return;
  docker('restart', id);
  for (let i = 0; i < 60 && docker('inspect', '-f', '{{.State.Health.Status}}', id) !== 'healthy'; i++) spawnSync('sleep', ['0.5']);
}

async function main() {
  const asked = process.argv.slice(2);
  const parts = asked.length ? asked : Object.keys(PARTS);
  const unknown = parts.filter((p) => !Object.hasOwn(PARTS, p));
  if (unknown.length) throw new Error(`Unknown part: ${unknown.join(', ')}. Use ${Object.keys(PARTS).join(' or ')}.`);
  ensureStackRunning();
  const creds = getStackCreds();
  // A fresh database each time: a season plays matches the other parts do not expect.
  let failed = 0;
  for (const part of parts) {
    await bootstrapDb();
    restartLiveUpdates();
    failed = Math.max(failed, runPlaywright(part, creds));
  }
  process.exitCode = failed;
}

main().catch((err) => {
  console.error('[e2e-local] FATAL:', err);
  process.exit(1);
});
