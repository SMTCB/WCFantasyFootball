/**
 * Did a step on the live database leave the leagues alone? Only reads, and keeps no personal data.
 *
 *   node scripts/league-guard.mjs save      right before the step
 *   node scripts/league-guard.mjs compare   right after it
 *
 * See "The leagues stay as they are" in docs/playbook/SERVER.md.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DATA, differences, JOBS, PARTS } from './lib/league-guard.mjs';

const PROJECT = 'sssmvihxtqtohisghjet';
const FILE = 'backups/league-guard.json'; // never committed

function read(sql) {
  const { stdout, stderr } = spawnSync('npx', ['supabase', 'db', 'query', `--remote=${PROJECT}`, '--read-only', '-o', 'json', sql], { encoding: 'utf8', maxBuffer: 1e8 });
  let rows = null;
  try { rows = JSON.parse(stdout).rows; } catch { /* said below */ }
  if (!rows?.length) { console.error(`The live database gave no answer, so nothing was checked.\n${stdout}${stderr}`); process.exit(2); }
  return rows;
}
const now = () => [PARTS, JOBS, DATA].flatMap(read);

const [what] = process.argv.slice(2);
if (what === 'save') {
  const parts = now();
  mkdirSync('backups', { recursive: true });
  writeFileSync(FILE, JSON.stringify({ at: new Date().toISOString(), parts }));
  console.log(`Saved ${parts.length} parts of the live database in ${FILE}.`);
} else if (what === 'compare') {
  const before = JSON.parse(readFileSync(FILE, 'utf8'));
  const { broken, people, bets } = differences(before.parts, now(), JSON.parse(readFileSync('docs/blueprint/blueprint.json', 'utf8')).features);
  const say = (title, list) => console.log(`${title}: ${list.length || 'none'}${list.map((l) => `\n  ${l}`).join('')}`);
  console.log(`Compared with ${before.at}, ${before.parts.length} parts.`);
  say('Changed in the bets between friends, as meant', bets);
  say('Changed data of people in leagues (somebody may have played: look)', people);
  say('CHANGED OUTSIDE THE BETS BETWEEN FRIENDS', broken);
  process.exit(broken.length ? 1 : 0);
} else {
  console.error('Say save or compare.');
  process.exit(2);
}
