/* global process */
// The part of the world the app does not make itself: the calendar and what happens in the matches.
// In production a feed writes these rows. Here the test does, with a key that only exists on the
// throwaway database, and then calls the real scoring function the way the feed does.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  throw new Error('This writes made-up match results, so it only runs on a local database: npm run test:e2e:local -- season');
}
const key = process.env.E2E_LOCAL_SERVICE_ROLE_KEY;
const db = createClient(url, key, { auth: { persistSession: false } });

export const TOURNAMENT = '426';
const ROUND = 2; // the seed data already holds a finished round 1
const MATCHDAY = `${TOURNAMENT}-r${ROUND}`;
const HOUR = 3600_000;
const inHours = h => new Date(Date.now() + h * HOUR).toISOString();
const MATCHES = ['AB', 'CD', 'EF', 'GH', 'IJ'];

const must = async (what, request) => {
  const { data, error } = await request;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};

export async function putRoundOnTheCalendar() {
  for (const club of 'ABCDEFGHIJ') {
    await must('clubs', db.from('players').update({ forza_team_id: `team-${club}` }).eq('club', `Seed FC ${club}`));
  }
  await must('matches', db.from('fixtures').upsert(MATCHES.map(([home, away]) => ({
    id: `round-${home}${away}`, forza_match_id: `round-${home}${away}`,
    home_team: `Seed FC ${home}`, away_team: `Seed FC ${away}`,
    home_team_forza_id: `team-${home}`, away_team_forza_id: `team-${away}`,
    competition: 'Seed EPL', tournament_id: TOURNAMENT, matchday_id: MATCHDAY, round_number: ROUND,
    kickoff_at: inHours(48), status: 'scheduled',
  }))));
  await must('deadline', db.from('matchday_deadlines').upsert({ matchday_id: MATCHDAY, tournament_id: TOURNAMENT, deadline_at: inHours(46) }, { onConflict: 'matchday_id' }));
}

export async function deadlinePasses() {
  await must('deadline', db.from('matchday_deadlines').update({ deadline_at: inHours(-1) }).eq('matchday_id', MATCHDAY));
}

export async function setMatch(match, fields) {
  await must('match', db.from('fixtures').update(fields).eq('id', `round-${match}`));
}
export const kickOff = match => setMatch(match, { status: 'live', kickoff_at: inHours(-0.75), minute: 45 });
export const fullTime = match => setMatch(match, { status: 'finished', kickoff_at: inHours(-2), minute: 90 });

// Three hours after the last kick-off the round is settled for good: a job that runs every ten
// minutes asks the scoring function, once, to look at the round again (migration 326).
export async function settleRound() {
  for (const match of MATCHES) await setMatch(match, { kickoff_at: inHours(-4) });
  await score(MATCHES[0]);
}

// Within half an hour of the last whistle a timed job moves every team on to the next round,
// long before the round just played is settled.
export async function nextRoundOpens() {
  const next = ROUND + 1;
  await must('matches', db.from('fixtures').upsert({
    id: 'round-next', forza_match_id: 'round-next', home_team: 'Seed FC A', away_team: 'Seed FC C', home_team_forza_id: 'team-A', away_team_forza_id: 'team-C',
    competition: 'Seed EPL', tournament_id: TOURNAMENT, matchday_id: `${TOURNAMENT}-r${next}`, round_number: next, kickoff_at: inHours(170), status: 'scheduled',
  }));
  await must('deadline', db.from('matchday_deadlines').upsert({ matchday_id: `${TOURNAMENT}-r${next}`, tournament_id: TOURNAMENT, deadline_at: inHours(168) }, { onConflict: 'matchday_id' }));
  await must('teams move on', db.rpc('sync_squad_matchdays'));
}

async function score(match) {
  const answer = await fetch(`${url}/functions/v1/calculate-scores`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fixture_id: `round-${match}` }),
  });
  const body = await answer.json();
  if (!answer.ok || !body.ok) throw new Error(`calculate-scores answered ${answer.status}: ${JSON.stringify(body)}`);
}

