// What arrives from the data provider: matches, squads and injuries. The functions are the real ones,
// the provider's answers are made up (run-function.mjs). They play in tournaments of their own.
import { test, expect } from '@playwright/test';
import { feedRow, feedRows, makeFeedTournament, runFeed } from './football.js';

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
