#!/usr/bin/env node
/**
 * test-league.mjs: a TEST_ clubhouse with a football league and three accounts
 * you can sign in with on a real site. See docs/testing/TESTING_STRATEGY.md,
 * "Testing on the live site".
 *
 *   node scripts/test-league.mjs status
 *   node scripts/test-league.mjs setup --tournament <forza_id> [--draft] [--yes]
 *   node scripts/test-league.mjs remove [--yes]
 *
 * setup and remove only print what they would do until you add --yes.
 * Needs SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY. There is
 * no default target: naming production has to be deliberate (B-12).
 *
 * The clubhouse and league are made through the same database functions the app
 * calls, signed in as the test people, so they behave like real ones.
 */
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { eraseAccount } from '../supabase/functions/erase-account/erase-logic.js';

const CLUBHOUSE = 'TEST_Clubhouse';
const LEAGUE = 'TEST_League';
// .test is a reserved ending, so no address here can belong to a real person.
const PEOPLE = ['Ana', 'Ben', 'Cleo'].map((n) => ({ username: `TEST_${n}`, email: `test_${n.toLowerCase()}@clubhouse.test` }));

const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
const [command, ...rest] = process.argv.slice(2);
const confirmed = rest.includes('--yes');
const tournamentId = rest.includes('--tournament') ? rest[rest.indexOf('--tournament') + 1] : null;
const format = rest.includes('--draft') ? 'noduplicate' : 'classic';

function stop(message) {
  console.error(message);
  process.exit(1);
}
if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  stop('Set SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY for the site you mean to use.');
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, options);

/** Returns data, or throws on a request error or an { error } the function returned. */
async function must(label, request) {
  const { data, error } = await request;
  if (error) throw new Error(`${label}: ${error.message}`);
  if (data?.error) throw new Error(`${label}: ${data.error}`);
  return data;
}

/**
 * Looks up the test people by username, then checks the sign-in email. Not
 * auth.admin.listUsers: one malformed auth row makes that fail for everyone.
 */
async function findAccounts() {
  const profiles = await must('find accounts', admin.from('users').select('id, username').in('username', PEOPLE.map((p) => p.username)));
  const found = [];
  for (const { id, username } of profiles) {
    const { data, error } = await admin.auth.admin.getUserById(id);
    if (error && error.status !== 404) throw new Error(`look up ${username}: ${error.message}`);
    if (data?.user?.email === PEOPLE.find((p) => p.username === username).email) found.push(data.user);
  }
  return found;
}

/** Only clubhouses that are named TEST_Clubhouse AND were made by a test account. */
async function findClubhouses(accounts) {
  if (!accounts.length) return [];
  return must('find clubhouses', admin.from('circles')
    .select('id, name, invite_code, circle_members(user_id), leagues!leagues_circle_id_fkey(id, name)')
    .eq('name', CLUBHOUSE).in('created_by', accounts.map((a) => a.id)));
}

async function printTournaments() {
  const rows = await must('list tournaments', admin.from('tournaments')
    .select('forza_id, name, status').eq('available_for_league_creation', true).order('name'));
  console.log('Tournaments open for new leagues:');
  for (const t of rows) console.log(`  ${t.forza_id}  ${t.name} (${t.status})`);
}

async function status() {
  const accounts = await findAccounts();
  console.log(`Site: ${SUPABASE_URL}`);
  console.log(`Test accounts: ${accounts.map((a) => a.email).join(', ') || 'none'}`);
  for (const c of await findClubhouses(accounts)) {
    console.log(`${c.name}: invite code ${c.invite_code}, ${c.circle_members.length} people, leagues: ${c.leagues.map((l) => l.name).join(', ') || 'none'}`);
  }
  await printTournaments();
}

