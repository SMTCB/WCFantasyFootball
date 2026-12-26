// Two people in a draft league. Ben builds his list; it is saved while he works, and stays his until
// the draft runs. Ana, the league admin, only sees that he sent one.
import { test, expect, devices } from '@playwright/test';
import { openBrowserFor, requireSettings, signIn } from '../live/people.js';
import { makeDraftLeague, draftRuns, readAs } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben, league;

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  league = await makeDraftLeague('TEST_Draft', 'TEST_Ana', ['TEST_Ben']);
  const { baseURL } = info.project.use;
  const { defaultBrowserType: _a, ...computer } = devices['Desktop Chrome'];
  const { defaultBrowserType: _b, ...phone } = devices['Pixel 7'];
  ana = await openBrowserFor(browser, 'TEST_Ana', { ...computer, baseURL });
  ben = await openBrowserFor(browser, 'TEST_Ben', { ...phone, baseURL });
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

const listsOf = async name => (await readAs(name, 'draft_submissions', league.id)).length;

test('a draft list is saved while Ben builds it', async () => {
  const { page } = ben;
  await page.goto(`/league/${league.id}/draft`);
  const saved = page.waitForResponse(r => /\/draft_submissions/.test(r.url()) && r.request().postDataJSON()?.player_ids?.length === 2);
  for (const number of [28, 19]) {
    await page.getByPlaceholder('Search players...').fill(`Seed EPL Player ${number}`);
    await page.getByText(`Seed EPL Player ${number}`, { exact: true }).first().click();
    await page.getByRole('button', { name: /Add to List/i }).click();
  }
  expect((await saved).ok()).toBe(true);
  await expect(page.getByText(/^Draft saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Submit List (2)' })).toBeVisible();
});

test('the league admin sees that Ben sent his list, but cannot read it', async () => {
  await ben.page.getByRole('button', { name: 'Submit List (2)' }).click();
  await expect(ben.page.getByText('Draft Submitted')).toBeVisible();

  await ana.page.goto(`/league/${league.id}?tab=commissioner`);
  await expect(ana.page.getByText('1/2 · WAITING').filter({ visible: true }).first()).toBeVisible();
  expect(await listsOf('TEST_Ben')).toBe(1);
  expect(await listsOf('TEST_Ana')).toBe(0);
});

test('once the draft has run, the league can read every list', async () => {
  await draftRuns(league.id);
  expect(await listsOf('TEST_Ana')).toBe(1);
});

test('nothing crashed and no database call was refused during the draft', () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
