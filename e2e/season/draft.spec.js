// Two people in a draft league. Ben builds his list; it is saved while he works, and stays his until
// the draft runs. Ana, the league admin, only sees that he sent one. She sends a list of her own with
// the same first two players and runs the draft.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { makeDraftLeague, openMarket, planWishlistRound, readAs, signedIn } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben, league;

// Both want forwards 28 and 19 first; the rest of their lists has nobody in common.
const WISHES = {
  Ben: [28, 19, 27, 37, 10, 20, 63, 72, 73, 81, 82, 36, 45, 46, 54, 55],
  Ana: [28, 19, 38, 47, 30, 90, 11, 12, 21, 22, 91, 56, 64, 65, 84, 85],
};

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  league = await makeDraftLeague('TEST_Draft', 'TEST_Ana', ['TEST_Ben']);
  [ana, ben] = await openAnaAndBen(browser, info);
  await Promise.all([signIn(ana), signIn(ben)]);
});
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const p of [ana, ben]) if (p) await p.page.screenshot({ path: info.outputPath(`${p.name}.png`) });
});
test.afterAll(async () => {
  await ana?.context.close();
  await ben?.context.close();
});

const addToList = async (page, numbers) => {
  for (const number of numbers) {
    await page.getByPlaceholder('Search players...').fill(`Seed EPL Player ${number}`);
    await page.getByText(`Seed EPL Player ${number}`, { exact: true }).first().click();
    await page.getByRole('button', { name: /Add to List/i }).click();
  }
};
const listsOf = async name => (await readAs(name, 'draft_submissions', league.id)).length;