async function setup() {
  if (!tournamentId) {
    await printTournaments();
    stop('Pick one: setup --tournament <id>');
  }
  if ((await findAccounts()).length) stop('Test accounts already exist here. Run "remove" first for a fresh start.');
  const [tournament] = await must('find tournament', admin.from('tournaments').select('name').eq('forza_id', tournamentId));
  if (!tournament) stop(`No tournament ${tournamentId} on this site.`);

  console.log(`On ${SUPABASE_URL} this makes ${PEOPLE.length} accounts (${PEOPLE.map((p) => p.username).join(', ')}), ` +
    `one ${CLUBHOUSE} and one ${format} ${LEAGUE} on ${tournament.name}.`);
  if (!confirmed) return console.log('Nothing done. Add --yes to do it.');

  const password = `T3st-${randomBytes(9).toString('base64url')}`;
  const clients = [];
  for (const person of PEOPLE) {
    const { user } = await must(`create ${person.username}`, admin.auth.admin.createUser({
      email: person.email, password, email_confirm: true, user_metadata: { username: person.username },
    }));
    // Production makes this row with a sign-up trigger; the local stack has no trigger.
    await must('profile', admin.from('users').upsert({ id: user.id, username: person.username }));
    const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, options);
    await must(`sign in ${person.username}`, client.auth.signInWithPassword({ email: person.email, password }));
    clients.push({ client, id: user.id });
  }

  const [owner, ...others] = clients;
  const clubhouse = await must('create clubhouse', owner.client.rpc('create_circle', { p_name: CLUBHOUSE }));
  const league = await must('create league', owner.client.rpc('create_league', {
    p_name: LEAGUE, p_format: format, p_user_id: owner.id, p_tournament_id: tournamentId,
    p_h2h_enabled: false, p_circle_id: clubhouse.circle_id,
  }));
  for (const { client } of others) {
    await must('join clubhouse', client.rpc('join_circle_by_code', { p_code: clubhouse.invite_code }));
    await must('join league', client.rpc('join_league_by_code', { p_code: league.join_code }));
  }

  console.log(`\nReady. Password for all three: ${password}`);
  for (const p of PEOPLE) console.log(`  ${p.email}`);
  console.log(`To join with your own account: /join-clubhouse?code=${clubhouse.invite_code}`);
}

async function remove() {
  const accounts = await findAccounts();
  if (!accounts.length) return console.log('No test accounts here.');
  const testIds = new Set(accounts.map((a) => a.id));
  const clubhouses = await findClubhouses(accounts);

  console.log(`On ${SUPABASE_URL} this removes:`);
  for (const a of accounts) console.log(`  account ${a.email}`);
  for (const c of clubhouses) {
    const guests = c.circle_members.filter((m) => !testIds.has(m.user_id)).length;
    console.log(`  ${c.name} (${c.id}) with ${c.leagues.length} league(s): ${c.leagues.map((l) => l.name).join(', ')}` +
      (guests ? `; ${guests} non-test member(s) lose this clubhouse only, their accounts stay` : ''));
  }
  if (!confirmed) return console.log('Nothing done. Add --yes to do it.');

  for (const c of clubhouses) {
    const leagueIds = c.leagues.map((l) => l.id);
    // These four point at the league or clubhouse without ON DELETE CASCADE.
    await must('delete squad events', admin.from('squad_events').delete().in('league_id', leagueIds));
    await must('delete leagues', admin.from('leagues').delete().in('id', leagueIds));
    await must('delete paddocks', admin.from('paddocks').delete().eq('circle_id', c.id));
    await must('delete player boxes', admin.from('player_boxes').delete().eq('circle_id', c.id));
    await must('delete clubhouse', admin.from('circles').delete().eq('id', c.id));
  }
  for (const a of accounts) {
    const { status: code, body } = await eraseAccount(admin, a.id);
    if (code !== 200) throw new Error(`erase ${a.email}: ${body.step} ${body.error}`);
  }
  console.log('Removed.');
}

const commands = { status, setup, remove };
if (!commands[command]) stop('Use: status, setup or remove.');
await commands[command]().catch((e) => stop(e.message));
