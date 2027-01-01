/**
 * What the leagues are made of, as one line per part, and what differs between two moments.
 * Used by scripts/league-guard.mjs on the live database and tried in tests/unit/leagues-untouched.test.js.
 */

/** Programs, triggers, access rules, tables and indexes: the name of each and a fingerprint of its text. */
export const PARTS = `
  SELECT 'function' AS kind, p.proname::text AS owner, p.oid::regprocedure::text AS name, md5(pg_get_functiondef(p.oid) || coalesce(p.proacl::text, '')) AS print
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
  UNION ALL SELECT 'trigger', c.relname, c.relname || '.' || t.tgname, md5(pg_get_triggerdef(t.oid) || t.tgenabled::text)
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND c.relnamespace = 'public'::regnamespace
  UNION ALL SELECT 'access rule', tablename, tablename || '.' || policyname, md5(concat_ws('|', permissive, roles::text, cmd, qual, with_check))
  FROM pg_policies WHERE schemaname = 'public'
  UNION ALL SELECT 'table', c.relname, c.relname, md5(c.relrowsecurity::text || coalesce(c.relacl::text, '') || string_agg(concat_ws(' ', a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, pg_get_expr(d.adbin, d.adrelid)), ',' ORDER BY a.attnum))
  FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v', 'm', 'p') GROUP BY c.oid, c.relname, c.relrowsecurity, c.relacl
  UNION ALL SELECT 'check', c.relname, c.relname || '.' || k.conname, md5(pg_get_constraintdef(k.oid))
  FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid WHERE k.connamespace = 'public'::regnamespace
  UNION ALL SELECT 'index', tablename, indexname, md5(indexdef) FROM pg_indexes WHERE schemaname = 'public'`;

/** The timed jobs. Plain Postgres has none, so they are asked for separately. */
export const JOBS = `SELECT 'job' AS kind, jobname AS owner, jobname AS name, md5(concat_ws('|', schedule, command, active)) AS print FROM cron.job`;

/** What people have: points, budgets, teams, league bets. Only counts and fingerprints, never the rows. */
const PEOPLE = ['leagues', 'league_members', 'league_config', 'squads', 'fantasy_points', 'transfers', 'chips_used', 'h2h_records', 'bet_instances', 'bet_submissions', 'bet_templates', 'p2p_config'];
export const DATA = PEOPLE.map((t) =>
  `SELECT 'data' AS kind, '${t}' AS owner, '${t}' AS name, count(*) || ' rows, ' || md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS print FROM public.${t} x`).join(' UNION ALL ');

const LIST = { function: 'db', job: 'jobs', data: 'tables' };

/** The feature in the blueprint that a part belongs to. The most exact name wins. */
function ownerOf(part, features) {
  const list = LIST[part.kind] ?? 'tables';
  const fits = features.flatMap((f) => (f[list] ?? []).map((pattern) => ({ id: f.id, pattern })))
    .filter(({ pattern }) => new RegExp(`^${pattern.replaceAll('*', '.*')}$`).test(part.owner))
    .sort((a, b) => (a.pattern.includes('*') - b.pattern.includes('*')) || b.pattern.length - a.pattern.length);
  return fits[0]?.id;
}

/**
 * Everything that differs, in three groups: `broken` may never differ, `people` can differ because
 * somebody made a transfer in the meantime and has to be looked at, `bets` is where the work is.
 * The limits that a league admin sets for round bets (p2p_config) count as the league's.
 */
export function differences(before, after, features) {
  const key = (p) => `${p.kind} ${p.name}`;
  const [was, is] = [before, after].map((parts) => new Map(parts.map((p) => [key(p), p])));
  const out = { broken: [], people: [], bets: [] };
  for (const k of new Set([...was.keys(), ...is.keys()])) {
    if (was.get(k)?.print === is.get(k)?.print) continue;
    const part = is.get(k) ?? was.get(k);
    const what = `${k} ${!was.has(k) ? 'is new' : !is.has(k) ? 'is gone' : 'is different'}`;
    const ours = ['bets', 'coins'].includes(ownerOf(part, features)) && !/^(update_|get_)?p2p_config$/.test(part.owner);
    out[part.kind === 'data' ? 'people' : ours ? 'bets' : 'broken'].push(what);
  }
  return out;
}