test('a draft list is saved while Ben builds it', async () => {
  const { page } = ben;
  await page.goto(`/league/${league.id}/draft`);
  const saved = page.waitForResponse(r => /\/draft_submissions/.test(r.url()) && r.request().postDataJSON()?.player_ids?.length === 2);
  await addToList(page, WISHES.Ben.slice(0, 2));
  expect((await saved).ok()).toBe(true);
  await expect(page.getByText(/^Draft saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Submit List (2)' })).toBeVisible();
});

test('Ben is told when his list could not be saved, and it is saved once that works again', async () => {
  const { page } = ben;
  const refuse = route => (route.request().method() === 'POST' ? route.fulfill({ status: 403, json: { message: 'refused' } }) : route.continue());
  await page.route('**/rest/v1/draft_submissions*', refuse);
  await page.clock.install();
  await addToList(page, WISHES.Ben.slice(2, 3));
  await page.clock.runFor(4_000);
  await expect(page.getByText(/^Not saved yet/)).toBeVisible();
  await expect(page.getByText(/^Draft saved/)).toHaveCount(0);
  await page.unroute('**/rest/v1/draft_submissions*', refuse);
  expect(ben.problems.splice(0)).toEqual([expect.stringContaining('403 from /rest/v1/draft_submissions')]); // the one made up here
  await page.clock.runFor(31_000); // it tries again by itself
  await expect(page.getByText(/^Draft saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Submit List (3)' })).toBeVisible();
});

test('the league admin sees that Ben sent his list, but cannot read it', async () => {
  await addToList(ben.page, WISHES.Ben.slice(3));
  await ben.page.getByRole('button', { name: 'Submit List (16)' }).click();
  await expect(ben.page.getByText('Draft Submitted')).toBeVisible();

  await ana.page.goto(`/league/${league.id}?tab=commissioner`);
  await expect(ana.page.getByText('1/2 · WAITING').filter({ visible: true }).first()).toBeVisible();
  expect(await listsOf('TEST_Ben')).toBe(1);
  expect(await listsOf('TEST_Ana')).toBe(0);
});

test('Ana runs the draft: two full teams, and no player in both', async () => {
  await ana.page.goto(`/league/${league.id}/draft`);
  await addToList(ana.page, WISHES.Ana);
  await ana.page.getByRole('button', { name: 'Submit List (16)' }).click();
  await expect(ana.page.getByText('Draft Submitted')).toBeVisible();

  await ana.page.goto(`/league/${league.id}?tab=commissioner`);
  await ana.page.getByRole('button', { name: /^RUN ALLOCATION/ }).filter({ visible: true }).click();
  const track = await ana.page.getByRole('slider').boundingBox();
  await ana.page.mouse.move(track.x + 20, track.y + track.height / 2);
  await ana.page.mouse.down();
  await ana.page.mouse.move(track.x + track.width, track.y + track.height / 2, { steps: 10 });
  await ana.page.mouse.up();
  await expect(ana.page.getByText(/Allocation complete — 2 squads allocated/).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });

  const teams = await readAs('TEST_Ben', 'squads', league.id);
  expect(teams.map(t => t.players.length)).toEqual([15, 15]);
  expect(new Set(teams.flatMap(t => t.players)).size, 'nobody is in two teams').toBe(30);
  // Whoever picks second finds 28 gone and gets 19.
  const numbers = teams.map(t => t.players.filter(id => /-(28|19)$/.test(id)).length);
  expect(numbers).toEqual([1, 1]);
});

test('each of them finds their new players in their team', async () => {
  for (const p of [ana, ben]) {
    await p.page.goto(`/league/${league.id}`);
    await p.page.getByRole('tab', { name: 'My team', exact: true }).click();
    await expect(p.page.getByTestId('my-team-view').getByRole('button', { name: /(^|\s)(28|19) (—|SEE|FWD)/ }).filter({ visible: true }).first()).toBeVisible();
  }
});

test('once the draft has run, its page leads to the league, not to an empty list', async () => {
  await ben.page.route('**/rest/v1/draft_submissions*', route => route.fulfill({ json: [] })); // as for somebody who never sent a list
  await ben.page.goto(`/league/${league.id}/draft`);
  await expect(ben.page).toHaveURL(new RegExp(`/league/${league.id}$`));
  await ben.page.unroute('**/rest/v1/draft_submissions*');
  await expect(ben.page.getByRole('tab', { name: 'My team', exact: true })).toBeVisible();
});

test('after the draft a team stays at fifteen, and a player another manager has cannot be signed', async () => {
  const { client, id } = await signedIn('TEST_Ben');
  const team = async who => (await readAs('TEST_Ben', 'squads', league.id)).find(t => (t.user_id === id) === (who === 'Ben'));
  const send = async body => {
    const { data, error } = await client.functions.invoke('process-transfer', { body: { ...body, league_id: league.id } });
    return error ? error.context.json() : data;
  };
  const transfer = async (action, player_id) => { const { ok, error } = await send({ action, player_id }); return ok || error; };
  const before = await team('Ben');
  const taken = [before, await team('Ana')].flatMap(t => t.players);
  const { data: all } = await client.from('players').select('id, position').eq('tournament_id', '426').like('name', 'Seed EPL Player %');
  const midfielder = mine => all.find(p => p.position === 'MID' && mine(p.id)).id;
  const mine = midfielder(p => before.players.includes(p));
  const anas = midfielder(p => taken.includes(p) && !before.players.includes(p));
  const free = midfielder(p => !taken.includes(p));

  expect(await transfer('buy', free), 'closed until a wishlist draft has run').toMatch(/window closed/i);
  await openMarket(league.id);
  expect(await transfer('buy', free)).toMatch(/full/i);
  // Together: the sale and the free player would have been fine, but nothing is saved.
  const another = midfielder(p => before.players.includes(p) && p !== mine);
  expect(await send({ action: 'basket', sells: [mine, another], buys: [free, anas] })).toMatchObject({ ok: false, code: 'PLAYER_TAKEN', player_id: anas });
  expect(await team('Ben')).toEqual(before);
  expect(await transfer('sell', mine)).toBe(true);
  expect(await transfer('buy', anas)).toMatch(/already owned by TEST_Ana/);
  expect(await transfer('buy', mine)).toBe(true);
  expect((await team('Ben')).players.toSorted()).toEqual(before.players.toSorted());
});

test('once the draft has run, the league can read every list', async () => {
  expect(await listsOf('TEST_Ana')).toBe(2);
});

test('Ana and Ben trade a defender, with money on top', async () => {
  await planWishlistRound(league.id); // the market is closed then, trades are not
  const teams = async () => {
    const mine = (await readAs('TEST_Ben', 'squads', league.id));
    const has = (t, n) => t.players.includes(`seed-epl-p-${n}`);
    return { ben: mine.find(t => has(t, 27)), ana: mine.find(t => has(t, 38)), has };
  };
  const before = await teams();
  expect([before.has(before.ana, 11), before.has(before.ben, 63)]).toEqual([true, true]);

  await ana.page.goto(`/league/${league.id}`);
  await ana.page.getByRole('tab', { name: 'Table', exact: true }).click();
  await ana.page.getByRole('button', { name: /TEST_Ben/ }).filter({ hasNotText: 'You' }).last().click();
  const team = ana.page.getByRole('dialog', { name: "TEST_Ben's squad" });
  await team.getByText('Seed EPL Player 63', { exact: true }).locator('xpath=ancestor::*[.//button[text()="Trade"]][1]').getByRole('button', { name: 'Trade' }).click();
  const deal = ana.page.getByRole('dialog', { name: 'Trade with TEST_Ben' });
  // Only a defender can be offered for a defender.
  await expect(deal.getByLabel('My player').getByRole('option', { name: /Seed EPL Player 38 / })).toBeDisabled();
  await deal.getByLabel('My player').selectOption({ value: 'seed-epl-p-11' });
  await deal.getByLabel('Cash sweetener').fill('0.5');
  await deal.getByRole('button', { name: 'Broadcast Proposal' }).click();
  await expect(ana.page.getByText('Trade proposal sent!')).toBeVisible();

  await ben.page.goto(`/league/${league.id}?tab=table`);
  await ben.page.getByRole('button', { name: /^Notifications/ }).filter({ visible: true }).click();
  await ben.page.getByRole('button').filter({ hasText: 'New Trade Offer', visible: true }).last().click();
  await expect(ben.page).toHaveURL(/tab=trading/);
  await expect(ben.page.getByText(/Seed EPL Player 11.*Seed EPL Player 63/)).toBeVisible();
  await ben.page.getByRole('button', { name: 'ACCEPT', exact: true }).click();
  await expect(ben.page.getByText('Trade accepted! Squads updated.')).toBeVisible();

  const after = await teams();
  expect([after.has(after.ana, 11), after.has(after.ana, 63), after.has(after.ben, 11), after.has(after.ben, 63)]).toEqual([false, true, true, false]);
  expect([after.ana.players.length, after.ben.players.length]).toEqual([15, 15]);
  expect(after.ana.budget_remaining).toBeCloseTo(before.ana.budget_remaining - 0.5);
  expect(after.ben.budget_remaining).toBeCloseTo(before.ben.budget_remaining + 0.5);
});

test('nothing crashed and no database call was refused during the draft', () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
