// Whoever runs the app hears about what is broken. Ana is the app admin here.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { makeAppAdmin, runFeed } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben;
test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  [ana, ben] = await openAnaAndBen(browser, info);
  await Promise.all([signIn(ana), signIn(ben)]);
});
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) await Promise.all([ana, ben].map(p => p?.page.screenshot({ path: info.outputPath(`${p.name}.png`) })));
});
test.afterAll(async () => {
  await makeAppAdmin('TEST_Ana', false);
  await Promise.all([ana, ben].map(p => p?.context.close()));
});

test('a timed job that keeps failing is shown to whoever runs the app, and to nobody else', async () => {
  const job = `TEST_job_${Date.now()}`; // an alert is repeated only after six hours
  const alerts = page => page.getByRole('region', { name: 'App alerts' });
  await makeAppAdmin('TEST_Ana', true);
  // The hourly watcher, with one job that failed three times in a row.
  await runFeed('check-cron-health', {}, { '/rest/v1/rpc/get_cron_failure_streaks': [{ jobname: job, consecutive_failures: 3, last_run: new Date().toISOString(), last_message: 'made up' }] });
  await Promise.all([ana, ben].map(p => p.page.goto('/home')));
  await expect(alerts(ana.page)).toContainText(`Cron job "${job}" has failed 3 times in a row`);
  await expect(ben.page.getByTestId('main-content')).toContainText('TEST_Clubhouse');
  await expect(alerts(ben.page)).toBeHidden();

  // Once read it can go, and it stays away.
  await ana.page.getByRole('button', { name: 'Hide these alerts' }).click();
  await expect(alerts(ana.page)).toBeHidden();
  await Promise.all([ana.page.waitForResponse(r => r.url().endsWith('/rpc/get_admin_alerts')), ana.page.reload()]);
  await expect(ana.page.getByTestId('main-content')).toContainText('TEST_Clubhouse');
  await expect(alerts(ana.page)).toBeHidden();
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
