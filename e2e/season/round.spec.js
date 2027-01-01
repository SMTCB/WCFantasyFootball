// One whole round, from building a team to the settled table: Ana on a computer, Ben on a phone,
// real sign-in, real transfers, the real scoring function. Only the matches are made up (football.js).
//
// The points below are worked out by hand from the scoring rules, not with the app's own code:
//   playing 1, an hour or more 1 extra, goal by a forward 4, assist 3, clean sheet for a defender 4,
//   two saves 1, yellow card -1, red card -3, for a defender half a point off per goal let in after the first. The captain counts double.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { aNewBettingDay, coinsOf, deadlinePasses, fullTime, injured, kickOff, leaguePath, lineUp, makeDuelLeague, nextRoundOpens, putRoundOnTheCalendar, report, sameTeam, setMatch, settleRound, settleRoundBets, signedIn, stored } from './football.js';

test.describe.configure({ mode: 'serial' });

// "Seed EPL Player <number>". Nobody is in both teams. The first eleven that fit start.
const TEAMS = {
  Ben: { keepers: [10, 20], defenders: [63, 72, 73, 81, 82], midfielders: [36, 45, 46, 54, 55], forwards: [19, 27, 37], captain: 19 },
  Ana: { keepers: [30, 90], defenders: [11, 12, 21, 22, 91], midfielders: [56, 64, 65, 84, 85], forwards: [28, 38, 47], captain: 28 },
};
const full = { minutes_played: 90 };

let ana, ben, league, duels;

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
    await expectCaptain(p, team.captain);
    await p.page.reload();
    await expectCaptain(p, team.captain);
  }
});

