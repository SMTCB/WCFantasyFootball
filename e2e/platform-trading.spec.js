// The Trading tab of a draft league: auctions, wins to confirm and trade offers. The server's answers come from the test.
import { test, expect } from '@playwright/test';
import { skipOnboarding } from './screen.js';
import { mockMyTeam, MOCK_LEAGUE_ID } from './fixtures/myTeamMock.js';

const ME = '00000000-0000-0000-0000-000000000000';
const inHours = h => new Date(Date.now() + h * 36e5).toISOString();
const player = (id, name, position = 'MID', club = 'Chelsea') => ({ id, name, position, club, price: 6 });
const listing = (id, name, more) => ({ id, player_id: id, players: player(id, name), seller_id: 'S-u2', min_increment: 0.5, created_at: inHours(-5), ...more });
const offer = (id, from, to, more) => ({
  id, league_id: MOCK_LEAGUE_ID, status: 'pending', cash_sweetener: 0, points_sweetener: 0, created_at: inHours(-2),
  proposer_squad_id: from, target_squad_id: to, proposer_player: player('m1', 'Watkins', 'FWD'), target_player: player('p9', 'Haaland', 'FWD'), ...more,
});

test.describe('Trading — auctions and offers', () => {
  const open = async (page, { rows, ...opts } = {}) => {
    await skipOnboarding(page);
    const squads = [['TEST_S1', ME, 'demo'], ['S-u2', 'u2', 'Priya'], ['S-u3', 'u3', 'Tom']].map(([id, user_id, username]) => ({ id, user_id, league_id: MOCK_LEAGUE_ID, matchday_id: 'M1', players: ['p1'], starting_xi: [], budget_remaining: 3.5, users: { username } }));
    const calls = await mockMyTeam(page, { draft: true, ...opts, rows: { squads, users: [{ id: 'u3', username: 'Tom' }, { id: ME, username: 'demo' }], ...rows } });
    await page.goto(`/league/${MOCK_LEAGUE_ID}?tab=trading`);
    await expect(page.getByText(/Auctions, bids and trade/)).toBeVisible({ timeout: 15000 });
    return calls;
  };
  const sent = (calls, name) => calls.filter(c => c.name === name).map(c => c.args);
  const auction = (page, name) => page.getByTestId('auction').filter({ hasText: name });
  const trade = (page, text) => page.getByTestId('trade').filter({ hasText: text });

  test('an auction shows who sells, the highest bid and who made it, in words I can read', async ({ page }) => {
    await open(page, { auctions: [listing('a1', 'Palmer', { current_bid: 7, highest_bidder_id: 'u3', deadline_at: inHours(5.5) })] });
    const card = auction(page, 'Palmer');
    for (const text of ['Listed by Priya', '€7.0M', /Tom/, /5h 2\dm|5h 30m/]) await expect(card).toContainText(text);
    const [ink, paper] = await card.getByText('Palmer').evaluate(el => {
      let at = el; while (/, 0\)|transparent/.test(getComputedStyle(at).backgroundColor)) at = at.parentElement;
      return [getComputedStyle(el).color, getComputedStyle(at).backgroundColor];
    });
    const light = c => c.match(/[\d.]+/g).slice(0, 3).reduce((a, b) => a + Number(b), 0) / 3;
    expect(Math.abs(light(ink) - light(paper))).toBeGreaterThan(100);
  });

  test('a bid below the next step is stopped, a good one goes in, and a refusal says why', async ({ page }) => {
    let answer = { ok: false, error: 'Someone was faster' };
    const calls = await open(page, { auctions: [listing('a1', 'Palmer', { current_bid: 7 })], answers: { place_bid: () => answer } });
    const card = auction(page, 'Palmer');
    const bid = async amount => { await card.getByRole('spinbutton').fill(amount); await card.getByRole('button', { name: 'Bid' }).click(); };
    await bid('7.2');
    await expect(card).toContainText('Minimum bid: €7.5M');
    expect(sent(calls, 'place_bid')).toEqual([]);
    await bid('8');
    await expect(card).toContainText('Someone was faster');
    answer = { ok: true };
    await bid('8');
    await expect(page.getByText('Bid placed!')).toBeVisible();
    expect(sent(calls, 'place_bid').at(-1)).toEqual({ p_listing_id: 'a1', p_bid_amount: 8 });
  });

  test('taking my player back needs two taps, and says so when a bid came in first', async ({ page }) => {
    let bidden = true;
    await open(page, { auctions: [listing('a1', 'Haaland', { seller_id: 'TEST_S1' })], changed: name => (name === 'auction_listings' && bidden ? [] : undefined) });
    const card = auction(page, 'Haaland');
    const cancel = async () => { await card.getByRole('button', { name: 'Cancel', exact: true }).click(); await card.getByRole('button', { name: 'Confirm Cancel?' }).click(); };
    await cancel();
    await expect(card).toContainText(/bid has just come in/i);
    await expect(page.getByText('Listing cancelled.')).toHaveCount(0);
    bidden = false;
    await cancel();
    await expect(page.getByText('Listing cancelled.')).toBeVisible();
  });

  test('a player I won waits for me, and only signs while the window is open', async ({ page }) => {
    let answer = { ok: false, code: 'SQUAD_FULL' };
    const won = listing('a1', 'Palmer', { status: 'pending_confirmation', current_bid: 7, highest_bidder_id: ME, won_at: inHours(-1) });
    const calls = await open(page, { auctions: [won], answers: { confirm_auction_win: () => answer } });
    await expect(page.getByText('YOU WON')).toBeVisible();
    const confirm = page.getByRole('button', { name: /CONFIRM PURCHASE · €7\.0M/ });
    await confirm.click();
    await expect(page.getByText(/squad is full — sell a player first/)).toBeVisible();
    answer = { ok: true };
    await confirm.click();
    await expect(page.getByText('Palmer signed for €7.0M!')).toBeVisible();
    expect(sent(calls, 'confirm_auction_win').at(-1)).toEqual({ p_listing_id: 'a1' });

    await open(page, { auctions: [won], window: 'closed' });
    await expect(page.getByText(/TRANSFER WINDOW CLOSED/)).toBeVisible();
    await expect(confirm).toHaveCount(0);
  });

  test('offers are sorted into those for me, mine and those of others, and I can only answer my own', async ({ page }) => {
    let answer = { ok: false, error: 'TARGET_PLAYER_NO_LONGER_IN_SQUAD' };
    const calls = await open(page, {
      rows: { trade_proposals: [offer('t1', 'S-u2', 'TEST_S1', { cash_sweetener: 2, points_sweetener: 5 }), offer('t2', 'TEST_S1', 'S-u3'), offer('t3', 'S-u2', 'S-u3')] },
      answers: { accept_trade_proposal: () => answer, cancel_trade_proposal: { ok: true }, get_transfer_window_status: { status: 'open', trades_allowed: true, window_type: 'wishlist' } },
    });
    await expect(trade(page, 'Priya → demo')).toContainText('+€2M +5pts');
    await expect(trade(page, 'Priya → Tom').getByRole('button')).toHaveCount(0);
    await trade(page, 'demo → Tom').getByRole('button', { name: 'CANCEL OFFER' }).click();
    await expect(page.getByText('Offer cancelled.')).toBeVisible();
    await trade(page, 'Priya → demo').getByRole('button', { name: 'ACCEPT' }).click();
    await expect(page.getByText('The requested player is no longer in your squad.')).toBeVisible();
    answer = { ok: true };
    await trade(page, 'Priya → demo').getByRole('button', { name: 'ACCEPT' }).click();
    await expect(page.getByText('Trade accepted! Squads updated.')).toBeVisible();
    expect(sent(calls, 'accept_trade_proposal').at(-1)).toEqual({ p_proposal_id: 't1' });
    expect(sent(calls, 'cancel_trade_proposal')).toEqual([{ p_proposal_id: 't2' }]);
  });

  test('what is over stays in the history until I open it', async ({ page }) => {
    await open(page, {
      auctions: [listing('a1', 'Palmer', { status: 'sold', current_bid: 7 }), listing('a2', 'Saka', { status: 'cancelled' })],
      rows: { trade_proposals: [offer('t1', 'S-u2', 'S-u3', { status: 'rejected' })] },
    });
    await expect(page.getByText('✓ SOLD')).toHaveCount(0);
    await page.getByRole('button', { name: /RECENT AUCTIONS \(2\)/ }).click();
    await expect(page.getByText('✓ SOLD')).toBeVisible();
    await page.getByRole('button', { name: /LEAGUE TRADE HISTORY \(1\)/ }).click();
    await expect(trade(page, 'Priya → Tom')).toContainText('DECLINED');
  });

  test('without anything going on it says so, and when it cannot be read it does not', async ({ page }) => {
    await open(page);
    await expect(page.getByText('No active auctions')).toBeVisible();
    let broken = true;
    await open(page, { refuse: (method, table) => broken && ['auction_listings', 'trade_proposals'].includes(table) });
    await expect(page.getByText(/could not be loaded/i).first()).toBeVisible();
    await expect(page.getByText(/No active auctions|No pending offers|No activity yet/)).toHaveCount(0);
    broken = false;
    await page.getByRole('button', { name: 'Try again' }).first().click();
    await expect(page.getByText('No active auctions')).toBeVisible();
  });
});
