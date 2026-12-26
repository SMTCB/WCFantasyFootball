// Ana runs her league from the League admin tab, once on a computer and once on a phone: the two have
// their own layout. Each setting must be stored, and must do what it says, not only look switched.
import { test, expect, devices } from '@playwright/test';
import { openBrowserFor, requireSettings, signIn } from '../live/people.js';
import { leagueSetting, makeSettingsLeagues, nextRoundOpens, stored } from './football.js';

const SIZES = { computer: 'Desktop Chrome', phone: 'Pixel 7' };

for (const [size, device] of Object.entries(SIZES)) {
  test.describe(`league settings on a ${size}`, () => {
    test.describe.configure({ mode: 'serial' });
    let ana, league, draft, admin;

    test.beforeAll(async ({ browser }, info) => {
      requireSettings();
      await nextRoundOpens(); // a chip can only be played in a round that is still to come
      const { defaultBrowserType: _, ...screen } = devices[device];
      ({ id: league, draft, admin } = await makeSettingsLeagues(`TEST_Settings_${size}`, 'TEST_Ana'));
      ana = await openBrowserFor(browser, 'TEST_Ana', { ...screen, baseURL: info.project.use.baseURL });
      await signIn(ana);
      await openSettings();
    });
    test.afterEach(async ({}, info) => {
      if (info.status !== info.expectedStatus) await ana?.page.screenshot({ path: info.outputPath('TEST_Ana.png'), fullPage: true });
    });
    test.afterAll(() => ana?.context.close());

    const shown = locator => locator.filter({ visible: true }).first();
    const openSettings = async (id = league) => {
      await ana.page.goto(`/league/${id}?tab=commissioner`);
      await expect(shown(ana.page.getByText('Lifecycle operations'))).toBeVisible();
    };
    // On a phone each setting is a card that opens when tapped.
    const card = async title => {
      if (size === 'phone') await ana.page.getByRole('button', { name: new RegExp(`^${title} ?●`) }).click();
    };
    const toggle = name => shown(ana.page.getByRole('switch', { name }));
    const says = text => expect(shown(ana.page.getByText(text))).toBeVisible();
    const confirm = name => ana.page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
    const market = async () => (await admin.client.rpc('get_transfer_window_status', { p_league_id: league })).data;

    test('a chip that is switched off cannot be played', async () => {
      await card('Chips');
      await toggle('Joker available').click();
      await says('Joker OFF — hidden from managers.');
      expect(await leagueSetting(league, 'chips_disabled')).toEqual(['joker']);
      const { data: refused } = await admin.client.rpc('set_joker', { p_league_id: league, p_player_id: 'anyone' });
      expect(refused).toMatchObject({ ok: false, code: 'CHIP_DISABLED' });
      await openSettings();
      await card('Chips');
      await toggle('Joker hidden').click();
      await says('Joker ON — managers can play it again.');
      expect(await leagueSetting(league, 'chips_disabled')).toEqual([]);
    });

    test('free transfers switch on and off', async () => {
      await card('Free transfers');
      await toggle('Free transfers off').click();
      await says('Free transfers ON — no per-round limit');
      expect(await leagueSetting(league, 'free_transfers')).toBe(true);
      await toggle('Free transfers on').click();
      await says('Free transfers OFF — per-round limit restored.');
      expect(await leagueSetting(league, 'free_transfers')).toBe(false);
    });

    test('emergency transfers open the market, after a warning', async () => {
      await card('Emergency transfers');
      await toggle('Emergency transfers off').click();
      await confirm('Turn on');
      await says('Emergency transfers ON');
      expect(await market()).toMatchObject({ window_type: 'unlimited' });
      await toggle('Emergency transfers on').click();
      await confirm('Turn off');
      await says('Emergency transfers OFF.');
      expect((await market()).window_type).not.toBe('unlimited');
    });

    test('the transfer window opens and closes by hand', async () => {
      await card('Transfer window');
      await toggle('Window closed').click();
      await says('Transfer window opened.');
      expect((await stored('league', 'leagues', 'id', league)).transfers_open).toBe(true);
      await toggle('Window open').click();
      await confirm('Close window');
      await says('Transfer window closed.');
      expect((await stored('league', 'leagues', 'id', league)).transfers_open).toBe(false);
    });

    test('the bet settings are kept', async () => {
      await card('Bets');
      const [min, max] = [0, 1].map(n => ana.page.locator('input[type="number"][min="1"]').filter({ visible: true }).nth(n));
      await min.fill('20');
      await max.fill('80');
      await shown(ana.page.getByPlaceholder('0', { exact: true })).fill('30');
      await toggle('Challenges enabled').click();
      const save = shown(ana.page.getByRole('button', { name: 'Save bet settings' }));
      await ana.page.route('**/rpc/update_p2p_config', route => route.abort());
      await save.click();
      await says(/^Bet settings not saved/);
      await ana.page.unroute('**/rpc/update_p2p_config');
      await save.click();
      await says('Saved ✓');
      expect((await admin.client.rpc('get_p2p_config', { p_league_id: league })).data).toMatchObject({ min_stake: 20, max_stake: 80, challenges_enabled: false });
      expect(Number(await leagueSetting(league, 'coin_entry_fee'))).toBe(30);
    });

    test('news, a small ad and a pinned quote are published', async () => {
      // The AI newspaper does not run here. The app has to ask it to put the news on the front page.
      const asked = [];
      await ana.page.route('**/functions/v1/generate-frontpage-edition', route => {
        if (route.request().method() === 'POST') asked.push(route.request().postDataJSON());
        return route.fulfill({ json: { ok: true }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      });
      await shown(ana.page.getByPlaceholder(/^e\.g\. Transfer window opens/)).fill(`TEST_News ${size}`);
      await shown(ana.page.getByPlaceholder(/^Deadline: Sunday/)).fill('First line\n\nSecond line');
      await shown(ana.page.getByRole('button', { name: 'Post to league →' })).click();
      await says('News posted to league activity and the Paper.');
      await shown(ana.page.getByRole('button', { name: 'Classified ad' })).click();
      await shown(ana.page.getByPlaceholder(/^e\.g\. WANTED/)).fill(`TEST_Ad ${size}`);
      await shown(ana.page.getByRole('button', { name: 'Post to league →' })).click();
      await says('Classified posted.');
      expect(await stored('news', 'gazette_entries', 'headline', `TEST_News ${size}`)).toMatchObject({ league_id: league, entry_type: 'breaking_news', bullets: ['First line', 'Second line'] });
      expect(await stored('ad', 'gazette_entries', 'headline', `TEST_Ad ${size}`)).toMatchObject({ league_id: league, entry_type: 'classified' });

      expect(asked).toEqual([{ announce_league_id: league }]); // the news, not the ad

      await shown(ana.page.getByRole('button', { name: 'Pin quote', exact: true })).click();
      await shown(ana.page.getByPlaceholder(/^e\.g\. May the best/)).fill('TEST_May the best win');
      await shown(ana.page.getByRole('button', { name: 'Pin quote →' })).click();
      await says('Quote pinned — visible on the Frontpage.');
      expect(await leagueSetting(league, 'frontpage_pinned_quote')).toBe('TEST_May the best win');
    });

    test('a league is archived after a question, and comes back', async () => {
      await card('Archive league');
      await toggle('ACTIVE').click();
      await confirm('Archive');
      await says('League archived');
      expect((await stored('league', 'leagues', 'id', league)).archived).toBe(true);
      await toggle('ARCHIVED').click();
      await says('League reactivated');
      expect((await stored('league', 'leagues', 'id', league)).archived).toBe(false);
    });

    test('a draft league has its own controls', async () => {
      await openSettings(draft);
      await says('H2H calendar');
      await card('Wishlist draft');
      await card('Relaxation formula');
      await toggle('Relaxation off').click();
      await says('Relaxation on');
      await expect.poll(() => leagueSetting(draft, 'relaxation_formula_enabled')).toBe(true);
      await toggle('Relaxation on').click();
      await expect.poll(() => leagueSetting(draft, 'relaxation_formula_enabled')).toBe(false);
      await expect(ana.page.getByText('Free transfers', { exact: true }).filter({ visible: true })).toHaveCount(0);
    });

    test('nothing crashed and no database call was refused', () => {
      expect(ana.problems).toEqual([]);
    });
  });
}
