// Settling a round: the one time the points program writes totals that never change again.
// The program and the database are the real ones; the matches are made up. round.spec.js plays the ordinary case.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { makeSettlingLeague, TEAM } from './football.js';

test.describe.configure({ mode: 'serial' });

const played = { minutes_played: 90 }; // 2 points
const everybody = Object.fromEntries(TEAM.map(p => [p.slice(3), played]));
let league;

test.beforeAll(async () => {
  requireSettings();
  league = await makeSettlingLeague();
});
test.afterAll(() => league?.takeAway());

const totals = async round => Object.fromEntries(await Promise.all(Object.keys(league.ids).map(async n => [n, (await league.total(n, round))?.total])));
const feed = async (round, key) => (await league.rows('gazette_entries')).filter(e => e.full_data[key] === league.matchday(round));

test('while one program settles a round, a second one leaves it alone', async () => {
  // Ana's captain m1 did not play. d5 comes in: the first on the bench is a second goalkeeper.
  await league.team('TEST_Ana', { captain_id: 'ts-m1' });
  await league.kickOff(1, ['one']);
  const { TEST_Ana, TEST_Ben, TEST_Cleo } = league.ids;
  await league.add('h2h_schedule', { matchday_id: league.matchday(1), home_user_id: TEST_Ana, away_user_id: TEST_Ben, is_bye: false });
  await league.add('h2h_schedule', { matchday_id: league.matchday(1), is_bye: true, bye_user_id: TEST_Cleo });
  await league.numbers('one', { ...everybody, m1: { minutes_played: 0 }, f1: { minutes_played: 90, goals: 1 } });
  expect(await league.pass('one')).toBe(3);
  await league.fullTime('one');

  const claim = { matchday_id: league.matchday(1) };
  await league.insert('round_freeze_locks', { ...claim, locked_by_fixture_id: 'TEST_settle_one' });
  expect(await league.pass('one')).toBe(0);
  expect((await league.total('TEST_Ana', 1)).points_breakdown.effective_xi).toBeUndefined();
  await league.remove('round_freeze_locks', claim);
});

test('if the totals cannot be saved, the round is settled by the next try', async () => {
  expect(await league.pass('one', { '/rest/v1/fantasy_points': 500 })).toBe(0);
  expect(await league.rows('round_freeze_locks', { matchday_id: league.matchday(1) })).toEqual([]);
  expect(await league.pass('one')).toBe(3);
  // Ten others 2 each, and f1 (2 + 4) twice.
  expect(await totals(1)).toEqual({ TEST_Ana: 32, TEST_Ben: 32, TEST_Cleo: 32 });
  expect(await league.pass('one')).toBe(0);
});

test('a drawn duel gives two points each and no trophy, a round without a duel counts as won', async () => {
  const [duel, rest] = (await league.rows('h2h_schedule')).sort((a, b) => a.is_bye - b.is_bye);
  expect(duel).toMatchObject({ home_score: 32, away_score: 32, home_h2h_pts: 2, away_h2h_pts: 2 });
  expect(rest).toMatchObject({ home_h2h_pts: 5 });
  expect(rest.resolved_at).not.toBeNull();
  expect((await league.rows('trophy_ledger')).map(t => t.user_id)).toEqual([league.ids.TEST_Cleo]);
});

test('a settled round is in the league news once, and a copy is kept', async () => {
  const [news, ...more] = await feed(1, 'matchday_id');
  expect(more).toEqual([]);
  expect(news.bullets).toHaveLength(3);
  const duels = await feed(1, 'h2h_matchday_id');
  expect(duels.map(e => [...e.bullets].sort())).toEqual([['TEST_Ana 32 pts drew TEST_Ben 32 pts  +2', 'TEST_Cleo — BYE  +5']]);
  const [copy, ...copies] = await league.rows('round_backups', { matchday_id: league.matchday(1) });
  expect(copies).toEqual([]);
  expect(copy.squads_snapshot.map(s => s.username).sort()).toEqual(['TEST_Ana', 'TEST_Ben', 'TEST_Cleo']);
  expect(copy.fantasy_points_snapshot.map(p => p.total)).toEqual([32, 32, 32]);
});

test('someone whose captain did not play is told once that the double moved', async ({ browser }, info) => {
  const told = (await league.rows('league_notifications')).filter(n => n.notification_type === 'captain_moved');
  expect(told.map(n => n.user_id)).toEqual([league.ids.TEST_Ana]);
  const [ana, ben] = await openAnaAndBen(browser, info);
  await ben.context.close();
  await signIn(ana);
  await ana.page.goto(`/league/${league.id}?tab=table`);
  await ana.page.getByRole('button', { name: /^Notifications/ }).filter({ visible: true }).click();
  await expect(ana.page.getByRole('button').filter({ hasText: 'Your captain did not play', visible: true }).last()).toBeVisible();
  expect(ana.problems).toEqual([]);
  await ana.context.close();
});

