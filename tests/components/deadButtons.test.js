// A button without an action looks like a feature and does nothing.
import { readdirSync, readFileSync } from 'node:fs';
import { Linter } from 'eslint';
import { expect, it } from 'vitest';

const has = attribute => `:not(:has(> JSXAttribute[name.name=${attribute}]))`;
const DEAD = `JSXOpeningElement[name.name="button"]${has('/^on/')}${has('"type"][value.value="submit"')}:not(:has(> JSXSpreadAttribute))`;
const dead = code => new Linter().verify(code, {
  linterOptions: { reportUnusedDisableDirectives: 'off' },
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
  rules: { 'no-restricted-syntax': ['error', DEAD] },
}, { allowInlineConfig: false }).map(m => m.fatal ? m.message : m.line);

it('every button does something', () => {
  expect(dead('<><button>Export</button><button onClick={f}>A</button><button type="submit">B</button></>')).toEqual([1]);
  const files = readdirSync('src', { recursive: true }).filter(f => f.endsWith('.jsx'));
  expect(files.length).toBeGreaterThan(100);
  expect(files.flatMap(f => dead(readFileSync(`src/${f}`, 'utf8')).map(line => `${f}:${line}`))).toEqual([]);
}, 30_000); // reads every screen; slow when much runs at once