test('the armband moves only once the choice is saved', async () => {
  let answer;
  const answered = new Promise(done => { answer = done; });
  const slow = async route => { await answered; await route.continue(); };
  await ben.page.route('**/rpc/set_captain', slow);
  await makeCaptain(ben, 45);
  await expect(ben.page.getByRole('button', { name: 'Saving…' })).toBeVisible();
  await expectCaptain(ben, TEAMS.Ben.captain);
  answer();
  await expectCaptain(ben, 45);
  await ben.page.unroute('**/rpc/set_captain', slow);

  const refuse = route => route.fulfill({ status: 500, json: { message: 'TEST_refused' } });
  await ben.page.route('**/rpc/set_captain', refuse);
  await makeCaptain(ben, TEAMS.Ben.captain);
  await expect(ben.page.getByText('TEST_refused')).toBeVisible();
  await expectCaptain(ben, 45);
  expect(ben.problems.splice(-1)).toEqual([expect.stringContaining('500')]); // the one made up here
  await ben.page.unroute('**/rpc/set_captain', refuse);
  await makeCaptain(ben, TEAMS.Ben.captain);
  await expectCaptain(ben, TEAMS.Ben.captain);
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

test('nobody gets a sixteenth player or a third goalkeeper, even around the app', async () => {
  const { client, id } = await signedIn('TEST_Ana');
  const league_id = league.split('/').pop();
  const team = async () => (await client.from('squads').select('players, starting_xi').match({ user_id: id, league_id }).single()).data;
  const transfer = async (action, player_id) => {
    const { data, error } = await client.functions.invoke('process-transfer', { body: { action, player_id, league_id } });
    return error ? (await error.context.json()).error : data.ok;
  };
  const before = await team();
  expect(before.players).toHaveLength(15);
  const { data: others } = await client.from('players').select('id, position').eq('tournament_id', '426').lt('price', 6)
    .like('name', 'Seed EPL Player %').not('id', 'in', `(${before.players.join()})`);
  const { data: bench } = await client.from('players').select('id').neq('position', 'GK')
    .in('id', before.players.filter(p => !before.starting_xi.includes(p))).limit(1).single();

  expect(await transfer('buy', others.find(p => p.position !== 'GK').id)).toMatch(/full/i);
  expect(await transfer('sell', bench.id)).toBe(true);
  expect(await transfer('buy', others.find(p => p.position === 'GK').id)).toMatch(/maximum GK/i);
  expect(await transfer('buy', bench.id)).toBe(true);
  expect((await team()).players.toSorted()).toEqual(before.players.toSorted());
});

// The chips open from a pill on the team page. Every change asks for a second tap.
async function openChips(p) {
  await open(p, 'My team');
  await p.page.getByRole('button', { name: /^Triple Captain chip/ }).filter({ visible: true }).click();
}
const chip = (p, name) => p.page.getByLabel(new RegExp(`^${name} — `)).filter({ visible: true });
async function playChip(p, name, button, confirm) {
  await chip(p, name).getByRole('button', { name: button }).click();
  await p.page.getByRole('button', { name: confirm, exact: true }).click();
}

test('a chip can be played, taken back before the deadline and kept for later', async () => {
  await openChips(ana);
  await playChip(ana, 'Max Cap', /^Activate/, 'Activate');
  await expect(ana.page.getByLabel('Max Cap — active')).toBeVisible();
  await expect(ana.page.getByLabel('Triple Captain — blocked')).toBeVisible(); // one captain chip a round
  await playChip(ana, 'Max Cap', 'Deactivate', 'Switch off');
  await expect(ana.page.getByLabel('Max Cap — available')).toBeVisible();
  await playChip(ana, 'Triple Captain', /^Activate/, 'Activate');
  await expect(ana.page.getByLabel('Triple Captain — active')).toBeVisible();

  await openChips(ben);
  await chip(ben, 'Joker').getByRole('button').first().click();
  await ben.page.getByLabel('Search players').fill('Seed EPL Player 28');
  await ben.page.getByRole('button', { name: /Seed EPL Player 28/ }).click();
  await ben.page.getByRole('button', { name: 'Play Joker' }).click();
  await expect(ben.page.getByLabel('Joker — active')).toBeVisible();
  await sameTeam('TEST_Cleo', 'TEST_Ben'); // no extra transfer and no Joker
});

test('injured players are marked, with the reason', async () => {
  await injured(63, 'out', 'TEST_Knee');
  await injured(46, 'doubt', 'TEST_Illness');
  await injured(91, 'out', 'TEST_Not his'); // Ana's
  await open(ben, 'My team');
  await expect(ben.page.getByTestId('needs-attention')).toContainText('1 out, 1 doubtful');
  await ben.page.getByTestId('needs-attention').click();
  await expect(ben.page.getByText('TEST_Knee').filter({ visible: true })).toBeVisible();
  await expect(ben.page.getByText('TEST_Illness').filter({ visible: true })).toBeVisible();
  await expect(ben.page.getByText('TEST_Not his')).toHaveCount(0);
});

test('a bet on a match cannot stay open after kick-off', async () => {
  await ana.page.goto(`${league}?tab=commissioner`);
  const shown = locator => locator.filter({ visible: true }).first();
  await shown(ana.page.getByText('Match Result', { exact: true })).click();
  await shown(ana.page.getByRole('button', { name: /Seed FC A.*vs.*Seed FC B/ })).click();
  const deadline = shown(ana.page.locator('input[type="datetime-local"]'));
  const before = await deadline.inputValue();
  await deadline.fill(before.replace(/^\d{4}/, year => String(Number(year) + 1)));
  await expect(shown(ana.page.getByText(/Set the deadline before the match starts/))).toBeVisible();
  await expect(shown(ana.page.getByRole('button', { name: /^CREATE BET/ }))).toBeDisabled();
  await deadline.fill(before);
  await shown(ana.page.getByRole('button', { name: /^CREATE BET/ })).click();
  await expect(shown(ana.page.getByText(/^✓ "Seed FC A vs Seed FC B" created with 3 options/))).toBeVisible();
});

test('a bet on the whole round closes before its first match', async () => {
  await ana.page.goto(`${league}?tab=commissioner`);
  const shown = locator => locator.filter({ visible: true }).first();
  await shown(ana.page.getByText(/^PLAYER/i)).click();
  await shown(ana.page.getByText('Top Scorer', { exact: true })).click();
  const [first, last, picks] = ['First match', 'Last match', 'Picks close'].map(name => shown(ana.page.getByLabel(name)));
  await expect(first).not.toHaveValue('');
  const close = await picks.inputValue();
  for (const n of [9, 18]) await shown(ana.page.getByRole('button', { name: new RegExp(`Seed EPL Player ${n}\\b`) })).click();
  const create = shown(ana.page.getByRole('button', { name: /^CREATE BET/ }));
  await expect(create).toBeEnabled();

  await picks.fill(await last.inputValue().then(at => at.replace(/^\d{4}/, year => String(Number(year) + 1))));
  await expect(shown(ana.page.getByText(/Picks must close before the first match/))).toBeVisible();
  await expect(create).toBeDisabled();
  await picks.fill('2020-01-01T12:00');
  await create.click();
  await expect(shown(ana.page.getByText(/Picks would already be closed/))).toBeVisible();
  await picks.fill(close);
  await create.click();
  await expect(shown(ana.page.getByText(/^✓ "Top Scorer" created with 2 options/))).toBeVisible();
});

const mostPoints = 'Who scores most in GW2? TEST_League';
const roundBet = p => p.page.getByRole('group', { name: mostPoints, exact: true });
test('Ana puts who scores most on the table, and Ben is in with one tap', async () => {
  await aNewBettingDay(); // other tests made bets too
  const had = { ana: (await coinsOf('TEST_Ana')).balance, ben: (await coinsOf('TEST_Ben')).balance };
  await ana.page.goto('/bets');
  const form = ana.page.getByRole('region', { name: 'New bet' });
  const clubhouse = form.getByRole('combobox', { name: 'Clubhouse' }); // there when other tests put her in more of them
  if (await form.waitFor().then(() => clubhouse.count())) await clubhouse.selectOption({ label: 'TEST_Clubhouse' });
  await form.getByRole('button', { name: /^Who scores most in GW2\?( TEST_League)?$/ }).click();
  await ana.page.getByRole('button', { name: '10', exact: true }).click();
  await ana.page.getByRole('button', { name: "I'm in", exact: true }).click();
  await expect(roundBet(ana)).toContainText('you are in · 1 in');
  await ben.page.goto('/bets');
  await roundBet(ben).getByRole('button', { name: "I'm in", exact: true }).click();
  await expect(roundBet(ben)).toContainText('you are in · 2 in');
  expect([(await coinsOf('TEST_Ana')).balance, (await coinsOf('TEST_Ben')).balance]).toEqual([had.ana - 10, had.ben - 10]);
});

test('the league admin makes the calendar for the duels', async () => {
  await makeDuelLeague('TEST_DuelLeague', 'TEST_Ana', 'TEST_Ben');
  duels = await leaguePath('TEST_DuelLeague');
  await ana.page.goto(`${duels}?tab=commissioner`);
  await ana.page.getByRole('button', { name: /^GENERATE/ }).filter({ visible: true }).click();
  await expect(ana.page.getByText(/^Calendar generated — \d+ matchdays scheduled for 2 managers/).filter({ visible: true })).toBeVisible();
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

test('Home shows the match being played and my players, keeps up by itself, and the player card says what the points are for', async () => {
  const home = ben.page;
  await setMatch('EF', { home_score: 0, away_score: 1 });
  await home.clock.install();
  await home.goto('/home');
  const scores = home.getByRole('region', { name: 'Live scores' });
  await expect(scores).toContainText('0–1');
  await expect(scores).toContainText('45′');
  // The other tests put him in more leagues; Home opens on one of them.
  const league = home.getByRole('tab', { name: /TEST_League/ });
  if (await league.count()) await league.first().click();
  const captain = home.getByText('Seed EPL Player 19', { exact: true }).locator('xpath=../following-sibling::*[1]');
  await expect(captain).toContainText('10');

  await setMatch('EF', { away_score: 2, minute: 60 });
  await report('EF', n => ({ 10: { minutes_played: 45, saves: 2 }, 82: { minutes_played: 45, yellow_cards: 1 }, 19: { minutes_played: 45, goals: 2 }, 11: { minutes_played: 45 }, 91: { minutes_played: 45 } })[n]);
  await home.clock.runFor(61_000); // it looks again every minute
  await expect(scores).toContainText('0–2');
  await expect(scores).toContainText('60′');
  await expect(captain).toContainText('18');

  await open(ben, 'My team');
  await expect(pointsThisWeek(ben)).toHaveText('20'); // 4 x 2 for the goal, -1 for the card
  await onThePitch(ben, 19).click();
  await home.getByRole('button', { name: 'View full stats dashboard' }).click();
  // On a phone the reasons are a tab of the card.
  await home.getByText(/breakdown/i).filter({ visible: true }).first().click();
  const why = label => home.getByText(label, { exact: true }).filter({ visible: true }).locator('xpath=following-sibling::*[1]');
  await expect(why('GOALS').last()).toContainText('8');
  await expect(why('APPEARANCE')).toContainText('1');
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
  await report('CD', n => (n === 72 ? { ...full, yellow_cards: 1, goals_conceded: 3 } : full));
  await report('EF', n => ({
    10: { ...full, saves: 4 }, 19: { ...full, goals: 2 }, 27: { minutes_played: 30, assists: 1 },
  })[n] ?? full);
  await report('GH', n => ({ 36: {}, 28: { ...full, goals: 1, red_cards: 1 } })[n] ?? full);
  await report('IJ', n => ({ 55: {}, 63: { ...full, clean_sheet: true }, 38: { ...full, goals: 1 } })[n] ?? full);
  await nextRoundOpens();
  await open(ana, 'My team');
  await makeCaptain(ana, 56); // for the next round
  await settleRound();

  // Ben: captain 19 (2 + 8) x 2 = 20, keeper 10 with four saves 4, 63 with a clean sheet 6, 72 booked and three goals let in 0,
  // and 73, 81, 82, 45, 46 and 54 with 2 each = 12. 36 did not play, nor did 55, the first on his bench,
  // so 27 comes in: half an hour and an assist, 4. Together 46, less 4 for the extra transfer,
  // and his Joker 28 (Ana's captain) adds 3 x 2 = 6: 48. Cleo has the same team without either: 46.
  // Ana: captain 28 scored and was sent off (2 + 4 - 3) x 3 = 9 with Triple Captain, the substitute 38 scored 6, nine others
  // 2 each = 18. Together 33. Her captain for the next round, 56, does not count double yet.
  await open(ben, 'My team');
  await expect(pointsThisWeek(ben)).toHaveText('48');
  for (const p of [ana, ben]) {
    await openWeekTable(p);
    await expectTable(p, [[p === ben ? 'You' : 'TEST_Ben', 48, 48], ['TEST_Cleo', 46, 46], [p === ana ? 'You' : 'TEST_Ana', 33, 33]]);
  }
});

test('the app pays who scored most, and tells the Clubhouse', async () => {
  const had = (await coinsOf('TEST_Ben')).balance;
  await settleRoundBets();
  expect((await stored('bet', 'p2p_bets', 'question', mostPoints)).status).toBe('resolved');
  const { balance, history } = await coinsOf('TEST_Ben');
  expect(balance).toBe(had + 20);
  expect(history).toBe(balance);
  await ben.page.goto('/bets');
  await expect(roundBet(ben)).toContainText('You scored most');
  await expect(roundBet(ben)).toContainText('you 48 · TEST_Ana 33');
  await roundBet(ben).getByRole('button', { name: 'Share', exact: true }).click();
  await expect(ben.page.getByRole('dialog', { name: 'Share the result' }).getByRole('img')).toHaveAttribute('alt', /TEST_Ben takes it\. TEST_Ben 48, TEST_Ana 33$/);
});

test('the better team wins the duel and gets the five points', async () => {
  // Ben 46, as above without the extra transfer and the Joker. Ana 26: her captain only doubles (6),
  // and 21 (2) stayed in where 38 came on in the other league; nine others 2 each = 18.
  await ben.page.goto(duels);
  await expect(ben.page.getByText('You lead by 20')).toBeVisible();
  await ben.page.getByRole('tab', { name: 'Table', exact: true }).click();
  await ben.page.getByRole('button', { name: 'H2H fixtures' }).click();
  await expect(ben.page.getByText(/^(46 – 26|26 – 46)$/)).toBeVisible();
  const standings = ben.page.getByTestId('h2h-standing');
  await expect(standings).toHaveCount(2);
  await expect(standings.nth(0)).toHaveText(/TEST_Ben1-0-05$/);
  await expect(standings.nth(1)).toHaveText(/TEST_Ana0-0-10$/);
});

test('winning the round puts one trophy in the cabinet, and only for the winner', async () => {
  for (const [p, n] of [[ben, 1], [ana, 0]]) {
    await p.page.goto('/trophy');
    await expect(p.page.getByText(n ? /^1 trophy ·/ : /^0 trophies ·/).filter({ visible: true })).toBeVisible();
    await expect(p.page.getByText('Matchday Win').filter({ visible: true })).toHaveCount(n);
  }
});

test('the recap tells the same totals as the table', async () => {
  await ben.page.goto(`${league}?tab=recap`);
  for (const [name, total] of [['TEST_Ben', 48], ['TEST_Cleo', 46], ['TEST_Ana', 33]]) {
    await expect(ben.page.getByRole('button').filter({ hasText: name, visible: true }).filter({ hasText: new RegExp(`Total ${total} ·`, 'i') })).toBeVisible();
  }
});

test('a correction that comes too late no longer changes the table', async () => {
  await report('EF', n => ({ 10: { ...full, saves: 4 }, 19: { ...full, goals: 5 }, 27: { minutes_played: 30, assists: 1 } })[n] ?? full);
  await openWeekTable(ana);
  await expectTable(ana, [['TEST_Ben', 48, 48], ['You', 33, 33]]);
});

test('a chip that was played is gone for the rest of the tournament', async () => {
  await openChips(ana);
  await expect(ana.page.getByLabel('Triple Captain — used')).toBeVisible();
  await expect(chip(ana, 'Triple Captain').getByRole('button')).toHaveCount(0);
  await expect(ana.page.getByLabel('Max Cap — available')).toBeVisible();
  const { client, id } = await signedIn('TEST_Ana');
  const { data } = await client.rpc('activate_chip', { p_user_id: id, p_league_id: league.split('/').pop(), p_chip_type: 'triple_captain' });
  expect(data.code).toBe('CHIP_ALREADY_USED');
});

test('nothing crashed and no database call was refused along the way', async () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
