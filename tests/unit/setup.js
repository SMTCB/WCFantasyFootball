/**
 * Loads an empty Postgres with production's database functions and rules, plus the test data.
 * GitHub's Unit Tests job uses it too.
 *
 *   node tests/unit/setup.js          # everything
 *   node tests/unit/setup.js --seed   # the test data only
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const DB_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/postgres';

function load(file, { strict }) {
  const { status, stderr } = spawnSync('psql', [DB_URL, '-q', '-o', '/dev/null', '-v', `ON_ERROR_STOP=${strict ? 1 : 0}`, '-f', file], { encoding: 'utf8' });
  const errors = (stderr ?? 'psql could not start').split('\n').filter(line => line.includes('ERROR'));
  if (status !== 0) {
    console.error(`❌  ${file} did not load\n${errors.join('\n') || stderr}`);
    process.exit(1);
  }
  console.log(`✅  ${file}${errors.length ? ` (${errors.length} statements need Supabase itself and were skipped)` : ''}`);
}

if (!process.argv.includes('--seed')) {
  load('tests/unit/bootstrap.sql', { strict: false });
  load('supabase/schema.sql', { strict: false }); // plain Postgres has no pg_cron, vault or realtime
  // The snapshot predates these. The list lives in the browser tests' script, which would run if imported.
  const list = readFileSync('scripts/e2e-local.mjs', 'utf8').split('const PENDING_MIGRATIONS = [')[1].split('\n];')[0];
  for (const [, name] of list.matchAll(/^ *'([^']+\.sql)'/gm)) load(`supabase/migrations/${name}`, { strict: true });
}
load('tests/unit/seed.sql', { strict: true });
