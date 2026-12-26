// Somebody new, sent an invite link by a friend: the link, the account, the Clubhouse, the first coins.
import { test, expect } from '@playwright/test';
import { openBrowserFor, requireSettings, signIn } from '../live/people.js';
import { coinsOf, inviteCode, resetLink } from './football.js';

test.describe.configure({ mode: 'serial' }); // the second person is the first one, months later

test('a newcomer opens an invite link, makes an account and lands in that Clubhouse with 500 coins', async ({ browser }, info) => {
  requireSettings();
  const newcomer = await openBrowserFor(browser, 'TEST_Newcomer', { baseURL: info.project.use.baseURL });
  const { page } = newcomer;
  await page.goto(`/join-clubhouse?code=${await inviteCode('TEST_Clubhouse')}`);

  await page.getByRole('tab', { name: 'Create Account' }).click();
  await page.fill('#auth-signup-username', 'TEST_Newcomer');
  await page.fill('#auth-signup-email', 'test_newcomer@clubhouse.test');
  await page.fill('#auth-signup-password', process.env.TEST_PEOPLE_PASSWORD);
  await page.fill('#auth-signup-confirm', process.env.TEST_PEOPLE_PASSWORD);
  await page.locator('#auth-panel-signup button[type=submit]').click();
  await page.getByText('Skip intro').click();

  await expect(page).toHaveURL(/\/clubhouse\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { name: 'TEST_Clubhouse' }).first()).toBeVisible();

  await page.goto('/wallet');
  await expect(page.getByText('500', { exact: true }).first()).toBeVisible();
  expect(await coinsOf('TEST_Newcomer')).toEqual({ balance: 500, history: 500 });
  expect(newcomer.problems).toEqual([]);
  await newcomer.context.close();
});

test('someone who forgot their password sets a new one and signs in with it', async ({ browser }, info) => {
  const newcomer = await openBrowserFor(browser, 'TEST_Newcomer', { baseURL: info.project.use.baseURL });
  const { page } = newcomer;
  const email = 'test_newcomer@clubhouse.test';
  const logIn = async password => {
    await page.goto('/auth');
    await page.fill('#auth-signin-email', email);
    await page.fill('#auth-signin-password', password);
    await page.locator('#auth-panel-signin button[type=submit]').click();
  };
  await page.goto(await resetLink(email));
  await page.fill('#auth-recover-password', 'TEST_a new one');
  await page.fill('#auth-recover-confirm', 'TEST_a new one');
  await page.locator('button[type=submit]').click();
  await expect(page).not.toHaveURL(/auth/);

  await page.evaluate(() => localStorage.clear());
  await logIn(process.env.TEST_PEOPLE_PASSWORD);
  await expect(page.getByText(/Invalid login credentials/)).toBeVisible();
  await logIn('TEST_a new one');
  await expect(page).not.toHaveURL(/auth/);
  await newcomer.context.close();
});

test('on a slow connection, the plus button still opens the new league form', async ({ browser }, info) => {
  const ben = await openBrowserFor(browser, 'TEST_Ben', { baseURL: info.project.use.baseURL, viewport: { width: 390, height: 844 } });
  await signIn(ben);
  await ben.page.route('**/rest/v1/circle_members*', async route => {
    await new Promise(done => setTimeout(done, 3000));
    await route.continue();
  });
  await ben.page.goto('/clubhouse');
  await ben.page.getByRole('button', { name: '+', exact: true }).click();
  await expect(ben.page.getByPlaceholder('e.g. Sunday League Redux')).toBeVisible();
  // The league needs its Clubhouse, which arrives while the form is open.
  await expect(ben.page.getByRole('dialog').getByText(/TEST_Clubhouse/)).toBeVisible();
  await ben.context.close();
});
