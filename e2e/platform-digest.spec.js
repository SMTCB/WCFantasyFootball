// "Weekly digest" (/recap), opened from a Clubhouse: my team in the round that is being played,
// and the news and my transfers of the last seven days in all my leagues.
import { test, expect } from '@playwright/test';
import { mockMyTeam, MOCK_LEAGUE_ID } from './fixtures/myTeamMock.js';
import { mockClubhouse, CLUB } from './fixtures/clubhouseMock.js';
import { skipOnboarding } from './screen.js';

const at = hours => new Date(Date.now() + hours * 36e5).toISOString();
const league = { name: 'TEST_Sunday League' };
const news = (id, entry_type, headline, hours, bullets = []) =>
  ({ id, entry_type, league_id: MOCK_LEAGUE_ID, headline, bullets, published_at: at(hours), leagues: league });
const match = (id, home_team, away_team, status, score = []) =>
  ({ id, matchday_id: 'epl-r5', home_team, away_team, status, home_score: score[0] ?? null, away_score: score[1] ?? null, kickoff_at: at(status === 'scheduled' ? 3 : -3), tournament_id: 'T1' });
const ROUND = {
  matchday_deadlines: [{ matchday_id: 'epl-r5', tournament_id: 'T1', deadline_at: at(-4) }],
  fixtures: [match('A', 'Chelsea', 'Arsenal', 'finished', [2, 1]), match('B', 'Liverpool', 'Fulham', 'scheduled')],
  player_match_stats: [{ player_id: 'p10', fixture_id: 'A', fantasy_points: 8, minutes_played: 90 }],
  fantasy_points: [{ squad_id: 'TEST_S1', matchday_id: 'epl-r5', total: 23 }],
};
const main = page => page.getByTestId('main-content');

async function open(page, opts) {
  await skipOnboarding(page);
  await mockMyTeam(page, opts);
  await page.goto('/recap');
  await expect(main(page).getByText(/my digest/i)).toBeVisible({ timeout: 15000 });
}

test.describe('Weekly digest', () => {
  test('while a round is played it shows my eleven by match, with points', async ({ page }) => {
    await open(page, { rows: { ...ROUND, gazette_entries: [], transfers: [] } });
    await expect(main(page).getByText('Chelsea 2–1 Arsenal')).toBeVisible();
    await expect(main(page).getByText('Liverpool vs Fulham')).toBeVisible();
    await expect(main(page)).toContainText(/Palmer.*C.*90'.*8/is); // my captain
    await expect(main(page)).toContainText(/23\s*pts/i);
    const rest = main(page).getByText(/No fixture/i);
    await expect(rest).toContainText(/Haaland/i);
    await expect(rest).not.toContainText(/Palmer|Saka|Isak/i); // they play
  });

  test('a round that is over, or a league without one, has no card', async ({ page }) => {
    await open(page, { rows: { ...ROUND, fixtures: [match('A', 'Chelsea', 'Arsenal', 'finished', [2, 1])], gazette_entries: [news('n', 'activity', 'Round 5 is in', -1)], transfers: [] } });
    await expect(main(page).getByText('Round 5 is in')).toBeVisible();
    await page.waitForLoadState('networkidle'); // a card would come after the news
    await expect(main(page).getByText('Chelsea 2–1 Arsenal')).toHaveCount(0);
  });

  test('news and my transfers are in one list, newest first, each with a name for what it is', async ({ page }) => {
    await open(page, { rows: {
      gazette_entries: [
        news('1', 'wishlist_draft_report', 'Wishlist Draft resolved for round 5', -1, JSON.stringify([{ user_id: 'u2', gained: 1 }])),
        news('2', 'activity', 'Priya leads after round 4', -30, [{ text: 'Tom scored 61' }]),
        news('3', 'tennis_result', 'US Open is over', -31),
        ...[1, 2, 3, 4].map(n => news(`b${n}`, 'breaking_news', `TEST_news ${n}`, -40 - n)),
        news('old', 'activity', 'TEST_long ago', -24 * 9),
      ],
      transfers: [{ id: 'x', user_id: '00000000-0000-0000-0000-000000000000', league_id: MOCK_LEAGUE_ID, player_in: 'm1', player_out: 'p15', round_number: 5, transferred_at: at(-2) }],
    } });
    await expect(main(page)).toContainText(/Wishlist Draft resolved.*Watkins.*Wissa.*Priya leads.*Tom scored 61.*US Open is over.*TEST_news 1.*TEST_news 3/s);
    await expect(main(page)).not.toContainText(/TEST_news 4|TEST_long ago/); // three at most, seven days
    await expect(main(page)).not.toContainText(/_REPORT|_RESULT/i); // no code names
    for (const name of ['WISHLIST', 'TRANSFER', 'SCORES', 'TENNIS', 'NEWS']) await expect(main(page).getByText(name, { exact: true }).first(), name).toBeVisible();
  });

  test('nothing happened, and it could not be read, are two different things', async ({ page }) => {
    let broken = true;
    await open(page, { rows: { gazette_entries: [], transfers: [] }, refuse: (method, table) => broken && table === 'gazette_entries' });
    await expect(main(page).getByText('Could not load the digest')).toBeVisible({ timeout: 15000 });
    await expect(main(page).getByText(/all quiet/i)).toHaveCount(0);
    broken = false;
    await main(page).getByRole('button', { name: 'Try again' }).click();
    await expect(main(page).getByText(/all quiet/i)).toBeVisible();
  });

  test('a Clubhouse leads to it', async ({ page }) => {
    await skipOnboarding(page);
    await mockClubhouse(page);
    await page.goto(`/clubhouse/${CLUB}?tab=leagues`);
    await main(page).getByRole('button', { name: /Weekly digest/ }).click();
    await expect(page).toHaveURL(/\/recap$/);
    await expect(main(page).getByText(/my digest/i)).toBeVisible();
  });
});
