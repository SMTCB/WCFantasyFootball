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
  const sport = await stored('sport', 'sports', 'slug', 'football');
  await must('tournament', db.from('tournaments').update({ sport_id: sport.id }).eq('forza_id', TOURNAMENT));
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

async function makeLeague(name, format, admin, others, h2h = false, tournament = TOURNAMENT) {
  const league = await must('league', admin.client.rpc('create_league', {
    p_name: name, p_format: format, p_user_id: admin.id, p_tournament_id: tournament, p_h2h_enabled: h2h, p_circle_id: await testClubhouse(),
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

/** Two leagues for trying the settings, a classic and a draft one: only the admin is in them, with an empty team. */
export async function makeSettingsLeagues(name, owner) {
  const admin = await signedIn(owner);
  const { id } = await makeLeague(name, 'classic', admin, []);
  const draft = await makeLeague(`${name}_Draft`, 'noduplicate', admin, [], true);
  await must('team', db.from('squads').insert({ league_id: id, user_id: admin.id, matchday_id: MATCHDAY }));
  return { id, draft: draft.id, admin };
}
/** A setting of a league, as stored. */
export const leagueSetting = async (league_id, config_key) =>
  (await must('setting', db.from('league_config').select('config_value').match({ league_id, config_key }).maybeSingle()))?.config_value;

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

// A Formula 1 league and a race that starts in an hour. Without a season it gets the one being played.
const RACE = { season: 2026, round_number: 9 };
export async function makePaddock(name, owner, other, season = RACE.season) {
  await must('race', db.from('f1_races').upsert({ ...RACE, gp_name: 'TEST Grand Prix', circuit: 'TEST', race_date: inHours(1).slice(0, 10), race_at: inHours(1), status: 'scheduled' }, { onConflict: 'season,round_number' }));
  const [admin, member] = await Promise.all([owner, other].map(signedIn));
  const id = await must('paddock', admin.client.rpc('create_paddock', { p_name: name, p_circle_id: await testClubhouse() }));
  if (season) await must('season', db.from('paddocks').update({ season }).eq('id', id));
  const { invite_code } = await must('paddock', db.from('paddocks').select('invite_code').eq('id', id).single());
  await must('join', member.client.rpc('join_paddock_by_code', { p_code: invite_code }));
  return id;
}
export const raceIsAboutToStart = () => must('race', db.from('f1_races').update({ race_at: inHours(0.05) }).match(RACE));
export const racePicksFor = async (name, season = RACE.season) =>
  (await must(`${name} reads the race picks`, (await signedIn(name)).client.from('f1_bets_race').select('p1').match({ ...RACE, season }))).map(r => r.p1);

export const makeAppAdmin = async (name, is_admin) => must('app admin', db.from('users').update({ is_admin }).eq('id', (await signedIn(name)).id));

/** What the app tells its admin. Ana is it for a moment. */
export async function adminAlerts() {
  await makeAppAdmin('TEST_Ana', true);
  const told = await must('admin alerts', (await signedIn('TEST_Ana')).client.rpc('get_admin_alerts'));
  await makeAppAdmin('TEST_Ana', false);
  return told.map(t => t.message);
}

/** A Formula 1 group and a race of its own that starts in an hour. Ana is the app admin until `takeAway`. */
export async function raceWeekend(name) {
  const RACE_10 = { ...RACE, round_number: 10 };
  const paddock = await makePaddock(name, 'TEST_Ana', 'TEST_Ben');
  await must('race', db.from('f1_races').upsert({ ...RACE_10, gp_name: 'TEST Race Grand Prix', circuit: 'TEST', race_date: inHours(1).slice(0, 10), race_at: inHours(1), status: 'scheduled',
    special_category_question: 'Number of DNFs', special_category_type: 'options', special_category_options: ['0', '1', '2', '3+'] }, { onConflict: 'season,round_number' }));
  const { id } = await must('race', db.from('f1_races').select('id').match(RACE_10).single());
  await makeAppAdmin('TEST_Ana', true);
  return {
    paddock, id,
    isOver: () => must('race', db.from('f1_races').update({ race_at: inHours(-3) }).eq('id', id)),
    result: () => must('race', db.from('f1_races').select('*').eq('id', id).single()),
    winners: async () => (await must('trophies', db.from('trophy_ledger').select('user_id').eq('league_id', paddock))).map(t => t.user_id),
    // The other files count points of the same season, and trophies.
    takeAway: async () => {
      await makeAppAdmin('TEST_Ana', false);
      await must('trophies', db.from('trophy_ledger').delete().eq('meta->>event_key', id)); // in every group they share
      for (const table of ['f1_scores', 'f1_bets_race', 'f1_races']) await must(table, db.from(table).delete().match(RACE_10));
    },
  };
}

/** Last year's Formula 1 group with points, then a new season and a new group. */
export async function nextFormula1Season() {
  const last = await makePaddock('TEST_Paddock_last', 'TEST_Ana', 'TEST_Ben');
  const NEXT = { ...RACE, season: RACE.season + 1 };
  await must('season', db.from('f1_seasons').update({ ends_at: inHours(-24) }).eq('season', RACE.season));
  await must('next season', db.from('f1_seasons').upsert({ season: NEXT.season, starts_at: inHours(-24), ends_at: inHours(24 * 300) }, { onConflict: 'season' }));
  await must('next race', db.from('f1_races').upsert({ ...NEXT, gp_name: 'TEST Next Year Grand Prix', circuit: 'TEST', race_date: inHours(1).slice(0, 10), race_at: inHours(1), status: 'scheduled' }, { onConflict: 'season,round_number' }));
  const now = await makePaddock('TEST_Paddock_now', 'TEST_Ana', 'TEST_Ben', null);
  const { id: user_id } = await signedIn('TEST_Ben');
  const points = [[RACE, 25], [NEXT, 7]].map(([race, total_points]) => ({ user_id, ...race, score_type: 'race', total_points }));
  await must('points', db.from('f1_scores').insert(points));
  const takeAway = () => must('points', db.from('f1_scores').delete().match({ user_id, round_number: RACE.round_number, score_type: 'race' }));
  return { last, now, takeAway };
}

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
export const makeFeedTournament = (id, more = {}) =>
  must('tournament', db.from('tournaments').upsert({ forza_id: id, name: id, slug: id.toLowerCase(), sync_enabled: true, status: 'active', ...more }, { onConflict: 'forza_id' }));
export const feedRow = (table, id, column = 'id') => must(table, db.from(table).select('*').eq(column, id).maybeSingle());
export const feedRows = (table, value, column = 'tournament_id') => must(table, db.from(table).select('*').eq(column, value));
/** Runs a server function as its timed job does, with the answers the data provider would give. */
export async function runFeed(name, tournament, answers = {}) {
  const body = typeof tournament === 'object' ? tournament : { forza_id: tournament };
  const { stdout } = await promisify(execFile)('node', ['--no-warnings', '--experimental-strip-types', fileURLToPath(new URL('run-function.mjs', import.meta.url)), name, JSON.stringify(body), JSON.stringify(answers)]);
  const answer = JSON.parse(stdout.trim().split('\n').at(-1));
  if (answer.status !== 200) throw new Error(`${name}: ${JSON.stringify(answer)}`);
  return answer;
}

/** A small competition of its own for the rules of the market: two rounds ahead, five clubs, cheap players, a classic and a draft league. */
export async function makeMarket(id, owner, other) {
  await makeFeedTournament(id, { sport_id: (await stored('sport', 'sports', 'slug', 'football')).id });
  const match = (round, home, away) => ({ id: `${id}-${round}`, forza_match_id: `${id}-${round}`, home_team: `TEST_${home}`, away_team: `TEST_${away}`, home_team_forza_id: `${id}-${home}`, away_team_forza_id: `${id}-${away}`,
    competition: id, tournament_id: id, matchday_id: `${id}-r${round}`, round_number: round, kickoff_at: inHours(24 * round), status: 'scheduled' });
  await must('matches', db.from('fixtures').upsert([match(1, 'A', 'B'), match(2, 'C', 'D')]));
  await must('deadlines', db.from('matchday_deadlines').upsert([1, 2].map(r => ({ matchday_id: `${id}-r${r}`, tournament_id: id, deadline_at: inHours(24 * r - 2) })), { onConflict: 'matchday_id' }));
  const positions = { GK: 3, DEF: 7, MID: 7, FWD: 5 };
  const players = Object.entries(positions).flatMap(([position, n]) => Array.from({ length: n }, (_, i) => `${position}${i + 1}`)).map((p, i) => {
    const club = 'ABCDEFGH'[i % 8];
    return { id: `${id}-${p}`, name: `TEST_${p}`, position: p.replace(/\d/, ''), club: `TEST_${club}`, forza_team_id: `${id}-${club}`, tournament_id: id, price: 5 };
  });
  await must('players', db.from('players').upsert([...players, { ...players[0], id: `${id}-NEW`, name: 'TEST_NEW', price: null }]));
  const people = await Promise.all([owner, other].map(signedIn));
  const [classic, draft] = [await makeLeague(id, 'classic', people[0], [people[1]], false, id), await makeLeague(`${id}_Draft`, 'noduplicate', people[0], [people[1]], false, id)];
  return { classic: classic.id, draft: draft.id };
}
/** Changes what the feed, a timed job or the owner of the app would change. */
export const change = (table, match, fields) => must(table, db.from(table).update(fields).match(match));
export const add = (table, row, onConflict) => must(table, onConflict ? db.from(table).upsert(row, { onConflict }) : db.from(table).insert(row));
export const hoursFromNow = inHours;

/** Runs a server function for a person, and lets the database not answer some questions. */
export async function runFor(name, fn, body, answers = {}) {
  const { data: { session } } = await (await signedIn(name)).client.auth.getSession();
  const { stdout } = await promisify(execFile)('node', ['--no-warnings', '--experimental-strip-types', fileURLToPath(new URL('run-function.mjs', import.meta.url)), fn, JSON.stringify(body), JSON.stringify(answers), session.access_token]);
  return JSON.parse(stdout.trim().split('\n').at(-1));
}

/** After a draft, the next wishlist round is planned by a timed job. Trades are possible until it runs. */
export const planWishlistRound = league =>
  must('wishlist round', db.rpc('create_wishlist_draft_round', { p_league_id: league, p_round: ROUND, p_round_ended_at: inHours(-20), p_first_kickoff: inHours(46) }));

/** A wishlist draft that has run opens the market of its league. */
export const openMarket = league_id =>
  must('market', db.from('transfer_windows').insert({ league_id, round_number: ROUND - 1, opens_at: inHours(-0.1), closes_at: inHours(2) }));

/** A newspaper for a Clubhouse, as the timed job stores it. */
export const printPaper = (circle_id, headline, edition_date = new Date().toISOString().slice(0, 10)) =>
  must('paper', db.from('frontpage_editions').insert({ circle_id, headline, edition_date, deck: 'TEST_deck' }));

/** A league bet on the result of a match of its own, already closed, with everybody's answer. */
export async function makeMatchBet(league_id, owner, answers) {
  const match = 'TEST_bet_match';
  await must('match', db.from('fixtures').upsert({ id: match, forza_match_id: match, home_team: 'TEST_Reds', away_team: 'TEST_Blues', competition: 'TEST', kickoff_at: inHours(1), status: 'scheduled' }));
  const { id: template_id } = await must('kind of bet', db.from('bet_templates').upsert({ slug: 'match_result', title: 'Match result', answer_type: 'team_pick', scope_type: 'match' }, { onConflict: 'slug' }).select('id').single());
  const { client } = await signedIn(owner);
  const bet = await must('bet', client.from('bet_instances').insert({
    league_id, template_id, title: 'TEST_Reds or Blues', prompt: 'Who wins?', scope_type: 'match', scope_ref: match, reward_value: 5, reward_type: 'points', deadline_at: inHours(1),
    options: ['home', 'draw', 'away'].map(k => ({ key: `${match}_${k}`, label: k, meta: {} })),
  }).select('id').single());
  for (const [name, answer] of Object.entries(answers)) {
    const person = await signedIn(name);
    const squad = await must(`${name}'s team`, person.client.from('squads').select('id').match({ league_id, user_id: person.id }).single());
    const done = await must(`${name} answers`, person.client.rpc('submit_bet', { p_squad_id: squad.id, p_instance_id: bet.id, p_answer: `${match}_${answer}` }));
    if (done?.ok === false) throw new Error(`${name} answers: ${JSON.stringify(done)}`);
  }
  await must('bet closes', db.from('bet_instances').update({ status: 'closed', deadline_at: inHours(-2) }).eq('id', bet.id));
  return bet.id;
}
export const matchBetResult = change => must('result', db.from('fixtures').update(change).eq('id', 'TEST_bet_match'));
export const pointsIn = async (league_id, name) => {
  const { id } = await stored('person', 'users', 'username', name);
  return (await must('points', db.from('league_members').select('total_points').match({ league_id, user_id: id }).single())).total_points;
};

/** The next picks deadline, and a league whose tournament has none left. */
export async function deadlineIn(hours) {
  const deadline_at = inHours(hours);
  await must('deadline', db.from('matchday_deadlines').update({ deadline_at }).eq('matchday_id', MATCHDAY));
  return deadline_at;
}
export async function tournamentIsOver(league_id) {
  await must('tournament', db.from('tournaments').upsert({ forza_id: 'TEST_over', name: 'TEST_over', slug: 'test-over' }, { onConflict: 'forza_id' }));
  await must('league', db.from('leagues').update({ tournament_id: 'TEST_over' }).eq('id', league_id));
}
/** Everybody can make five bets a day. Those made so far were yesterday's. */
export async function aNewBettingDay() {
  for (const table of ['p2p_bets', 'p2p_challenges']) await must(table, db.from(table).update({ created_at: inHours(-25) }).gt('created_at', inHours(-24)));
}
/** Everybody makes bets in one tap. The tests of the forms of before switch it off in their Clubhouse: that of TEST_League, or another. */
export async function oneTap(on, circle_id) {
  circle_id ??= await testClubhouse();
  await must('one tap', on ? db.from('p2p_bet_circles').upsert({ circle_id }) : db.from('p2p_bet_circles').delete().eq('circle_id', circle_id));
}
/** The job that runs every five minutes: it closes the bets on a round that started, and pays the ones that are settled. */
export const settleRoundBets = () => must('round bets', db.rpc('settle_round_p2p_bets'));
/** Nobody decided a disputed duel or group bet in time; then the nightly jobs end it. */
export async function disputeTimeIsUp(question) {
  for (const table of ['p2p_challenges', 'p2p_bets']) await must(table, db.from(table).update({ dispute_deadline: inHours(-1) }).eq('question', question));
  for (const job of ['auto_void_stale_disputes', 'auto_void_stale_bet_disputes']) await must(job, db.rpc(job));
}
export const betTimeIsUp = question => must('bet', db.from('p2p_bets').update({ starts_at: inHours(-2), ends_at: inHours(-1) }).eq('question', question));

/**
 * A Clubhouse with a league of three (the paper leaves out everybody whose name starts with "test"),
 * after two rounds. Its only match is in five days.
 */
export async function makePaperRound() {
  await must('tournament', db.from('tournaments').upsert({ forza_id: 'TEST_paper', name: 'TEST_paper', slug: 'test-paper', status: 'active' }, { onConflict: 'forza_id' }));
  await must('match', db.from('fixtures').upsert({ id: 'TEST_paper_match', forza_match_id: 'TEST_paper_match', home_team: 'TEST_Reds', away_team: 'TEST_Blues', competition: 'TEST', tournament_id: 'TEST_paper', kickoff_at: inHours(5 * 24), status: 'scheduled' }));
  const owner = await signedIn('TEST_Ana');
  const circle = (await must('clubhouse', owner.client.rpc('create_circle', { p_name: 'TEST_Paper' }))).circle_id;
  const { id: league_id } = await must('league', db.from('leagues').insert({ name: 'TEST_PaperLeague', format: 'classic', tournament_id: 'TEST_paper', circle_id: circle, created_by: owner.id, join_code: 'TESTPAPER' }).select('id').single());
  await must('league', db.from('circle_leagues').upsert({ circle_id: circle, league_id }));
  // Rita was last after the first round and leads after the second.
  const people = { Rita: [10, 60], Rui: [30, 20], Zeca: [20, 15] };
  for (const [name, [first, second]] of Object.entries(people)) {
    const { data, error } = await db.auth.admin.createUser({ email: `${name.toLowerCase()}@clubhouse.test`, password: crypto.randomUUID(), email_confirm: true });
    if (error) throw error;
    await must('person', db.from('users').upsert({ id: data.user.id, username: name }));
    await must('member', db.from('league_members').upsert({ league_id, user_id: data.user.id, total_points: first + second, rank: { Rita: 1, Rui: 2, Zeca: 3 }[name] }, { onConflict: 'league_id,user_id' }));
  }
  await must('rounds', db.from('gazette_entries').insert([0, 1].map(round => ({
    league_id, entry_type: 'activity', headline: `Matchday ${round + 1}`, bullets: [], published_at: inHours(-200 + round * 100),
    full_data: { matchday_id: `TEST_paper-r${round + 1}`, scores: Object.entries(people).map(([username, pts]) => ({ username, pts: pts[round] })) },
  }))));
  return circle;
}
export const papersOf = circle_id => must('papers', db.from('frontpage_editions').select('headline, raw_input').eq('circle_id', circle_id));
export const paperMatchWas = days => must('match', db.from('fixtures').update({ kickoff_at: inHours(days * 24) }).eq('id', 'TEST_paper_match'));

/** A tennis group and a tournament that is not open yet. Ana is the app admin until `takeAway`. */
export async function tennisTournament(name, title) {
  const [admin, member] = await Promise.all(['TEST_Ana', 'TEST_Ben'].map(signedIn));
  await must('box', admin.client.rpc('create_player_box', { p_name: name, p_circle_id: await testClubhouse() }));
  const box = await must('box', db.from('player_boxes').select('id, invite_code, season_year').eq('name', name).single());
  await must('join', member.client.rpc('join_player_box_by_code', { p_invite_code: box.invite_code }));
  const { id } = await must('tournament', db.from('tennis_tournaments').insert({
    season_year: box.season_year, name: title, tournament_type: 'grand_slam', surface: 'hard', draw_size: 128,
    start_date: inHours(24).slice(0, 10), end_date: inHours(336).slice(0, 10), status: 'upcoming', sort_order: 99,
  }).select('id').single());
  await makeAppAdmin('TEST_Ana', true);
  return {
    box: box.id, id,
    stored: () => must('tournament', db.from('tennis_tournaments').select('*').eq('id', id).single()),
    winners: async () => (await must('trophies', db.from('trophy_ledger').select('user_id').eq('league_id', box.id))).map(t => t.user_id),
    // The other files count points of the same season, and trophies.
    takeAway: async () => {
      await makeAppAdmin('TEST_Ana', false);
      await must('trophies', db.from('trophy_ledger').delete().eq('meta->>event_key', id)); // in every group they share
      await must('cards', db.from('tennis_ace_cards').update({ used_tournament_id: null, used_at: null }).eq('used_tournament_id', id));
      for (const table of ['tennis_tournament_scores', 'tennis_qf_captains', 'tennis_rosters']) await must(table, db.from(table).delete().eq('tournament_id', id));
      await must('tournament', db.from('tennis_tournaments').delete().eq('id', id));
    },
  };
}

/** A Masters tournament as the calendar has it: 32 players, linked to the feed, the first match in `startsIn` hours. */
export async function mastersOnTheCalendar(name, { startsIn, external_id }) {
  const ben = await signedIn('TEST_Ben');
  const season_year = await must('season', db.rpc('current_season', { p_sport: 'tennis' }));
  const { id } = await must('tournament', db.from('tennis_tournaments').insert({
    season_year, name, tournament_type: 'masters_1000', surface: 'clay', draw_size: 32, external_id, status: 'upcoming', sort_order: 98,
    start_date: inHours(startsIn).slice(0, 10), end_date: inHours(startsIn + 170).slice(0, 10), roster_lock_at: inHours(startsIn),
  }).select('id').single());
  const row = (table, more = {}) => must(table, db.from(table).select('*').match({ tournament_id: id, ...more }));
  const change = more => must('tournament', db.from('tennis_tournaments').update(more).eq('id', id));
  return {
    id, change,
    status: async () => (await must('tournament', db.from('tennis_tournaments').select('*').eq('id', id).single())),
    players: async () => Object.fromEntries((await row('tennis_tournament_players')).map(p => [p.player_name, p])),
    bensSquad: async names => {
      const players = Object.fromEntries((await row('tennis_tournament_players')).map(p => [p.player_name, p.id]));
      const slots = ['p_tier1', 'p_tier2a', 'p_tier2b', 'p_tier3a', 'p_tier3b', 'p_tier4a', 'p_tier4b'];
      const { error } = await ben.client.rpc('submit_tennis_roster', { p_tournament_id: id, p_ace_card: null, ...Object.fromEntries(slots.map((slot, i) => [slot, players[names[i]]])) });
      return error?.message ?? 'saved';
    },
    bensPoints: async () => (await row('tennis_tournament_scores', { user_id: ben.id }))[0]?.total_points,
    startsNow: () => change({ roster_lock_at: inHours(-1) }),
    takeAway: async () => {
      for (const table of ['tennis_tournament_scores', 'tennis_rosters']) await must(table, db.from(table).delete().eq('tournament_id', id));
      await must('gazette', db.from('gazette_entries').delete().eq('full_data->>tournament_id', id));
      await must('trophies', db.from('trophy_ledger').delete().eq('meta->>event_key', id));
      await must('tournament', db.from('tennis_tournaments').delete().eq('id', id));
    },
  };
}

/** Three seasons that are over: a football league, a Formula 1 league and a tennis box, each with its own people. */
export async function endSeasons({ football, formula1, tennis }) {
  const YEAR = 2098;
  const ids = Object.fromEntries(await Promise.all(['TEST_Ana', 'TEST_Ben'].map(async name => [name, (await signedIn(name)).id])));
  const [admin, member] = await Promise.all(['TEST_Ana', 'TEST_Ben'].map(signedIn));
  const past = inHours(-24 * 10).slice(0, 10);

  const cup = 'test-finished-cup';
  await must('tournament', db.from('tournaments').upsert({ forza_id: cup, name: 'TEST_Cup', slug: cup, status: 'completed', starts_at: '2026-01-01', ends_at: past }, { onConflict: 'forza_id' }));
  const league = await makeLeague('TEST_Finished', 'classic', admin, [member]);
  await must('league', db.from('leagues').update({ tournament_id: cup }).eq('id', league.id));
  for (const [name, points] of Object.entries(football)) {
    await must('points', db.from('league_members').update({ total_points: points }).match({ league_id: league.id, user_id: ids[name] }));
  }

  const paddock = await makePaddock('TEST_Paddock_over', 'TEST_Ana', 'TEST_Ben');
  await must('season', db.from('f1_seasons').update({ ends_at: inHours(-24) }).eq('season', 2026));
  await must('season bets', db.from('f1_bets_year').upsert(Object.entries(formula1.bets).map(([name, picks]) => ({ user_id: ids[name], season: 2026, ...picks })), { onConflict: 'user_id,season' }));
  await must('season results', db.from('f1_year_results').update({ ...formula1.results, is_bets_locked: true }).eq('season', 2026));

  const { circle_id } = await must('clubhouse', db.from('leagues').select('circle_id').eq('id', league.id).single());
  await must('tennis season', db.from('tennis_seasons').upsert({ year: YEAR }));
  const box = await must('box', db.from('player_boxes').insert({ name: 'TEST_Box_over', created_by: admin.id, season_year: YEAR, circle_id }).select('id').single());
  await must('box members', db.from('player_box_members').upsert(Object.values(ids).map(user_id => ({ player_box_id: box.id, user_id }))));
  for (const [i, { type, ...points }] of tennis.entries()) {
    const { id } = await must('tennis tournament', db.from('tennis_tournaments').insert({ season_year: YEAR, name: `TEST_Open ${i}`, tournament_type: type, surface: 'hard', start_date: past, end_date: past, status: 'completed', sort_order: i }).select('id').single());
    await must('tennis points', db.from('tennis_tournament_scores').insert(Object.entries(points).map(([name, total_points]) => ({ user_id: ids[name], tournament_id: id, total_points }))));
  }
  return { paddock, clubhouse: circle_id };
}

/**
 * A league of three with duels, in a Clubhouse and a tournament of its own, for what happens when a round is settled.
 * Everybody starts with the same team: 11 on the pitch, then the bench in order.
 */
export const TEAM = ['gk1', 'd1', 'd2', 'd3', 'd4', 'm1', 'm2', 'm3', 'm4', 'f1', 'f2', 'gk2', 'd5', 'm5', 'f3'].map(p => `ts-${p}`);
export async function makeSettlingLeague() {
  const tournament = '990001'; // the database only takes totals for rounds of a numbered tournament
  const sport = await stored('sport', 'sports', 'slug', 'football');
  await makeFeedTournament(tournament, { name: 'TEST_Settle', sport_id: sport.id, sync_enabled: false });
  await must('players', db.from('players').upsert([...TEAM, 'ts-new'].map(id => ({
    id, name: id, club: 'TEST_Reds', tournament_id: tournament, price: 5, is_active: true, position: { g: 'GK', d: 'DEF', m: 'MID', f: 'FWD' }[id[3]] ?? 'FWD',
  }))));
  const names = ['TEST_Ana', 'TEST_Ben', 'TEST_Cleo'];
  const ids = Object.fromEntries(await Promise.all(names.map(async n => [n, (await stored('person', 'users', 'username', n)).id])));
  const owner = await signedIn('TEST_Ana');
  const circle_id = (await must('clubhouse', owner.client.rpc('create_circle', { p_name: 'TEST_Settling' }))).circle_id;
  const { id } = await must('league', db.from('leagues').insert({
    name: 'TEST_SettlingLeague', format: 'classic', tournament_id: tournament, circle_id, created_by: ids.TEST_Ana, join_code: 'TESTSETTLE', h2h_enabled: true,
  }).select('id').single());
  await must('members', db.from('league_members').upsert(names.map(n => ({ league_id: id, user_id: ids[n] })), { onConflict: 'league_id,user_id' }));
  const matchday = round => `${tournament}-r${round}`;
  await must('teams', db.from('squads').insert(names.map(n => ({
    league_id: id, user_id: ids[n], matchday_id: matchday(1), players: TEAM, starting_xi: TEAM.slice(0, 11), captain_id: 'ts-f1', initial_build_complete: true,
  }))));
  const person = name => ({ league_id: id, user_id: ids[name] });
  const matchId = match => `TEST_settle_${match}`;
  return {
    id, ids, matchday,
    team: (name, change) => must('team', db.from('squads').update(change).match(person(name))),
    /** The round is on: everybody is in it, and at kick-off the database keeps the teams as they are. */
    async kickOff(round, matches) {
      await must('teams', db.from('squads').update({ matchday_id: matchday(round) }).eq('league_id', id));
      await must('matches', db.from('fixtures').upsert(matches.map(m => ({
        id: matchId(m), forza_match_id: matchId(m), home_team: 'TEST_Reds', away_team: 'TEST_Blues', home_score: 1, away_score: 0, competition: 'TEST',
        tournament_id: tournament, matchday_id: matchday(round), round_number: round, kickoff_at: inHours(-4), status: 'scheduled',
      }))));
      for (const m of matches) await must('kick-off', db.from('fixtures').update({ status: 'live' }).eq('id', matchId(m)));
    },
    fullTime: match => must('full time', db.from('fixtures').update({ status: 'finished' }).eq('id', matchId(match))),
    numbers: (match, players) => must('numbers', db.from('player_match_stats').upsert(Object.entries(players).map(([p, stats]) =>
      ({ fixture_id: matchId(match), forza_match_id: matchId(match), player_id: `ts-${p}`, goals: 0, fantasy_points: 0, ...stats })), { onConflict: 'fixture_id,player_id' })),
    events: (match, events) => must('events', db.from('match_events').insert(events.map(([p, type, minute]) => ({ fixture_id: matchId(match), player_id: `ts-${p}`, type, minute, team: 'TEST_Reds' })))),
    /** The points program looks at a match, as after every update of the feed. Says how many teams it wrote. */
    pass: async (match, answers) => (await runFeed('calculate-scores', { fixture_id: matchId(match) }, answers)).updated_squads,
    async total(name, round) {
      const squad = await must('team', db.from('squads').select('id').match(person(name)).single());
      return must('total', db.from('fantasy_points').select('total, points_breakdown').match({ squad_id: squad.id, matchday_id: matchday(round) }).maybeSingle());
    },
    add: (table, row) => must(table, db.from(table).insert({ league_id: id, ...row })),
    insert: (table, row) => must(table, db.from(table).insert(row)),
    remove: (table, match) => must(table, db.from(table).delete().match(match)),
    rows: (table, match = { league_id: id }) => must(table, db.from(table).select('*').match(match)),
    change: change => must('league', db.from('leagues').update(change).eq('id', id)),
    // The files after this one count trophies.
    takeAway: () => must('trophies', db.from('trophy_ledger').delete().eq('league_id', id)),
  };
}

/** Ben has a tennis and a Formula 1 group of last season in his own Clubhouse, and one of each in the shared one. */
export async function groupsInTwoClubhouses() {
  const [{ client }, ana] = await Promise.all(['TEST_Ben', 'TEST_Ana'].map(signedIn));
  const club = await must('clubhouse', client.rpc('create_circle', { p_name: 'TEST_Club_groups' }));
  const [tennis, f1] = await Promise.all(['tennis', 'f1'].map(p_sport => must('season', db.rpc('current_season', { p_sport }))));
  const make = async (circle, where) => {
    const box = await must('box', client.rpc('create_player_box', { p_name: `TEST_Tennis_${where}`, p_circle_id: circle }));
    const paddock = await must('paddock', client.rpc('create_paddock', { p_name: `TEST_F1_${where}`, p_circle_id: circle }));
    if (where === 'elsewhere') { // Ana is in the shared Clubhouse too
      await must('join', ana.client.rpc('join_player_box_by_code', { p_invite_code: box.invite_code }));
      const { invite_code } = await must('paddock', db.from('paddocks').select('invite_code').eq('id', paddock).single());
      await must('join', ana.client.rpc('join_paddock_by_code', { p_code: invite_code }));
    }
    await must('last season', db.from('player_boxes').update({ season_year: tennis - 1 }).eq('id', box.player_box_id));
    await must('last season', db.from('paddocks').update({ season: f1 - 1 }).eq('id', paddock));
  };
  await make(await testClubhouse(), 'elsewhere');
  await make(club.circle_id, 'here');
  // Ana's own group in the shared Clubhouse.
  const opened = [];
  const openGroup = async (sport, name, over = false) => {
    opened.push(name);
    const [table, key, members, season] = sport === 'f1' ? ['paddocks', 'paddock_id', 'paddock_members', f1] : ['player_boxes', 'player_box_id', 'player_box_members', tennis];
    const club = await testClubhouse();
    await must('group', ana.client.rpc(sport === 'f1' ? 'create_paddock' : 'create_player_box', { p_name: name, p_circle_id: club }));
    const { id } = await must('group', db.from(table).select('id').eq('name', name).single());
    if (over) await must('last season', db.from(table).update({ [sport === 'f1' ? 'season' : 'season_year']: season - 1 }).eq('id', id));
    return { club, members: async () => (await must('members', db.from(members).select('user_id').eq(key, id))).length };
  };
  // A browser without a memory opens the newest Clubhouse, and for the other files that is the shared one.
  const takeAway = async () => {
    for (const table of ['player_boxes', 'paddocks']) {
      await must(table, db.from(table).delete().eq('circle_id', club.circle_id));
      await must(table, db.from(table).delete().like('name', 'TEST_%_elsewhere'));
      await must(table, db.from(table).delete().in('name', opened));
    }
    await must('clubhouse', db.from('circles').delete().eq('id', club.circle_id));
  };
  return { club: club.circle_id, tennis, f1, openGroup, takeAway };
}
