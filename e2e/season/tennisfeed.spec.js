// A tennis tournament nobody has to look after: from the draw to the champion by the timed job alone.
// The function and the database are the real ones; the provider's answers are made up (run-function.mjs).
// Number n is seed n, and the lower number always wins.
import { test, expect } from '@playwright/test';
import { adminAlerts, mastersOnTheCalendar, runFeed } from './football.js';

test.describe.configure({ mode: 'serial' });

const [FEED, NAME] = [990077, `TEST Masters ${Date.now()}`]; // told alerts stay for a week
const player = n => ({ id: 990000 + n, name: `TEST_Seed ${n}`, countryAcr: 'POR' });
/** The matches of the first rounds, with their winners. */
function played(rounds, change = m => m) {
  let left = Array.from({ length: 32 }, (_, i) => i + 1);
  const matches = [];
  for (let round = 1; round <= rounds; round++) {
    const half = left.slice(0, left.length / 2);
    half.forEach((n, i) => matches.push(change({
      player1Id: player(left[left.length - 1 - i]).id, player2Id: player(n).id, player1: player(left[left.length - 1 - i]), player2: player(n),
      match_winner: player(n).id, result_type: 'completed', date: new Date(Date.UTC(2030, 4, round)).toISOString(),
    }, round, n)));
    left = half;
  }
  return matches;
}
const DRAW = played(1).map(m => ({ ...m, match_winner: null, seed1: null, seed2: String(m.player2Id - 990000) }));
/** The feed leaves out the seed of some players. */
const without = (...seeds) => DRAW.map(m => ({ ...m, seed2: seeds.includes(m.seed2) ? null : m.seed2 }));
const job = ({ draw = DRAW, results = [] } = {}) => runFeed('sync-tennis-results', {}, {
  [`/tennis/v2/atp/fixtures/tournament/${FEED}`]: { data: draw },
  [`/tennis/v2/atp/tournament/results/${FEED}`]: { data: { singles: results } },
});
let masters;

test.beforeAll(async () => { masters = await mastersOnTheCalendar(NAME, { startsIn: 24 * 9, external_id: FEED }); });
test.afterAll(() => masters?.takeAway());

test('nothing happens until the draw is out, and the admin hears of it the day before', async () => {
  await job();
  expect(Object.keys(await masters.players())).toHaveLength(0); // nine days before the start: too early
  await masters.change({ start_date: new Date(Date.now() + 12 * 3600_000).toISOString().slice(0, 10), roster_lock_at: new Date(Date.now() + 12 * 3600_000).toISOString() });
  await job({ draw: DRAW.slice(0, 3) });
  expect(await masters.status()).toMatchObject({ status: 'upcoming' });
  expect((await adminAlerts()).filter(a => a.includes(`The draw of ${NAME} is not complete`))).toHaveLength(1);
});

test('when the draw is out the squads open, with the players in their tiers', async () => {
  const lock = (await masters.status()).roster_lock_at;
  await job({ draw: without('4') });
  expect(await masters.status()).toMatchObject({ status: 'roster_open', roster_lock_at: lock });
  const players = await masters.players();
  expect(Object.keys(players)).toHaveLength(32);
  expect([1, 5, 10, 11, 16, 17].map(n => players[`TEST_Seed ${n}`].tier)).toEqual([1, 2, 2, 3, 3, 4]);
  expect(await masters.bensSquad([1, 5, 6, 11, 12, 17, 18].map(n => `TEST_Seed ${n}`))).toBe('saved');
});

test('a seed the feed leaves out: the admin hears of it, and a seed once known stays', async () => {
  expect((await adminAlerts()).filter(a => a.includes(`Nobody in the draw of ${NAME} has seed 4`))).toHaveLength(1);
  expect((await masters.players())['TEST_Seed 4']).toMatchObject({ seed: null, tier: 4 });
  await job({ draw: without('5', '16') }); // the next run, before the start: now it knows 4, but not 5 and 16
  const players = await masters.players();
  expect(players['TEST_Seed 4']).toMatchObject({ seed: 4, tier: 1 });
  expect(players['TEST_Seed 5']).toMatchObject({ seed: 5, tier: 2 });
  expect(players['TEST_Seed 16']).toMatchObject({ seed: 16, tier: 3 });
  expect(await masters.status()).toMatchObject({ status: 'roster_open' });
});

test('at the first match the squads close, and wins count for who is still in', async () => {
  await masters.startsNow();
  await job({ results: played(1).slice(0, 8) });
  expect(await masters.status()).toMatchObject({ status: 'in_progress' });
  expect(await masters.bensSquad([2, 5, 6, 11, 12, 17, 18].map(n => `TEST_Seed ${n}`))).not.toBe('saved');
  const players = await masters.players();
  expect(players['TEST_Seed 1']).toMatchObject({ rounds_won: 1, eliminated: false, round_reached: null });
  expect(players['TEST_Seed 32']).toMatchObject({ rounds_won: 0, eliminated: true, round_reached: 'r32' });
  expect(players['TEST_Seed 16']).toMatchObject({ rounds_won: 0, eliminated: false });
});

test('with eight left the captain window opens; giving up counts as losing, and who never played is out', async () => {
  // Seed 9 gave up against seed 8. A lucky loser took the place of seed 17, who is still on the list.
  const stand = (m, round, n) => {
    if (round === 2 && n === 8) return { ...m, result_type: 'retired' };
    return round === 1 && n === 16 ? { ...m, player1Id: 990099, player1: { id: 990099, name: 'TEST_Lucky', countryAcr: 'POR' } } : m;
  };
  await job({ results: played(2, stand) });
  expect(await masters.status()).toMatchObject({ status: 'qf_captain_open' });
  const players = await masters.players();
  expect(players['TEST_Seed 9']).toMatchObject({ rounds_won: 1, eliminated: true, round_reached: 'r16' });
  expect(players['TEST_Seed 17']).toMatchObject({ rounds_won: 0, eliminated: true });
  expect(players.TEST_Lucky).toMatchObject({ rounds_won: 0, eliminated: true, tier: 4 });
  expect(Object.values(players).filter(p => !p.eliminated)).toHaveLength(8);
});

test('the champion ends it, and the points are right', async () => {
  const { ok, results } = await job({ results: played(5) });
  expect({ ok, ...results.find(r => r.tournament === NAME) }).toMatchObject({ ok: true, scored: 1 });
  expect((await masters.players())['TEST_Seed 1']).toMatchObject({ rounds_won: 5, eliminated: false, round_reached: 'champion' });
  expect(await masters.status()).toMatchObject({ status: 'completed' });
  // Seed 1 won 5 rounds (2 each), 5 and 6 two (3 each), 11 and 12 one (4 each), 17 and 18 none.
  expect(await masters.bensPoints()).toBe(10 + 6 + 6 + 4 + 4);
});
