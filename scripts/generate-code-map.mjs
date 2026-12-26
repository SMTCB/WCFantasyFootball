#!/usr/bin/env node
/**
 * Writes docs/architecture/CODE_MAP.md from the source: each address in the app,
 * the screen behind it, the data it uses and the tests that open it, then the
 * same thing backwards (this table is used by these screens).
 * Run: npm run map        --check writes nothing and fails if the map is out of date
 *
 * It reads text, not types: a table name built at run time is not seen.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, 'docs/architecture/CODE_MAP.md');
const read = (p) => readFileSync(p, 'utf8');
const all = (text, re) => [...text.matchAll(re)].map((m) => m[1]);
const uniq = (list) => [...new Set(list)].sort();

function resolveImport(from, spec) {
  const base = resolve(dirname(from), spec);
  return [base, `${base}.jsx`, `${base}.js`, `${base}/index.jsx`, `${base}/index.js`]
    .find((p) => /\.jsx?$/.test(p) && existsSync(p));
}

const cache = new Map();
function scan(file) {
  if (cache.has(file)) return cache.get(file);
  const text = read(file).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  const info = {
    imports: uniq(all(text, /(?:from\s+|import\s*\(\s*|^import\s+)['"](\.[^'"]+)['"]/gm).map((s) => resolveImport(file, s)).filter(Boolean)),
    tables: all(text, /\.from\(\s*['"]([a-z0-9_]+)['"]/g),
    rpcs: all(text, /\.rpc\(\s*['"]([a-z0-9_]+)['"]/g),
    functions: [...all(text, /functions\.invoke\(\s*['"`]([a-z0-9-]+)/g), ...all(text, /FUNCTIONS_BASE\}\/([a-z0-9-]+)/g)],
  };
  cache.set(file, info);
  return info;
}

/** Everything a screen pulls in, directly or through what it imports. */
function reach(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  scan(file).imports.forEach((f) => reach(f, seen));
  return seen;
}

const app = read(join(ROOT, 'src/App.jsx'));
const screens = Object.fromEntries([...app.matchAll(/const (\w+)\s*=.*?lazy\(\(\) => import\('(\.\/screens\/[^']+)'\)\)/g)]
  .map((m) => [m[1], resolveImport(join(ROOT, 'src/App.jsx'), m[2])]));

const byScreen = new Map();
for (const line of app.split('\n')) {
  const path = line.match(/<Route path="([^"]+)"/)?.[1];
  const name = [...line.matchAll(/<(\w+Screen)\s*\/>/g)][0]?.[1];
  if (path?.startsWith('/') && screens[name]) byScreen.set(name, [...(byScreen.get(name) ?? []), path]);
}

const specs = readdirSync(join(ROOT, 'e2e')).filter((f) => f.endsWith('.spec.js')).sort()
  .map((f) => ({ name: f.replace('.spec.js', ''), addresses: all(read(join(ROOT, 'e2e', f)), /['"`](\/[^'"`\n]*)['"`]/g).map((a) => a.replace(/[?#].*$/, '')) }));
const opens = (path) => {
  const re = new RegExp(`^${path.replace(/:\w+/g, '[^/]+')}$`);
  return specs.filter((s) => s.addresses.some((a) => re.test(a))).map((s) => s.name);
};

const code = (list) => (list.length ? list.map((x) => `\`${x}\``).join(', ') : 'none');
const rows = [...byScreen].map(([name, paths]) => {
  const files = [...reach(screens[name])];
  const collect = (key) => uniq(files.flatMap((f) => scan(f)[key]));
  return {
    name, paths, file: relative(ROOT, screens[name]).replaceAll('\\', '/'),
    parts: files.length - 1,
    hooks: uniq(files.filter((f) => f.includes('/src/hooks/')).map((f) => f.replace(/^.*\/|\.jsx?$/g, ''))),
    tables: collect('tables'), rpcs: collect('rpcs'), functions: collect('functions'),
    tests: uniq(paths.flatMap(opens)),
  };
});

function usedBy(key) {
  const index = new Map();
  for (const r of rows) for (const item of r[key]) index.set(item, [...(index.get(item) ?? []), r.name.replace(/Screen$/, '')]);
  return [...index].sort(([a], [b]) => a.localeCompare(b)).map(([item, users]) => `| \`${item}\` | ${users.join(', ')} |`).join('\n');
}

const page = `# Code Map

**What each screen is made of, what data it touches, and which tests open it.** Generated from the source by \`npm run map\`; do not edit by hand.

How to use it: to change a screen, start at its entry in section 2. To change a table or database function, look it up in section 3 or 4 to see every screen that could be affected.

"Tests" lists the browser tests that open the screen's address. They all run with login switched off, as the demo user, so a listed test does **not** mean the screen was checked as a signed-in person. For that, see [Testing on the live site](../testing/TESTING_STRATEGY.md#testing-on-the-live-site).

Limits: it reads text, so names built at run time and data loaded by the shared frame around every screen (menus, clubhouse switcher) are not listed.

---

## 1. Screens at a glance

| Screen | Address | Parts | Tests |
|---|---|---|---|
${rows.map((r) => `| [${r.name}](#${r.name.toLowerCase()}) | ${code(r.paths)} | ${r.parts} | ${r.tests.join(', ') || '**none**'} |`).join('\n')}

"Parts" is how many other files the screen pulls in.

---

## 2. Screen by screen

${rows.map((r) => `### ${r.name}

[${r.file}](../../${r.file})

- **Hooks:** ${code(r.hooks)}
- **Tables:** ${code(r.tables)}
- **Database functions:** ${code(r.rpcs)}
- **Edge Functions:** ${code(r.functions)}`).join('\n\n')}

---

## 3. Table to screens

| Table | Screens |
|---|---|
${usedBy('tables')}

---

## 4. Database function to screens

| Function | Screens |
|---|---|
${usedBy('rpcs')}

---

## 5. Edge Function to screens

| Edge Function | Screens |
|---|---|
${usedBy('functions')}

Last Updated: ${new Date().toISOString().slice(0, 10)}
`;

const undated = (text) => text.replace(/Last Updated: .*/, '');
if (!process.argv.includes('--check')) writeFileSync(OUT, page);
else if (undated(read(OUT)) !== undated(page)) {
  console.error(`  ✗ ${relative(ROOT, OUT)} is out of date: run "npm run map" and commit the result`);
  process.exitCode = 1;
}
console.log(`${relative(ROOT, OUT)}: ${rows.length} screens, ${rows.filter((r) => !r.tests.length).length} with no browser test`);
