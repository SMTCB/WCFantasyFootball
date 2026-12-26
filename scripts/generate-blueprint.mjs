#!/usr/bin/env node
/**
 * Writes docs/architecture/BLUEPRINT.html, the page to explore the app: features,
 * what each promises, the test behind each promise, rules, timed jobs and code.
 * People keep docs/blueprint/blueprint.json; everything else is read from the code.
 * Run: npm run map
 *   --check             write nothing; fail if the blueprint is wrong or the page is out of date
 *   --impact <commit>   also write what changed since that commit touches, to impact.md
 *
 * It reads text, not types: a table or function name built at run time is not seen.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { impact } from './lib/blueprint-impact.mjs';
import { keeper, names, testFile } from './lib/blueprint-tests.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const at = (...p) => join(ROOT, ...p);
const read = (p) => readFileSync(p, 'utf8');
const walk = (dir) => readdirSync(dir).sort().flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const matches = (text, re) => [...text.matchAll(re)];
const plan = JSON.parse(read(at('docs/blueprint/blueprint.json')));
const { jobs, readOn } = JSON.parse(read(at('docs/blueprint/jobs.json')));
const problems = [];

// ── The database: the snapshot plus every migration it does not hold ─────────
// After dumping a new supabase/schema.sql, update these (scripts/e2e-local.mjs has the same list).
const SNAPSHOT_COVERS = 311;
const SNAPSHOT_MISSES = [260, 281];
const number = (f) => parseInt(f, 10);
const sql = [read(at('supabase/schema.sql')), ...readdirSync(at('supabase/migrations'))
  .filter((f) => f.endsWith('.sql') && (number(f) > SNAPSHOT_COVERS || SNAPSHOT_MISSES.includes(number(f)))).sort((a, b) => number(a) - number(b))
  .map((f) => read(at('supabase/migrations', f)))].join('\n').replace(/^\s*--.*$/gm, '');
const NAME = '"?(?:public"?\\.)?"?(\\w+)"?';

const items = new Map(); // key → { kind, name, path?, lines?, about? }
const links = new Map(); // "from|to" → 'uses' | 'reads' | 'writes' | 'runs'
const put = (key, item) => items.set(key, item);
const link = (from, to, how) => {
  if (from === to || !items.has(to)) return;
  const id = `${from}|${to}`;
  if (links.get(id) !== 'writes') links.set(id, how);
};

for (const [, name] of matches(sql, new RegExp(`CREATE TABLE (?:IF NOT EXISTS )?${NAME}\\s*\\(`, 'g'))) {
  put(`table:${name}`, { kind: 'table', name });
}
const bodies = new Map();
for (const m of matches(sql, new RegExp(`CREATE (?:OR REPLACE )?FUNCTION ${NAME}\\s*\\(([\\s\\S]*?)\\)\\s*RETURNS[\\s\\S]*?AS (\\$\\w*\\$)([\\s\\S]*?)\\3`, 'gi'))) {
  bodies.set(m[1], m[4].replace(/--.*$/gm, ''));
  put(`db:${m[1]}`, { kind: 'db', name: m[1] });
}
for (const [, kind, name] of matches(sql, new RegExp(`COMMENT ON (TABLE|FUNCTION) ${NAME}`, 'g'))) {
  const text = sql.slice(sql.indexOf(`COMMENT ON ${kind}`, 0)).match(new RegExp(`COMMENT ON ${kind} "?(?:public"?\\.)?"?${name}"?[^']*IS '((?:[^']|'')*)'`))?.[1];
  const item = items.get(`${kind === 'TABLE' ? 'table' : 'db'}:${name}`);
  if (item && text) item.about = text.replace(/''/g, "'");
}

// ── App files and programs ───────────────────────────────────────────────────
const isCode = (f) => /\.(jsx?|ts)$/.test(f);
const files = [...walk(at('src')), ...walk(at('supabase/functions'))].filter(isCode);
const rel = (f) => relative(ROOT, f).replaceAll('\\', '/');
const program = (f) => rel(f).match(/^supabase\/functions\/(?!_)([^/]+)\/index\./)?.[1];
const fileKey = (f) => (program(f) ? `program:${program(f)}` : `file:${rel(f)}`);
/** The opening comment of a file, without lines that only decorate. */
function opening(text, name) {
  const top = text.match(/^\s*(?:\/\*\*?([\s\S]*?)\*\/|((?:\s*\/\/.*\n)+))/);
  const words = (top?.[1] ?? top?.[2] ?? '').split('\n').map((l) => l.replace(/^[\s/*]*/, '').trim())
    .filter((l) => l && !/^[─═=-]{3,}|eslint|^@/.test(l)).join(' ').replace(new RegExp(`^(?:Edge Function:\\s*)?${name}(?:\\.jsx?)?\\s*[—:–-]*\\s*`), '');
  return words.length > 260 ? `${words.slice(0, 257).replace(/\s\S*$/, '')}…` : words;
}
for (const f of files) {
  const text = read(f);
  const name = program(f) ?? basename(f).replace(/\.\w+$/, '');
  const kind = program(f) ? 'program' : /^src\/screens\/(?!devkit)/.test(rel(f)) && /Screen\.jsx$/.test(f) ? 'screen' : 'file';
  put(fileKey(f), { kind, name, path: rel(f), lines: text.split('\n').length, about: plan.programs[name] ?? opening(text, name) });
}
Object.keys(plan.programs).filter((p) => !items.has(`program:${p}`)).forEach((p) => problems.push(`programs: "${p}" does not exist`));
[...items.values()].filter((i) => i.kind === 'program' && !plan.programs[i.name]).forEach((i) => problems.push(`programs: "${i.name}" has no plain description`));

function resolveImport(from, spec) {
  const base = resolve(dirname(from), spec);
  return [base, `${base}.jsx`, `${base}.js`, `${base}.ts`, `${base}/index.jsx`, `${base}/index.js`].find((p) => isCode(p) && existsSync(p));
}
const WRITES = /^[^;]{0,60}?\.\s*(?:insert|update|upsert|delete)\(/;
for (const f of files) {
  const key = fileKey(f);
  const text = read(f).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  for (const [, spec] of matches(text, /(?:from\s+|import\s*\(\s*|import\s+)['"](\.[^'"]+)['"]/g)) {
    const target = resolveImport(f, spec);
    if (target) link(key, fileKey(target), 'uses');
  }
  for (const m of matches(text, /\.from\(\s*['"]([a-z0-9_]+)['"]\s*\)/g)) {
    link(key, `table:${m[1]}`, WRITES.test(text.slice(m.index + m[0].length)) ? 'writes' : 'reads');
  }
  for (const [, name] of matches(text, /\.rpc\(\s*['"]([a-z0-9_]+)['"]/g)) link(key, `db:${name}`, 'uses');
  for (const [, name] of matches(text, /(?:functions\.invoke\(\s*['"`]|FUNCTIONS_BASE\}\/|functions\/v1\/)([a-z0-9-]+)/g)) link(key, `program:${name}`, 'uses');
}
for (const [name, body] of bodies) {
  const words = new Set(body.match(/\w+/g) ?? []);
  for (const { kind, name: other } of [...items.values()]) {
    // A column can carry a table's name (squads.players), so ask for FROM, JOIN, INTO or UPDATE before it.
    if (kind === 'table' && words.has(other) && new RegExp(`(?:FROM|JOIN|INTO|UPDATE)\\s+(?:ONLY\\s+)?"?(?:public"?\\.)?"?${other}\\b`, 'i').test(body)) {
      link(`db:${name}`, `table:${other}`, new RegExp(`(?:INSERT INTO|UPDATE|DELETE FROM)\\s+(?:ONLY\\s+)?"?(?:public"?\\.)?"?${other}\\b`, 'i').test(body) ? 'writes' : 'reads');
    }
    if (kind === 'db' && words.has(other) && new RegExp(`\\b${other}"?\\s*\\(`).test(body)) link(`db:${name}`, `db:${other}`, 'uses');
  }
}
for (const [, table, name] of matches(sql, new RegExp(`CREATE (?:OR REPLACE )?(?:CONSTRAINT )?TRIGGER[^;]*?\\sON ${NAME}[^;]*?EXECUTE (?:FUNCTION|PROCEDURE) ${NAME}`, 'g'))) {
  if (items.has(`table:${table}`)) link(`table:${table}`, `db:${name}`, 'runs');
}
for (const job of jobs) {
  const key = `job:${job.name}`;
  put(key, { kind: 'job', name: job.name, schedule: job.schedule, active: job.active });
  if (job.program) link(key, `program:${job.program}`, 'runs');
  for (const [, name] of matches(job.sql ?? '', /(\w+)\s*\(/g)) link(key, `db:${name}`, 'runs');
  for (const [, name] of matches(job.sql ?? '', /cron_sync_active_tournaments\('([\w-]+)'/g)) link(key, `program:${name}`, 'runs');
  for (const [, name] of matches(job.sql ?? '', /(?:UPDATE|DELETE FROM)\s+(\w+)/g)) link(key, `table:${name}`, 'writes');
}

// ── Tests ────────────────────────────────────────────────────────────────────
const tests = [];
const LEVEL = (path) => (/^e2e\/(live|season)\//.test(path) ? 'played' : /^e2e\//.test(path) ? 'screen' : 'code');
for (const f of [...walk(at('tests')), ...walk(at('e2e'))].filter((p) => /\.(test|spec)\.jsx?$/.test(p)).sort()) {
  const path = rel(f);
  for (const m of matches(read(f), /^[ \t]*(?:test|it)\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/gm)) {
    tests.push({ file: testFile(path), path, title: m[2].replace(/\\(.)/g, '$1'), level: LEVEL(path) });
  }
}
const findTest = (ref, where) => {
  const found = ref.includes(': ') ? tests.findIndex((t) => names(ref, t.file, t.title)) : -1;
  if (found < 0) problems.push(`${where}: no test "${ref}"`);
  return found;
};

// ── Who owns what: the most exact name wins ──────────────────────────────────
const shortPath = (i) => i.path?.replace(/^src\/|^supabase\/functions\//, '').replace(/\.\w+$/, '');
/** A program's helper files belong wherever the program belongs. */
const partOfProgram = (i) => i.kind === 'file' && i.path.match(/^supabase\/functions\/(?!_)([^/]+)\//)?.[1];
const LISTS = { code: ['file', 'screen'], programs: ['program'], db: ['db'], tables: ['table'], jobs: ['job'] };
for (const [list, kinds] of Object.entries(LISTS)) {
  const claims = plan.features.flatMap((f) => (f[list] ?? []).map((pattern) => ({ feature: f.id, pattern, used: false, re: new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('\\*', '.*')}$`) })));
  for (const item of [...items.values()].filter((i) => kinds.includes(i.kind))) {
    if (partOfProgram(item)) continue;
    const name = list === 'code' ? shortPath(item) : item.name;
    const fits = claims.filter((c) => c.re.test(name)).sort((a, b) => (a.pattern.includes('*') - b.pattern.includes('*')) || b.pattern.length - a.pattern.length);
    fits.forEach((c) => { c.used = true; });
    if (!fits.length) problems.push(`no feature owns ${list}: ${name}`);
    else if (fits[1] && fits[1].feature !== fits[0].feature && fits[1].pattern === fits[0].pattern) problems.push(`two features own ${list}: ${name}`);
    item.feature = fits[0]?.feature;
  }
  claims.filter((c) => !c.used).forEach((c) => problems.push(`${c.feature}: ${list} "${c.pattern}" matches nothing`));
}

for (const item of items.values()) {
  if (partOfProgram(item)) item.feature = items.get(`program:${partOfProgram(item)}`)?.feature;
}

// ── Promises, rules and connections ──────────────────────────────────────────
const openItems = new Map(matches(read(at('BACKLOG.md')), /^\| ([A-Z0-9]+[A-Za-z0-9-]*-[0-9A-Za-z]+) \|([^|]*)\|/gm)
  .map(([, id, text]) => [id, (text.match(/\*\*\s*\[[^\]]+\]\s*([^*]+)\*\*/)?.[1] ?? text).trim()]));
const ids = new Set(plan.features.map((f) => f.id));
const named = (name) => [...items].find(([, i]) => i.name === name || shortPath(i) === name)?.[0];
const RANK = { played: 3, screen: 2, code: 1 };
const features = plan.features.map((f) => ({
  id: f.id, name: f.name, group: f.group, importance: f.importance, what: f.what, ifBreaks: f.ifBreaks, docs: f.docs,
  promises: f.promises.map((p) => {
    const found = p.tests.map((t) => findTest(t, f.id)).filter((t) => t >= 0);
    if (p.issue && !openItems.has(p.issue)) problems.push(`${f.id}: ${p.issue} is no longer open in BACKLOG.md; does "${p.text}" hold now?`);
    const best = found.map((t) => tests[t].level).sort((a, b) => RANK[b] - RANK[a])[0];
    return { text: p.text, tests: found, issue: p.issue, about: openItems.get(p.issue), proof: openItems.has(p.issue) ? 'problem' : best === 'played' ? 'played' : best ? 'checked' : 'none' };
  }),
  rules: f.rules.map((r) => ({
    text: r.text,
    where: r.where.map((w) => named(w) ?? (problems.push(`${f.id}: rule points at "${w}", which does not exist`), null)).filter(Boolean),
  })),
  affects: f.affects.map((a) => (ids.has(a.to) ? a : (problems.push(`${f.id}: affects unknown "${a.to}"`), null))).filter(Boolean),
}));
(plan.weakTests ?? []).forEach((w) => findTest(w.test, 'weakTests'));

// Every test belongs to a feature: the one that looks after it, and those whose promise it proves.
const usedRefs = new Set();
tests.forEach((t, i) => {
  const mine = keeper(plan.features, t.file, t.title);
  if (mine) usedRefs.add(`${mine.id} ${mine.ref}`);
  else problems.push(`no feature owns the test "${t.file}: ${t.title}"`);
  t.features = [...new Set([mine?.id, ...features.filter((f) => f.promises.some((p) => p.tests.includes(i))).map((f) => f.id)].filter(Boolean))];
});
plan.features.forEach((f) => (f.tests ?? []).filter((ref) => !usedRefs.has(`${f.id} ${ref}`)).forEach((ref) => problems.push(`${f.id}: tests "${ref}" matches nothing`)));

const checking = process.argv.includes('--check');
const keys = [...items.keys()];
const index = new Map(keys.map((k, i) => [k, i]));
const HOW = ['uses', 'reads', 'writes', 'runs'];
const data = {
  madeOn: new Date().toISOString().slice(0, 10), jobsReadOn: readOn, groups: plan.groups,
  features: features.map((f) => ({ ...f, rules: f.rules.map((r) => ({ ...r, where: r.where.map((k) => index.get(k)) })) })),
  items: keys.map((key) => ({ ...items.get(key), about: items.get(key).about || undefined })),
  links: [...links].flatMap(([id, how]) => { const [a, b] = id.split('|'); return [index.get(a), index.get(b), HOW.indexOf(how)]; }),
  tests, weak: plan.weakTests ?? [],
};
const json = JSON.stringify(data).replaceAll('<', '\\u003c');
if (/eyJ[A-Za-z0-9_-]{20}|sb_secret|service_role["']?\s*[:=]/.test(json)) throw new Error('The page would contain a key. Nothing was written.');
const page = read(at('docs/blueprint/page.html')).replace('"__DATA__"', () => json);
const PAGE = at('docs/architecture/BLUEPRINT.html');
const undated = (text) => text.replace(/"madeOn":"[\d-]+"/, '');
if (checking && undated(read(PAGE)) !== undated(page)) problems.push('docs/architecture/BLUEPRINT.html is out of date: run "npm run map" and commit the result');

console.log(`Blueprint: ${features.length} features, ${features.flatMap((f) => f.promises).length} promises, ${items.size} parts, ${links.size} links, ${tests.length} tests.`);
problems.forEach((p) => console.error(`  ✗ ${p}`));
if (problems.length) process.exitCode = 1;

if (!checking) {
  writeFileSync(PAGE, page);
  console.log(`Wrote docs/architecture/BLUEPRINT.html (${Math.round(json.length / 1024)} KB of data)`);
}

const since = process.argv[process.argv.indexOf('--impact') + 1];
if (process.argv.includes('--impact')) {
  const changed = execFileSync('git', ['diff', '--name-only', '--no-renames', `${since}...HEAD`], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  let text = impact({ changed, items, links, features, tests, readFile: (p) => (existsSync(at(p)) ? read(at(p)) : null) });
  if (problems.length) text += `\n### The blueprint does not match the code\n\n${problems.map((p) => `- ${p}`).join('\n')}\n\nThis blocks the merge until \`docs/blueprint/blueprint.json\` or the tests are updated.\n`;
  writeFileSync(at('impact.md'), text);
}
