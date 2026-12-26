// One whole round, from building a team to the settled table: Ana on a computer, Ben on a phone,
// real sign-in, real transfers, the real scoring function. Only the matches are made up (football.js).
//
// The points below are worked out by hand from the scoring rules, not with the app's own code:
//   playing 1, an hour or more 1 extra, goal by a forward 4, assist 3, clean sheet for a defender 4,
//   two saves 1, yellow card -1, red card -3. The captain counts double.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { deadlinePasses, fullTime, kickOff, leaguePath, lineUp, nextRoundOpens, putRoundOnTheCalendar, report, settleRound, signedIn } from './football.js';

test.describe.configure({ mode: 'serial' });

// "Seed EPL Player <number>". Nobody is in both teams. The first eleven that fit start.
const TEAMS = {
  Ben: { keepers: [10, 20], defenders: [63, 72, 73, 81, 82], midfielders: [36, 45, 46, 54, 55], forwards: [19, 27, 37], captain: 19 },
  Ana: { keepers: [30, 90], defenders: [11, 12, 21, 22, 91], midfielders: [56, 64, 65, 84, 85], forwards: [28, 38, 47], captain: 28 },
};
const full = { minutes_played: 90 };

let ana, ben, league;

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  await putRoundOnTheCalendar();
  league = await leaguePath('TEST_League');
  [ana, ben] = await openAnaAndBen(browser, info);
});
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const p of [ana, ben]) if (p) await p.page.screenshot({ path: info.outputPath(`${p.name}.png`) });
});
test.afterAll(async () => {
  await ana?.context.close();
  await ben?.context.close();
});

const open = async (p, tab) => {
  await p.page.goto(league);
  await p.page.getByRole('tab', { name: tab, exact: true }).click();
};
const openWeekTable = async p => {
  await open(p, 'Table');
  await p.page.getByRole('button', { name: 'This week' }).click();
};
const tableRow = (p, name) => p.page.getByRole('table', { name: 'League table' }).getByRole('row').filter({ hasText: name });
// Place, manager, points this week, points in total.
const expectTable = async (p, rows) => {
  for (const [name, week, total] of rows) {
    await expect(tableRow(p, name).getByRole('cell').nth(2)).toHaveText(String(week));
    await expect(tableRow(p, name).getByRole('cell').nth(3)).toHaveText(String(total));
  }
  await expect(p.page.getByRole('table', { name: 'League table' }).getByRole('row').nth(1)).toContainText(rows[0][0]);
};
const pointsThisWeek = p => p.page.getByTestId('my-team-view').getByText('pts this week').locator('xpath=preceding-sibling::*[1]');
// A shirt reads "28 SEE" on the computer and "19 —" or "19 10" (points) on the phone; the bench adds a
// position. A bare number would also match a date like 28/12.
const onThePitch = (p, number) => p.page.getByTestId('my-team-view').getByRole('button', { name: new RegExp(`(^|\\s)${number} (—|-?\\d+$|(SEE|GK|DEF|MID|FWD)\\b)`) }).first();

// The armband on the player's shirt, and on nobody else's.
const expectCaptain = async (p, number) => {
  const armband = p.page.getByTestId('my-team-view').getByText('C', { exact: true }).filter({ visible: true });
  await expect(armband).toHaveCount(1);
  await expect(onThePitch(p, number).getByText('C', { exact: true })).toBeVisible();
};

async function buildTeam(p, team) {
  await open(p, 'Market');
  const market = p.page.getByTestId('market-panel');
  for (const number of [...team.keepers, ...team.defenders, ...team.midfielders, ...team.forwards]) {
    await market.getByPlaceholder('Search player name…').fill(`Seed EPL Player ${number}`);
    await market.getByTestId('market-row').filter({ hasText: `Seed EPL Player ${number}` }).getByRole('button', { name: 'BUY', exact: true }).click();
  }
  await market.getByRole('button', { name: 'Confirm transfers' }).click();
  await expect(p.page.getByText('Transfers confirmed: 15 changes.')).toBeVisible({ timeout: 60_000 });
}
async function makeCaptain(p, number) {
  await onThePitch(p, number).click();
  await p.page.getByRole('button', { name: 'Make captain' }).click();
}

