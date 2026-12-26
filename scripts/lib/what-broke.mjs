/**
 * When a test fails, says in plain words which feature is hit and what users would notice.
 * Reads docs/blueprint/blueprint.json. Used by the reporters next to this file.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { keeper, names, testFile } from './blueprint-tests.mjs';

const { features } = JSON.parse(readFileSync(new URL('../../docs/blueprint/blueprint.json', import.meta.url), 'utf8'));

export function whatBroke(failed) {
  const hit = new Map();
  for (const { path, title } of failed) {
    const file = testFile(path);
    const broken = features.map((f) => [f, f.promises.filter((p) => p.tests.some((ref) => names(ref, file, title)))]).filter(([, p]) => p.length);
    const mine = features.find((f) => f.id === keeper(features, file, title)?.id);
    if (!broken.length && mine) broken.push([mine, []]);
    for (const [feature, promises] of broken) {
      const seen = hit.get(feature) ?? { promises: new Set(), tests: new Set() };
      promises.forEach((p) => seen.promises.add(p.text));
      seen.tests.add(title);
      hit.set(feature, seen);
    }
  }
  return [...hit].map(([f, { promises, tests }]) => [
    `### ${f.name} may be broken`, '', `What users would notice: ${f.ifBreaks}`, '',
    ...(promises.size ? ['No longer proven:', ...[...promises].map((p) => `- ${p}`), ''] : []),
    'Failed:', ...[...tests].map((t) => `- ${t}`), '',
  ].join('\n')).join('\n');
}

export function tell(failed) {
  if (!failed.length) return;
  const text = whatBroke(failed);
  console.log(`\n${text}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}
