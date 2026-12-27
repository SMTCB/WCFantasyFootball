// Runs one of the real server functions here, with made-up answers from the data provider.
//   node run-function.mjs <name> <request body> <{ provider path: answer, or an http status }> [the caller's own access]
// Everything else it calls is the throwaway database, as on the server; an answer can stand in for that too.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import process from 'node:process';

const [name, body, answers] = [process.argv[2], process.argv[3], JSON.parse(process.argv[4])];
// How often it had to wait for an answer before it could ask on. Questions asked together count once.
let waits = 0, open = 0;
// The live server has the newer kind of key and the newest library, which does not pass that key on
// from one function to the next. So the function gets such a key here too, changed for the real one on its way out.
const realKey = process.env.E2E_LOCAL_SERVICE_ROLE_KEY;
const key = 'sb_secret_TEST';
const env = { SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: key, FORZA_ACCESS_TOKEN: 'none', GROQ_API_KEY: 'none', RAPIDAPI_TENNIS_KEY: 'none' };

registerHooks({
  resolve: (what, context, next) => (what.startsWith('https://esm.sh/@supabase/supabase-js')
    ? next('supabase-js-live', { ...context, parentURL: import.meta.url }) : next(what, context)),
});
const realFetch = globalThis.fetch;
globalThis.fetch = async (request, options) => {
  const to = new URL(request.url ?? request);
  if (to.origin === new URL(env.SUPABASE_URL).origin && !(to.pathname in answers)) {
    if (open++ === 0) waits++;
    const headers = new Headers(options?.headers ?? request.headers);
    for (const [name, value] of [...headers]) headers.set(name, value.replace(key, realKey));
    return realFetch(request, { ...options, headers }).finally(() => { open--; });
  }
  const answer = answers[to.pathname] ?? 404;
  return typeof answer === 'number' ? new Response('', { status: answer }) : Response.json(answer);
};
let handle;
globalThis.Deno = { env: { get: k => env[k] }, serve: h => { handle = h; } };
const file = ['js', 'ts'].map(end => new URL(`../../supabase/functions/${name}/index.${end}`, import.meta.url)).find(existsSync);
await import(file.href);
const answer = await handle(new Request('http://localhost', { method: 'POST', headers: { Authorization: `Bearer ${process.argv[5] ?? key}` }, body }));
process.stdout.write(`\n${JSON.stringify({ status: answer.status, waits, ...(await answer.json()) })}`);
process.exit(0);
