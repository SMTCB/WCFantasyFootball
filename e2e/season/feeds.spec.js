// What arrives from the data provider: matches, squads and injuries. The functions are the real ones,
// the provider's answers are made up (run-function.mjs). They play in tournaments of their own.
import { test, expect } from '@playwright/test';
import { adminAlerts, feedRow, feedRows, makeFeedTournament, runFeed } from './football.js';

test.describe.configure({ mode: 'serial' });

const CUP = 'TEST_CUP'; // the feed runs for this one
const WORLD = 'TEST_WORLD'; // some of the same people play here too
const match = (id, round, kickoff_at, more = {}) =>
  ({ id, round, kickoff_at, status: 'before', home_team: { id: 't1', name: 'TEST_Reds' }, away_team: { id: 't2', name: 'TEST_Blues' }, ...more });
const person = (id, last_name) => ({ id, last_name, position: 'defender' });
const REDS = [person('p1', 'TEST_Ruiz'), person('p2', 'TEST_Roy')];
const BLUES = [person('p3', 'TEST_Bell'), person('p4', 'TEST_Bo')];

test.beforeAll(async () => {
  await makeFeedTournament(CUP);
  await makeFeedTournament(WORLD);
});

const matches = list => runFeed('sync-fixtures', CUP, { [`/v1/tournaments/${CUP}/matches`]: { matches: list } });
const squads = (reds, blues, cup = CUP) => runFeed('sync-players', cup, { '/v1/teams/t1/squad': { players: reds }, '/v1/teams/t2/squad': blues.length ? { players: blues } : 500 });
const injuries = (reds, blues) => runFeed('sync-player-status', CUP, { '/v2/teams/t1/unavailable_players': reds, '/v2/teams/t2/unavailable_players': blues });
const player = (id, cup = CUP) => feedRow('players', `fp-${id}-${cup}`);
const status = async (id, cup = CUP) => (await feedRow('player_status', `fp-${id}-${cup}`, 'player_id'))?.status ?? 'fit';
const deadline = async round => new Date((await feedRow('matchday_deadlines', `${CUP}-r${round}`, 'matchday_id')).deadline_at).toISOString();

test('new matches and changed kick-off times arrive, and the deadline is the first kick-off', async () => {
  await matches([match('m1', 1, '2030-01-10T20:00:00.000Z'), match('m2', 1, '2030-01-10T17:45:00.000Z')]);
  expect((await feedRows('fixtures', CUP)).map(f => f.id).sort()).toEqual(['f-m1', 'f-m2']);
  expect(await deadline(1)).toBe('2030-01-10T17:45:00.000Z');

  // The early match moves, another starts before both (with its time written another way), and a new round comes in.
  await matches([
    match('m1', 1, '2030-01-10T20:00:00.000Z', { status: 'live', score: { current: [2, 1] } }), match('m2', 1, '2030-01-11T17:45:00.000Z'),
    match('m3', 1, '2030-01-10T17:30:00+01:00'), match('m4', 2, '2030-01-17T20:00:00.000Z'),
  ]);
  const stored = Object.fromEntries((await feedRows('fixtures', CUP)).map(f => [f.id, f]));
  expect(Object.keys(stored).sort()).toEqual(['f-m1', 'f-m2', 'f-m3', 'f-m4']);
  expect(new Date(stored['f-m2'].kickoff_at).toISOString()).toBe('2030-01-11T17:45:00.000Z');
  expect(stored['f-m1']).toMatchObject({ status: 'live', home_score: 2, away_score: 1 });
  expect(await deadline(1)).toBe('2030-01-10T16:30:00.000Z');
  expect(await deadline(2)).toBe('2030-01-17T20:00:00.000Z');
});

test('who left a club leaves the market, but not a whole club whose list did not arrive', async () => {
  await squads(REDS, BLUES);
  for (const id of ['p1', 'p2', 'p3', 'p4']) expect((await player(id)).is_active, id).toBe(true);
  await squads([REDS[0]], []); // Roy left the Reds; the list of the Blues fails
  expect((await player('p1')).is_active).toBe(true);
  expect((await player('p2')).is_active).toBe(false);
  expect((await player('p3')).is_active).toBe(true);
  expect((await player('p4')).is_active).toBe(true);
});

test('an injury is marked in the tournament it was asked for, and goes when the player is back', async () => {
  // The same people in the other tournament, written last.
  await runFeed('sync-fixtures', WORLD, { [`/v1/tournaments/${WORLD}/matches`]: { matches: [match('w1', 1, '2030-06-10T20:00:00.000Z')] } });
  await squads(REDS, BLUES, WORLD);
  await matches([match('m1', 1, '2030-01-10T20:00:00.000Z')]);
  await squads(REDS, BLUES);

  const knee = id => ({ absences: [{ player: { id }, display_reason: 'Knee injury', expected_return: { type: 'estimated_date', returns_on: '2030-02-01' } }] });
  await injuries(knee('p1'), knee('p3'));
  expect([await status('p1'), await status('p2'), await status('p3')]).toEqual(['out', 'fit', 'out']);
  expect([await status('p1', WORLD), await status('p3', WORLD)]).toEqual(['fit', 'fit']);

  await injuries({}, 500); // Ruiz is back; nothing is known about the Blues
  expect(await status('p1')).toBe('fit');
  expect(await status('p3')).toBe('out');
});

