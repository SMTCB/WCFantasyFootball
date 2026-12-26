// A timed job calls its function with a key that is not a login token. Supabase turns such a call
// away before the function runs, unless config.toml says the function checks the caller itself.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const root = new URL('../../supabase/', import.meta.url);
const config = readFileSync(new URL('config.toml', root), 'utf8');
const source = name => ['js', 'ts'].map(end => new URL(`functions/${name}/index.${end}`, root)).filter(existsSync).map(f => readFileSync(f, 'utf8')).join();
const checksItself = readdirSync(new URL('functions/', root)).filter(name => /await requireServiceRole/.test(source(name)));

it('every function that checks its caller itself can be reached by a timed job', () => {
  assert.ok(checksItself.length > 10, `only found ${checksItself.length}`);
  const closed = checksItself.filter(name => !/verify_jwt = false/.test(config.split(`[functions.${name}]`)[1]?.split('\n[')[0] ?? ''));
  assert.deepEqual(closed, []);
});