// Everyone's numbers in one match, then the scoring function, as after every feed update.
export async function report(match, playerStats) {
  const players = await must('players', db.from('players').select('id, name').eq('tournament_id', TOURNAMENT)
    .in('club', [...match].map(c => `Seed FC ${c}`)));
  const rows = players.map(({ id, name }) => ({
    fixture_id: `round-${match}`, forza_match_id: `round-${match}`, player_id: id,
    minutes_played: 0, goals: 0, assists: 0, yellow_cards: 0, red_cards: 0, saves: 0, clean_sheet: false, goals_conceded: 0,
    ...playerStats(Number(name.match(/\d+$/)?.[0])),
  }));
  await must('numbers', db.from('player_match_stats').upsert(rows, { onConflict: 'fixture_id,player_id' }));
  await score(match);
}

export async function leaguePath(name) {
  const [league] = await must('league', db.from('leagues').select('id').eq('name', name));
  return `/league/${league.id}`;
}

// Their own access, as in the app: what the database refuses them here, it refuses anyone.
export async function signedIn(name) {
  const client = createClient(url, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { user } = await must(`sign in ${name}`, client.auth.signInWithPassword({ email: `${name.toLowerCase()}@clubhouse.test`, password: process.env.TEST_PEOPLE_PASSWORD }));
  return { client, id: user.id };
}
export const readAs = async (name, table, leagueId) =>
  must(`${name} reads ${table}`, (await signedIn(name)).client.from(table).select('*').eq('league_id', leagueId));

const testClubhouse = async () => (await must('clubhouse', db.from('leagues').select('circle_id').eq('name', 'TEST_League')))[0].circle_id;

async function makeLeague(name, format, admin, others, h2h = false) {
  const league = await must('league', admin.client.rpc('create_league', {
    p_name: name, p_format: format, p_user_id: admin.id, p_tournament_id: TOURNAMENT, p_h2h_enabled: h2h, p_circle_id: await testClubhouse(),
  }));
  for (const other of others) await must('join', other.client.rpc('join_league_by_code', { p_code: league.join_code }));
  return (await must('league', db.from('leagues').select('id').eq('name', name)))[0];
}

export async function makeDraftLeague(name, owner, others) {
  const admin = await signedIn(owner);
  const league = await makeLeague(name, 'noduplicate', admin, await Promise.all(others.map(signedIn)));
  await must('draft deadline', admin.client.from('leagues').update({ draft_deadline: inHours(24) }).eq('id', league.id));
  return league;
}

// A league where the admin has set one bet, open for an hour. A team is needed to bet, players are not.
export async function makeBetLeague(name, owner, other, title) {
  const [admin, member] = await Promise.all([owner, other].map(signedIn));
  const league = await makeLeague(name, 'classic', admin, [member]);
  await must('teams', db.from('squads').insert([admin, member].map(p => ({ league_id: league.id, user_id: p.id, matchday_id: MATCHDAY }))));
  const bet = await must('bet', admin.client.from('bet_instances').insert({
    league_id: league.id, title, prompt: title, options: [{ key: 'yes', label: 'Yes', meta: {} }, { key: 'no', label: 'No', meta: {} }],
    deadline_at: inHours(1), reward_value: 5, reward_type: 'points', scope_type: 'matchday',
  }).select('id').single());
  return { id: league.id, bet: bet.id };
}
export const betCloses = bet => must('bet', db.from('bet_instances').update({ deadline_at: inHours(-0.1) }).eq('id', bet));
export const answersFor = async (name, bet) =>
  (await must(`${name} reads the answers`, (await signedIn(name)).client.from('bet_submissions').select('answer').eq('bet_instance_id', bet))).map(r => r.answer);

// A Formula 1 league and a race that starts in an hour.
const RACE = { season: 2026, round_number: 9 };
export async function makePaddock(name, owner, other) {
  await must('race', db.from('f1_races').upsert({ ...RACE, gp_name: 'TEST Grand Prix', circuit: 'TEST', race_date: inHours(1).slice(0, 10), race_at: inHours(1), status: 'scheduled' }, { onConflict: 'season,round_number' }));
  const [admin, member] = await Promise.all([owner, other].map(signedIn));
  const id = await must('paddock', admin.client.rpc('create_paddock', { p_name: name, p_circle_id: await testClubhouse() }));
  const { invite_code } = await must('paddock', db.from('paddocks').select('invite_code').eq('id', id).single());
  await must('join', member.client.rpc('join_paddock_by_code', { p_code: invite_code }));
  return id;
}
export const raceIsAboutToStart = () => must('race', db.from('f1_races').update({ race_at: inHours(0.05) }).match(RACE));
export const racePicksFor = async name =>
  (await must(`${name} reads the race picks`, (await signedIn(name)).client.from('f1_bets_race').select('p1').match(RACE))).map(r => r.p1);

// A Clubhouse with something in it: a message, a bet, and a team with a captain for each person.
export async function makePrivateClubhouse(name, owner, other) {
  const [admin, member] = await Promise.all([owner, other].map(signedIn));
  const club = await must('clubhouse', admin.client.rpc('create_circle', { p_name: name }));
  await must('join', member.client.rpc('join_circle_by_code', { p_code: club.invite_code }));
  const league = await must('league', admin.client.rpc('create_league', {
    p_name: `${name}_League`, p_format: 'classic', p_user_id: admin.id, p_tournament_id: TOURNAMENT, p_h2h_enabled: false, p_circle_id: club.circle_id,
  }));
  await must('join', member.client.rpc('join_league_by_code', { p_code: league.join_code }));
  const { id: league_id } = await must('league', db.from('leagues').select('id').eq('name', `${name}_League`).single());
  const players = (await must('players', db.from('players').select('id').eq('tournament_id', TOURNAMENT).order('id').limit(16))).map(p => p.id);
  const notInTeam = players.pop();
  const teams = await must('teams', db.from('squads').insert([admin, member].map(p => ({
    league_id, user_id: p.id, matchday_id: MATCHDAY, players, starting_xi: players.slice(0, 11), captain_id: players[0],
  }))).select('id, user_id'));
  const channel = await must('room', db.from('clubhouse_channels').select('id').eq('circle_id', club.circle_id).limit(1).single());
  await must('message', admin.client.from('clubhouse_messages').insert({ channel_id: channel.id, user_id: admin.id, content: 'TEST_secret' }));
  await must('bet', admin.client.rpc('create_p2p_bet', {
    p_circle_id: club.circle_id, p_question: 'TEST_Who wins', p_answer_mode: 'freeform_text', p_allow_multiple_answers: false,
    p_target_mode: 'whole_clubhouse', p_target_user_ids: null, p_options: null, p_stake_coins: 10, p_starts_at: null, p_ends_at: inHours(24),
  }));
  await must('notice', db.from('clubhouse_notifications').insert({ circle_id: club.circle_id, user_id: admin.id, source_type: 'league', type: 'TEST_notice' }));
  return { id: club.circle_id, channel: channel.id, league: league_id, players, notInTeam, team: person => teams.find(t => t.user_id === person.id).id };
}
/** What is really stored, whoever may see it. */
export const stored = (what, table, column, value) => must(what, db.from(table).select('*').eq(column, value).single());

/** The numbers of the players in someone's line-up in TEST_League, as stored. */
export async function lineUp(name) {
  const { id } = await signedIn(name);
  const [league] = await must('league', db.from('leagues').select('id').eq('name', 'TEST_League'));
  const { starting_xi } = await must('team', db.from('squads').select('starting_xi').match({ user_id: id, league_id: league.id }).single());
  const players = await must('players', db.from('players').select('name').in('id', starting_xi));
  return players.map(p => Number(p.name.match(/\d+$/)[0]));
}

/** Gives one person the players, line-up and captain another person has in TEST_League. */
export async function sameTeam(name, asName) {
  const [{ id: from }, { id: to }] = [await signedIn(asName), await signedIn(name)];
  const [league] = await must('league', db.from('leagues').select('id').eq('name', 'TEST_League'));
  const team = await must('team', db.from('squads').select('league_id, matchday_id, players, starting_xi, captain_id').match({ user_id: from, league_id: league.id }).single());
  await must('old team', db.from('squads').delete().match({ user_id: to, league_id: league.id }));
  await must('same team', db.from('squads').insert({ ...team, user_id: to, initial_build_complete: true }));
}

/** A draft league with head-to-head duels, after its draft, where both have the team they have in TEST_League. */
export async function makeDuelLeague(name, owner, other) {
  const people = await Promise.all([owner, other].map(signedIn));
  const league = await makeLeague(name, 'noduplicate', people[0], [people[1]], true);
  const from = await stored('league', 'leagues', 'name', 'TEST_League');
  const teams = await must('teams', db.from('squads').select('user_id, matchday_id, players, starting_xi, captain_id').eq('league_id', from.id).in('user_id', people.map(p => p.id)));
  await must('same teams', db.from('squads').insert(teams.map(t => ({ ...t, league_id: league.id, initial_build_complete: true }))));
  await must('draft done', db.from('draft_allocations').insert(teams.map(t => ({ league_id: league.id, user_id: t.user_id, allocated_players: t.players }))));
}

/** What the injury feed says about a player. */
export const injured = (number, status, reason) =>
  must('injury', db.from('player_status').upsert({ player_id: `seed-epl-p-${number}`, status, reason, confidence: 100 }, { onConflict: 'player_id' }));

/** A long conversation, one message a minute. */
export async function fillRoom(clubhouse, writer, messages) {
  const { id: circle_id } = await stored('clubhouse', 'circles', 'name', clubhouse);
  const { id: user_id } = await stored('person', 'users', 'username', writer);
  const [{ id: channel_id }] = await must('room', db.from('clubhouse_channels').select('id').match({ circle_id, is_default: true }));
  await must('messages', db.from('clubhouse_messages').insert(Array.from({ length: messages }, (_, i) =>
    ({ channel_id, user_id, content: `TEST_message ${i + 1}`, created_at: inHours((i - messages) / 60) }))));
}

export const inviteCode = async name => (await stored('clubhouse', 'circles', 'name', name)).invite_code;

/** What someone has, and what every line of their coin history adds up to. */
export async function coinsOf(name) {
  const { id } = await stored('person', 'users', 'username', name);
  const { balance } = await stored('wallet', 'coin_wallets', 'user_id', id);
  const lines = await must('coin history', db.from('coin_transactions').select('amount').eq('user_id', id));
  return { balance, history: lines.reduce((sum, l) => sum + l.amount, 0) };
}

/** Where the link in a password email leads. No mail is sent here, so the link is asked for directly. */
export async function resetLink(email) {
  const { properties } = await must('reset link', db.auth.admin.generateLink({ type: 'recovery', email }));
  const answer = await fetch(properties.action_link, { redirect: 'manual' });
  return `/${new URL(answer.headers.get('location')).hash}`;
}

/** A tournament of its own for the feeds, so they do not touch the round the others play. */
export const makeFeedTournament = id =>
  must('tournament', db.from('tournaments').upsert({ forza_id: id, name: id, slug: id.toLowerCase(), sync_enabled: true, status: 'active' }, { onConflict: 'forza_id' }));
export const feedRow = (table, id, column = 'id') => must(table, db.from(table).select('*').eq(column, id).maybeSingle());
export const feedRows = (table, tournament) => must(table, db.from(table).select('*').eq('tournament_id', tournament));
export async function runFeed(name, tournament, answers) {
  const { stdout } = await promisify(execFile)('node', ['--no-warnings', fileURLToPath(new URL('run-function.mjs', import.meta.url)), name, JSON.stringify({ forza_id: tournament }), JSON.stringify(answers)]);
  const answer = JSON.parse(stdout.trim().split('\n').at(-1));
  if (answer.status !== 200) throw new Error(`${name}: ${JSON.stringify(answer)}`);
}