test('next year the competition is a new one, and last season stays as it was', async () => {
  // The provider uses the same number every year. Digits only, as round names in the database need.
  const [LAST, NEXT] = ['990012', '9900122031'];
  const feed = (cup, list) => runFeed('sync-fixtures', cup, { '/v1/tournaments/990012/matches': { matches: list } });
  const squad = (cup, reds) => runFeed('sync-players', cup, { '/v1/teams/t1/squad': { players: reds }, '/v1/teams/t2/squad': { players: BLUES } });
  await makeFeedTournament(LAST, { name: 'TEST_League 2030-31', slug: 'test-league-3031', starts_at: '2030-08-15T00:00:00Z', ends_at: '2031-05-31T00:00:00Z' });
  const last = [match('l1', 1, '2030-08-20T18:00:00.000Z', { status: 'after', score: { current: [3, 0] } }), match('l2', 38, '2031-05-30T18:00:00.000Z', { status: 'after', score: { current: [1, 1] } })];
  await feed(LAST, last);
  await squad(LAST, REDS);
  const [before, rounds] = [await feedRows('fixtures', LAST), await feedRows('matchday_deadlines', LAST)];
  expect(before).toHaveLength(2);

  // A final moved past the last day is still last season. Everything after the summer is not.
  const late = match('l3', 38, '2031-06-10T18:00:00.000Z');
  await feed(LAST, [...last, late, match('n1', 1, '2031-08-19T18:00:00.000Z'), match('n2', 38, '2032-05-29T18:00:00.000Z')]);
  expect((await feedRows('fixtures', LAST)).map(f => f.id).sort()).toEqual(['f-l1', 'f-l2', 'f-l3']);
  expect((await feedRows('fixtures', NEXT)).map(f => [f.id, f.matchday_id, f.competition]).sort()).toEqual([
    ['f-n1', '9900122031-r1', 'TEST_League 2031-32 · Round 1'], ['f-n2', '9900122031-r38', 'TEST_League 2031-32 · Round 38']]);
  expect(await feedRow('tournaments', NEXT, 'forza_id')).toMatchObject({ name: 'TEST_League 2031-32', provider_tournament_id: LAST, sync_enabled: true, available_for_league_creation: false });

  // From then on the provider only gives the new season, to whichever of the two asks.
  const started = [match('n1', 1, '2031-08-19T18:00:00.000Z', { status: 'live', score: { current: [0, 1] } }), match('n2', 38, '2032-05-29T18:00:00.000Z')];
  await feed(LAST, started);
  await feed(NEXT, started);
  expect(await feedRow('fixtures', 'f-n1')).toMatchObject({ tournament_id: NEXT, status: 'live', away_score: 1 });
  expect((await feedRows('fixtures', LAST)).filter(f => f.id !== 'f-l3').sort((a, b) => a.id.localeCompare(b.id))).toEqual(before.sort((a, b) => a.id.localeCompare(b.id)));
  expect((await feedRows('matchday_deadlines', LAST)).sort((a, b) => a.matchday_id.localeCompare(b.matchday_id))).toEqual(rounds.sort((a, b) => a.matchday_id.localeCompare(b.matchday_id)));

  // A summer signing plays in the new season only. A ban in this competition counts, one in another does not.
  const ban = (id, cup) => ({ player: { id }, upcoming_matches: [{ id: 'n9', tournament: { id: cup } }] });
  for (const cup of [NEXT, LAST]) await squad(cup, [REDS[0], person('p9', 'TEST_New')]);
  expect(await feedRow('players', `fp-p9-${NEXT}`)).toMatchObject({ is_active: true });
  expect(await feedRow('players', `fp-p9-${LAST}`)).toBeNull();
  expect(await feedRow('players', `fp-p2-${LAST}`)).toMatchObject({ is_active: true }); // he left, but not last season
  await runFeed('sync-player-status', NEXT, { '/v2/teams/t1/unavailable_players': { suspensions: [ban('p1', '990012')] }, '/v2/teams/t2/unavailable_players': { suspensions: [ban('p3', '7')] } });
  expect([await status('p1', NEXT), await status('p3', NEXT)]).toEqual(['out', 'fit']);

  // Whoever runs the app is told once that a season is waiting for prices.
  expect((await adminAlerts()).filter(a => a.includes('TEST_League 2031-32'))).toHaveLength(1);
});
