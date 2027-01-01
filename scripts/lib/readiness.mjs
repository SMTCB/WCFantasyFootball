/**
 * What has to move along with a change, as rules without files or git, so they can be tested.
 * Each returns sentences that say what to do. No sentence: nothing to do.
 */
const DOC = /^(docs\/(?!archive\/).*\.(md|html)|[A-Z_]+\.md)$/;

/** Every document has a line in the map: itself, or the folder it is in. */
export function notInTheMap(files, map) {
  const linked = new Set([...map.matchAll(/\]\(([^)#]+)\)|`([^`\s]+)`/g)].map((m) => (m[1] ?? m[2]).replace(/^\.\//, '')));
  return files
    .filter((f) => DOC.test(f) && f !== 'DOCS_MAP.md' && !linked.has(f) && !linked.has(f.split('/').pop()))
    .filter((f) => ![...linked].some((l) => l.endsWith('/') && l !== 'docs/' && f.startsWith(l)))
    .map((f) => `${f} is not in DOCS_MAP.md. Add a line, or move it to docs/archive/.`);
}

/** Links between documents lead somewhere. `exists` answers for a path from the root. */
export function brokenLinks(path, text, exists) {
  const plain = text.replace(/```[\s\S]*?```|`[^`\n]*`/g, '');
  return [...plain.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)]
    .map((m) => m[1])
    .filter((to) => !/^(\w+:|\/)/.test(to))
    .filter((to) => !exists(decodeURIComponent(new URL(to, `file:///${encodeURI(path)}`).pathname.slice(1))))
    .map((to) => `${path} links to ${to}, which does not exist.`);
}

/** A new migration is in the list the tests load, and in the log. */
export function migrationsLeftOut(added, testList, log) {
  return added.filter((f) => /^supabase\/migrations\/.*\.sql$/.test(f)).flatMap((f) => {
    const name = f.split('/').pop();
    const number = name.match(/^\d+/)?.[0];
    const out = [];
    if (!testList.includes(`'${name}'`)) out.push(`${name} is not in PENDING_MIGRATIONS (scripts/e2e-local.mjs), so the tests run without it.`);
    if (!new RegExp(`\\b${number}\\b`).test(log)) out.push(`${name} is not in docs/architecture/MIGRATION_LOG.md.`);
    return out;
  });
}

const APP = /^(middleware\.js|api\/.*\.js|src\/.*\.(jsx?|css)|supabase\/(functions\/.*\.(ts|js)|migrations\/.*\.sql))$/;
const TEST = /(^|\/)[^/]+\.(test|spec)\.jsx?$/;

/** A change to the app brings a test along, or says why not in a commit message. */
export function appWithoutTest(changed, messages) {
  if (!changed.some((f) => APP.test(f) && !TEST.test(f)) || changed.some((f) => TEST.test(f))) return [];
  if (/^No test needed: \S.{9,}/m.test(messages)) return [];
  return ['The app changed and no test did. Add or change a test, or write a line "No test needed: <why>" in a commit message.'];
}

/**
 * League bets stay as they are until the Champions League season is over (the owner, 2027-01-01).
 * `league` is their entry in the blueprint; `read` gives the text of a file. A bug in them can still
 * be fixed: with the owner's yes, which the commit message then names.
 */
export function leagueBetsTouched(changed, league, read, messages) {
  if (/^League bets may change: \S.{9,}/m.test(messages)) return [];
  const code = league.code.map((c) => new RegExp(`^src/${c.replace('*', '.*')}\\.jsx?$`));
  const names = new RegExp(`\\b(${[...league.db, ...league.tables, ...league.jobs].join('|')})\\b`);
  // A remark about them is no use of them.
  const uses = (f) => names.test(read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(f.endsWith('.sql') ? /--.*/g : /\/\/.*/g, ''));
  return changed
    .filter((f) => code.some((c) => c.test(f))
      || league.programs.some((p) => f.startsWith(`supabase/functions/${p}/`))
      || (/^(supabase\/migrations\/.*\.sql|src\/.*\.jsx?)$/.test(f) && uses(f)))
    .map((f) => `${f} touches the league bets, which stay as they are until the Champions League season is over. With the owner's yes: write "League bets may change: <why>" in a commit message.`);
}

/** Is there a `git push` in this command? `git stash push` only sets work aside. */
export function sendsToGitHub(command) {
  return /\bgit(\s+-\S+(\s+(?!push\b)[^\s-]\S*)?)*\s+push\b/.test(command);
}