test('Ana and Ben sign in and build a team', async () => {
  test.setTimeout(120_000);
  await Promise.all([[ana, TEAMS.Ana], [ben, TEAMS.Ben]].map(async ([p, team]) => {
    await signIn(p);
    await buildTeam(p, team);
  }));
});

test('they pick a captain, and the choice is kept', async () => {
  for (const [p, team] of [[ana, TEAMS.Ana], [ben, TEAMS.Ben]]) {
    await open(p, 'My team');
    await expect(p.page.getByTestId('my-team-view').getByText('Round 2', { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await makeCaptain(p, team.captain);
    // The armband moves at once, but the choice is only saved when the player's card closes (CAPTAIN-SAVE-1).
    await expect(p.page.getByRole('button', { name: /Make captain|Current captain/ })).toHaveCount(0);
    await expectCaptain(p, team.captain);
    await p.page.reload();
    await expectCaptain(p, team.captain);
  }
});

test('only the league admin changes how many transfers are free', async () => {
  const id = league.split('/').pop();
  for (const [name, limit, stays] of [['TEST_Ben', 9, 6], ['TEST_Ana', 1, 1]]) {
    const { client } = await signedIn(name);
    const setting = () => client.from('league_config').select('config_value').match({ league_id: id, config_key: 'transfers_per_round' }).single();
    await client.from('league_config').update({ config_value: limit }).match({ league_id: id, config_key: 'transfers_per_round' });
    expect((await setting()).data.config_value, `after ${name}`).toBe(stays);
  }
});

test('an extra transfer shows what it costs before it is confirmed', async () => {
  await open(ben, 'Market');
  const market = ben.page.getByTestId('market-panel');
  // Two from his bench: the first is free, the second costs 4 points. It comes off at the final count.
  for (const [out, into] of [[20, 40], [37, 9]]) {
    for (const [number, button] of [[out, 'SELL'], [into, 'BUY']]) {
      await market.getByPlaceholder('Search player name…').fill(`Seed EPL Player ${number}`);
      await market.getByTestId('market-row').filter({ has: ben.page.getByTestId('market-row-name').getByText(new RegExp(`Player ${number}$`, 'i')) }).getByRole('button', { name: button, exact: true }).click();
    }
    await expect(ben.page.getByText('-4pt cost')).toHaveCount(into === 9 ? 1 : 0);
  }
  await market.getByRole('button', { name: 'Confirm transfers' }).click();
  await expect(ben.page.getByText('Transfers confirmed: 2 changes.')).toBeVisible({ timeout: 30_000 });
});

test('at kick-off the market shuts and a player on the pitch cannot become captain', async () => {
  await deadlinePasses();
  await kickOff('EF');
  await open(ben, 'My team');
  await makeCaptain(ben, 82); // plays for E
  await expect(ben.page.getByText(/their match has already started/)).toBeVisible();
  await expectCaptain(ben, 19);

  await open(ben, 'Market');
  const market = ben.page.getByTestId('market-panel');
  await expect(market.getByText('Window closed').first()).toBeVisible();
});

test('a goal by the captain shows up on both screens when they look again', async () => {
  await openWeekTable(ana);
  await open(ben, 'My team');
  // Half-time in E against F. Ben has 10 and 82 at E and his captain 19 at F; Ana has 11 and 91 at F.
  await report('EF', n => ({
    10: { minutes_played: 45, saves: 2 },            // 1 + 1 = 2
    82: { minutes_played: 45 },                      // 1
    19: { minutes_played: 45, goals: 1 },            // 1 + 4 = 5, captain: 10
    11: { minutes_played: 45 }, 91: { minutes_played: 45 }, // 1 each
  })[n]);
  // The app refreshes when you come back to it, and once a minute. It should be instant, but the
  // database does not send these changes yet (REALTIME-1). Then the two lines below can go.
  for (const p of [ana, ben]) await p.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(pointsThisWeek(ben)).toHaveText('13');
  await expectTable(ana, [['TEST_Ben', 13, 13], ['You', 2, 2]]);
});

test('while matches are on, Ben cannot rewrite his line-up or his transfers around the app', async () => {
  const { client, id } = await signedIn('TEST_Ben');
  const team = async () => (await client.from('squads').select('*').match({ user_id: id, league_id: league.split('/').pop().split('?')[0] }).single()).data;
  const before = await team();
  const bench = before.players.filter(p => !before.starting_xi.includes(p));
  expect(bench).toHaveLength(4);
  for (const cheat of [
    { starting_xi: [...before.starting_xi.slice(0, 10), bench[0]] },
    { penalty_transfers: {}, initial_build_complete: false },
    { lineup_locks: {}, budget_remaining: 100 },
  ]) {
    const { error } = await client.from('squads').update(cheat).eq('id', before.id);
    expect(error, `refused: ${Object.keys(cheat)}`).not.toBeNull();
  }
  await client.from('squads').delete().eq('id', before.id);
  expect(await team()).toEqual(before);
});

test('a player whose match is still to come can be brought in', async () => {
  await open(ana, 'My team');
  await onThePitch(ana, 21).click();
  await ana.page.getByRole('button', { name: 'Sub out' }).click();
  await onThePitch(ana, 38).click();
  await expect.poll(async () => (await lineUp('TEST_Ana')).includes(38)).toBe(true);
  expect(await lineUp('TEST_Ana')).not.toContain(21);
});

test('after the last match the round is settled with the right points', async () => {
  for (const match of ['EF', 'AB', 'CD', 'GH', 'IJ']) await fullTime(match);
  const everybody = () => full;
  await report('AB', everybody);
  await report('CD', n => (n === 72 ? { ...full, yellow_cards: 1 } : full));
  await report('EF', n => ({
    10: { ...full, saves: 4 }, 19: { ...full, goals: 2 }, 27: { minutes_played: 30, assists: 1 },
  })[n] ?? full);
  await report('GH', n => ({ 36: {}, 28: { ...full, goals: 1, red_cards: 1 } })[n] ?? full);
  await report('IJ', n => ({ 55: {}, 63: { ...full, clean_sheet: true }, 38: { ...full, goals: 1 } })[n] ?? full);
  await nextRoundOpens();
  await open(ana, 'My team');
  await makeCaptain(ana, 56); // for the next round
  await settleRound();

  // Ben: captain 19 (2 + 8) x 2 = 20, keeper 10 with four saves 4, 63 with a clean sheet 6, 72 booked 1,
  // and 73, 81, 82, 45, 46 and 54 with 2 each = 12. 36 did not play, nor did 55, the first on his bench,
  // so 27 comes in: half an hour and an assist, 4. Together 47, less 4 for the extra transfer: 43.
  // Ana: captain 28 scored and was sent off (2 + 4 - 3) x 2 = 6, the substitute 38 scored 6, nine others
  // 2 each = 18. Together 30. Her captain for the next round, 56, does not count double yet.
  await open(ben, 'My team');
  await expect(pointsThisWeek(ben)).toHaveText('43');
  for (const p of [ana, ben]) {
    await openWeekTable(p);
    await expectTable(p, [[p === ben ? 'You' : 'TEST_Ben', 43, 43], [p === ana ? 'You' : 'TEST_Ana', 30, 30]]);
  }
});

test('a correction that comes too late no longer changes the table', async () => {
  await report('EF', n => ({ 10: { ...full, saves: 4 }, 19: { ...full, goals: 5 }, 27: { minutes_played: 30, assists: 1 } })[n] ?? full);
  await openWeekTable(ana);
  await expectTable(ana, [['TEST_Ben', 43, 43], ['You', 30, 30]]);
});

test('nothing crashed and no database call was refused along the way', async () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
