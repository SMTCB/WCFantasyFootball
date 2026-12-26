// Somebody new, sent an invite link by a friend: the link, the account, the Clubhouse, the first coins.
import { test, expect } from '@playwright/test';
import { openBrowserFor, requireSettings } from '../live/people.js';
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
  const signIn = async password => {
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
  await signIn(process.env.TEST_PEOPLE_PASSWORD);
  await expect(page.getByText(/Invalid login credentials/)).toBeVisible();
  await signIn('TEST_a new one');
  await expect(page).not.toHaveURL(/auth/);
  await newcomer.context.close();
});