test('who already changed the team for the next round is scored with the team that played', async () => {
  await league.team('TEST_Ana', { captain_id: 'ts-d1' });
  await league.kickOff(2, ['two', 'three']);
  await league.numbers('two', { ...everybody, f1: { minutes_played: 90, goals: 1 }, new: { minutes_played: 90, goals: 3 } });
  await league.numbers('three', { m5: played });
  await league.pass('two');
  // Ana's team at kick-off is kept by the database; for Ben only the last look at the round is left.
  const next = { matchday_id: league.matchday(3), players: TEAM.map(p => (p === 'ts-f1' ? 'ts-new' : p)), starting_xi: [...TEAM.slice(0, 9), 'ts-new', 'ts-f2'], captain_id: 'ts-new' };
  await league.team('TEST_Ana', next);
  await league.team('TEST_Ben', { ...next, captain_id: 'ts-f1' });
  await league.remove('squad_matchday_snapshots', { league_id: league.id, user_id: league.ids.TEST_Ben });
  // Cleo made four transfers too many in a league where each costs more than the last, and played Max Cap.
  await league.add('league_config', { config_key: 'transfer_penalty', config_value: [1, 2, 4] });
  await league.team('TEST_Cleo', { penalty_transfers: { [league.matchday(2)]: 4 }, captain_id: 'ts-d1' });
  await league.add('chips_used', { user_id: league.ids.TEST_Cleo, chip_type: 'max_cap', matchday_id: league.matchday(2) });
  // The feed has just written match two again, with 0 points for everybody. Match three is looked at last.
  await league.numbers('two', { ...everybody, f1: { minutes_played: 90, goals: 1 }, new: { minutes_played: 90, goals: 3 } });
  for (const match of ['two', 'three']) await league.fullTime(match);
  await league.pass('three');
  // The eleven 26, and the captain once more: d1 2 for Ana, f1 6 for Ben. Max Cap picks f1 for Cleo, who pays 1 + 2 + 4 + 4.
  expect(await totals(2)).toEqual({ TEST_Ana: 28, TEST_Ben: 32, TEST_Cleo: 21 });
  expect((await league.total('TEST_Cleo', 2)).points_breakdown).toMatchObject({ is_max_cap: true, effective_captain_id: 'ts-f1', transfer_penalty_deduction: 11 });
});

test('a team without a line-up gets a valid one: one goalkeeper and somebody in every position', async () => {
  const twoKeepersFirst = ['gk1', 'gk2', 'd1', 'd2', 'd3', 'd4', 'd5', 'm1', 'm2', 'm3', 'm4', 'm5', 'f1', 'f2', 'f3'].map(p => `ts-${p}`);
  await league.team('TEST_Ana', { players: twoKeepersFirst, starting_xi: [], captain_id: 'ts-gk1' });
  await league.kickOff(3, ['four']);
  await league.numbers('four', everybody);
  const eleven = async kind => (await league.total('TEST_Ana', 3)).points_breakdown[kind].map(p => p.slice(3)).sort();
  const valid = ['d1', 'd2', 'd3', 'd4', 'd5', 'f1', 'gk1', 'm1', 'm2', 'm3', 'm4'];
  await league.pass('four'); // while the match is on
  expect(await eleven('live_xi')).toEqual(valid);
  await league.fullTime('four');
  await league.pass('four');
  expect(await eleven('effective_xi')).toEqual(valid);
  expect((await league.total('TEST_Ana', 3)).total).toBe(24);
});

test('a match without numbers from the feed is scored from its events', async () => {
  await league.team('TEST_Ben', { players: TEAM, starting_xi: TEAM.slice(0, 11), captain_id: 'ts-f1' });
  await league.kickOff(4, ['five']);
  await league.events('five', [['f1', 'goal', '10'], ['f1', 'sub_off', '70'], ['f2', 'assist', '10'], ['f2', 'sub_off', '45'], ['m1', 'red', '30']]);
  await league.pass('five');
  // f1 (2 + 4) twice, f2 1 + 3, m1 sent off -3.
  expect((await league.total('TEST_Ben', 4)).total).toBe(13);
});

test('an archived league gets no more points', async () => {
  await league.change({ archived: true });
  expect(await league.pass('five')).toBe(0);
  await league.change({ archived: false });
});
