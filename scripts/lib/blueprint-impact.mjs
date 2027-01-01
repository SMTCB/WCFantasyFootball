/**
 * What a change touches, in words for the owner: the features whose code changed, the ones
 * that could suffer from it, what no test would notice, and whether the tests moved along.
 */
import { testFile } from './blueprint-tests.mjs';

// Part of the app, but of no single feature.
const EVERYTHING = /^(package(-lock)?\.json|index\.html|middleware\.js|api\/|vercel\.json|capacitor\.config|vite\.config|public\/|src\/|supabase\/(functions\/|config))/;
// How the app is tested, not the app.
const MACHINERY = /^(\.github\/|(vitest|playwright|eslint)[\w.]*\.config|scripts\/|supabase\/(seed|schema)|e2e\/|tests\/)/;

export function impact({ changed, items, links, features, tests, readFile }) {
  const byId = new Map(features.map((f) => [f.id, f]));
  const byPath = new Map([...items].filter(([, i]) => i.path).map(([key, i]) => [i.path, key]));
  const inside = (path) => path.match(/^supabase\/functions\/(?!_)([^/]+)\//)?.[1];
  const parts = new Set();
  const testFiles = new Set();
  const wide = [];
  const machinery = [];
  for (const path of changed) {
    if (/\.(test|spec)\.jsx?$/.test(path)) testFiles.add(path);
    else if (/^supabase\/migrations\/.*\.sql$/.test(path)) {
      // What it changes, not what its functions read: leave out function bodies.
      const text = (readFile(path) ?? '').replace(/--.*$/gm, '').replace(/\bAS\s+(\$\w*\$)[\s\S]*?\1/gi, '');
      const words = new Set([...text.matchAll(/\b(?:TABLE|FUNCTION|ON|INTO|UPDATE|DELETE\s+FROM)\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?(?:ONLY\s+)?"?(?:public"?\."?)?(\w+)/gi)].map((m) => m[1]));
      const named = [...items].filter(([, i]) => (i.kind === 'table' || i.kind === 'db') && words.has(i.name));
      if (named.length) named.forEach(([key]) => parts.add(key)); else wide.push(path);
    } else if (byPath.has(path)) parts.add(byPath.get(path));
    else if (inside(path) && items.has(`program:${inside(path)}`)) parts.add(`program:${inside(path)}`);
    else if (EVERYTHING.test(path)) wide.push(path);
    else if (MACHINERY.test(path)) machinery.push(path);
  }

  const direct = new Set([...parts].map((key) => items.get(key).feature).filter(Boolean));
  const everything = wide.length > 0 || direct.has('shared');

  // Whatever uses a changed part, and whatever reads a table it writes.
  const users = new Map();
  for (const [id, how] of links) {
    const [from, to] = id.split('|');
    if (!users.has(to)) users.set(to, []);
    users.get(to).push([from, how]);
  }
  const reached = new Set(parts);
  const todo = [...parts];
  while (todo.length) {
    for (const [from, how] of users.get(todo.pop()) ?? []) {
      if ((how === 'uses' || how === 'runs') && !reached.has(from)) { reached.add(from); todo.push(from); }
    }
  }
  for (const key of parts) {
    if (items.get(key).kind === 'table') for (const [from] of users.get(key) ?? []) reached.add(from);
    for (const [id, how] of links) {
      if (how === 'writes' && id.startsWith(`${key}|`)) for (const [from, h] of users.get(id.split('|')[1]) ?? []) if (h === 'reads') reached.add(from);
    }
  }
  const nearby = new Set([...reached].map((key) => items.get(key).feature).filter((f) => f && f !== 'shared'));
  direct.forEach((id) => byId.get(id).affects.forEach((a) => nearby.add(a.to)));
  direct.forEach((id) => nearby.delete(id));

  const moved = new Set(tests.filter((t) => testFiles.has(t.path)).flatMap((t) => t.features));
  const name = (id) => byId.get(id).name;
  const rank = { high: 0, medium: 1, low: 2 };
  const order = (ids) => [...ids].sort((a, b) => rank[byId.get(a).importance] - rank[byId.get(b).importance] || name(a).localeCompare(name(b)));
  const list = (ids) => order(ids).map(name).join(', ');
  const out = ['## What this change touches', ''];

  if (!parts.size && !wide.length) {
    out.push('No part of the app.', '');
  }
  if (testFiles.size) out.push(`**Tests changed for:** ${list(moved)}.`, '');
  if (machinery.length) out.push('**It also changes how the app is tested.**', '');
  if (everything) out.push(`**It can affect every feature,** because it changes parts they all share${wide.length ? `: ${wide.slice(0, 6).map((p) => `\`${p}\``).join(', ')}${wide.length > 6 ? ` and ${wide.length - 6} more` : ''}` : ''}.`, '');
  if (direct.size) {
    out.push('| Feature changed | If it breaks | Its promises |', '|---|---|---|');
    for (const id of order(direct)) {
      const { promises, ifBreaks, importance } = byId.get(id);
      const count = (...kinds) => promises.filter((p) => kinds.includes(p.proof)).length;
      const bits = [[count('played', 'checked'), 'tested'], [count('none'), 'not tested'], [count('problem'), 'known problem']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`);
      out.push(`| **${name(id)}** (${importance}) | ${ifBreaks} | ${bits.join(', ')} |`);
    }
    out.push('');
  }
  if (nearby.size && !everything) out.push(`**Could also be affected:** ${list(nearby)}.`, '');

  const alone = [...direct].filter((id) => !moved.has(id));
  if (alone.length && !changed.includes('docs/blueprint/blueprint.json')) {
    out.push(`**Code changed, tests and promises did not:** ${list(alone)}. Fine if they still behave the same. If not, their promise and test must change here too.`, '');
  }
  const open = order(direct).flatMap((id) => byId.get(id).promises.filter((p) => p.proof === 'none').map((p) => `- ${name(id)}: ${p.text}`));
  if (open.length) out.push(`<details><summary>No test would notice if these broke (${open.length})</summary>`, '', ...open, '', '</details>', '');
  const guards = [...new Set(tests.filter((t) => t.features.some((f) => direct.has(f))).map((t) => testFile(t.path)))].sort();
  if (guards.length && !everything) out.push(`<details><summary>Tests that guard the changed features (${guards.length} files)</summary>`, '', guards.map((g) => `\`${g}\``).join(', '), '', '</details>', '');
  out.push('Every test in the merge set runs on each change, also those of other features.');
  return `${out.join('\n').trim()}\n`;
}
