/**
 * Is this change ready to be sent? One command, for the person or AI who made it and for GitHub.
 *
 *   npm run ready              makes the generated pages again, then checks
 *   npm run ready -- --check   only checks (the Blueprint job in ci.yml)
 *   --base <ref>               compare with this instead of origin/main
 *   --hook                     asked by Claude Code before a command: only looks at `git push`
 *
 * See docs/playbook/CHANGE.md.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { appWithoutTest, brokenLinks, leagueBetsTouched, migrationsLeftOut, notInTheMap, sendsToGitHub } from './lib/readiness.mjs';

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1e8 });

if (has('--hook')) {
  const command = JSON.parse(readFileSync(0, 'utf8') || '{}').tool_input?.command ?? '';
  if (!sendsToGitHub(command) || /--delete\b/.test(command)) process.exit(0);
}
const only = has('--check') || has('--hook');
const problems = [];

// The pages made from something else. Made again here, so they are only ever out of date in a check.
const MADE = ['docs/architecture/CODE_MAP.md', 'docs/architecture/BLUEPRINT.html', 'BACKLOG.html', 'DOCS_MAP.html'];
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
const makers = [
  ['node', 'scripts/generate-code-map.mjs'],
  ['node', 'scripts/generate-blueprint.mjs'],
  [python, 'scripts/generate_backlog_html.py'],
  [python, 'scripts/generate_docs_map_html.py'],
];
const before = MADE.map((f) => readFileSync(f, 'utf8'));
for (const [program, script] of makers) {
  if (!program) { problems.push(`Python is needed for ${script}.`); continue; }
  const run = spawnSync(program, [script], { encoding: 'utf8' });
  const said = `${run.stdout}${run.stderr}`;
  const wrong = said.split('\n').filter((l) => /^\s*✗/.test(l)).map((l) => l.replace(/^\s*✗\s*/, ''));
  if (run.status !== 0 && !wrong.length) wrong.push(`${script} failed: ${said.match(/^\w*Error: .*/m)?.[0] ?? said.trim().split('\n').pop()}`);
  problems.push(...wrong);
}
MADE.forEach((f, i) => {
  if (readFileSync(f, 'utf8') === before[i]) return;
  if (only) { writeFileSync(f, before[i]); problems.push(`${f} is out of date. Run npm run ready and commit the result.`); }
  else console.log(`Made again: ${f}`);
});

const files = git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter((f) => f && existsSync(f));
problems.push(...notInTheMap(files, readFileSync('DOCS_MAP.md', 'utf8')));
for (const f of files.filter((f) => f.endsWith('.md') && !/^docs\/archive\/|node_modules|^(ios|android)\//.test(f))) {
  const text = readFileSync(f, 'utf8');
  problems.push(...brokenLinks(f, text, existsSync));
  if (f.startsWith('docs/') && !/Last Updated/.test(text)) problems.push(`${f} has no "Last Updated" line.`);
}

// What this change does, compared with what it goes into.
const base = has('--base') ? args[args.indexOf('--base') + 1] : 'origin/main';
let start = null;
try { start = git('merge-base', base, 'HEAD').trim(); } catch { console.log(`Cannot compare with ${base}: the change itself is not checked.`); }
if (start) {
  const untracked = git('ls-files', '-o', '--exclude-standard', '-z').split('\0').filter(Boolean);
  const list = (...a) => git('diff', '--name-only', '-z', ...a, start).split('\0').filter(Boolean);
  const added = [...list('--diff-filter=A'), ...untracked];
  problems.push(...migrationsLeftOut(added, readFileSync('scripts/e2e-local.mjs', 'utf8'), readFileSync('docs/architecture/MIGRATION_LOG.md', 'utf8')));
  const changed = [...list(), ...untracked];
  const messages = git('log', '--format=%B', `${start}..HEAD`);
  problems.push(...appWithoutTest(changed, messages));
  // The blueprint from before this change: taking a file off its list must not open the lock.
  const league = JSON.parse(git('show', `${start}:docs/blueprint/blueprint.json`)).features.find((f) => f.id === 'leaguebets');
  problems.push(...leagueBetsTouched(changed, league, (f) => (existsSync(f) ? readFileSync(f, 'utf8') : ''), messages));
}

if (problems.length) {
  console.error(`Not ready:\n${[...new Set(problems)].map((p) => `  ✗ ${p}`).join('\n')}\nWhat to do: docs/playbook/CHANGE.md`);
  process.exit(has('--hook') ? 2 : 1);
}
console.log('Ready: pages, documents, migrations and tests moved along.');
