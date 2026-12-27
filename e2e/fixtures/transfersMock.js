// The Transfers page of the test league: moves in rounds 4 and 5. With `draft` a draft league, with the report of the
// season draft and of one wishlist round. Takes the same options as mockMyTeam.
import { mockMyTeam, MOCK_LEAGUE_ID } from './myTeamMock.js';

const ME = '00000000-0000-0000-0000-000000000000';
const day = d => new Date(Date.now() + d * 864e5).toISOString();
const move = (id, user_id, round, d, player_in, player_out) => ({ id, user_id, matchday_id: `T1-r${round}`, player_in: player_in ?? null, player_out: player_out ?? null, event_at: day(d) });
const pick = (round, order_index, user_id, player_id, wishlist_rank) => ({ round, order_index, user_id, player_id, wishlist_rank });

export const MOVES = [
  move('e1', 'u2', 5, -2, 'p8'), move('e2', 'u2', 5, -2.1, null, 'p9'), move('e3', ME, 5, -3, 'm1'),
  move('e4', 'u3', 4, -9, 'p8'), move('e5', 'u3', 4, -9.1, null, 'p13'),
  { ...move('e6', 'u3', 1, -30, 'p1'), matchday_id: null }, // before the first round
];

const REPORTS = [
  { id: 'g1', entry_type: 'draft_report', published_at: day(-40), headline: 'DRAFT SETTLED: 3 squads allocated',
    bullets: JSON.stringify([{ text: '1 manager enters with an incomplete squad' }, { player_id: 'p14', wanted_by: 3, winner_id: ME }, { player_id: 'p8', wanted_by: 2, winner_id: 'u2' }]),
    full_data: { snake_order: [ME, 'u2', 'u3'], total_managers: 3, contested_count: 2,
      pick_log: [pick(1, 1, ME, 'p14', 1), pick(1, 2, 'u2', 'p8', 1), pick(1, 3, 'u3', 'p10', 2), pick(2, 1, 'u3', 'p13', 3)],
      allocations: [{ user_id: ME, players: Array(15).fill('p1'), gaps: 0 }, { user_id: 'u3', players: Array(13).fill('p1'), gaps: 2 }] } },
  { id: 'g2', entry_type: 'wishlist_draft_report', published_at: day(-4), headline: 'Wishlist Draft resolved for round 5',
    bullets: JSON.stringify([{ user_id: 'u2', requested: 4, released: 1, gained: 1 }, { user_id: ME, requested: 2, released: 0, gained: 0 }]),
    full_data: JSON.stringify({ round_number: 5, trigger: 'auto', order: ['u2', ME, 'u3'],
      submissions: [{ user_id: 'u2', target_ids: ['m5'], drop_ids: ['p9'] }, { user_id: ME, target_ids: ['m5', 'm6'], drop_ids: [] }],
      pick_log: [pick(1, 1, 'u2', 'm5', 1)],
      skip_log: [
        { user_id: ME, player_id: 'm5', wishlist_rank: 1, reason: 'taken', detail: 'picked_this_round', picked_by: 'u2' },
        { user_id: ME, player_id: 'm6', wishlist_rank: 2, reason: 'budget' },
        { user_id: ME, player_id: 'gone', wishlist_rank: 3, reason: 'unknown_player' },
      ],
      formation_safety_net: [{ user_id: 'u3', direction: 'gained', player_id: 'm2', position: 'FWD' }] }) },
].map(r => ({ league_id: MOCK_LEAGUE_ID, ...r }));

export async function openTransfers(page, { draft = false, slowMoves = false, answers = {}, rows = {}, ...opts } = {}) {
  const calls = await mockMyTeam(page, {
    draft, ...opts,
    answers: { get_league_market_events: MOVES, ...answers },
    rows: {
      users: [{ id: ME, username: 'Demo Manager' }, { id: 'u2', username: 'Priya' }, { id: 'u3', username: 'Tom' }],
      transfer_windows: [4, 5].map(n => ({ league_id: MOCK_LEAGUE_ID, round_number: n, opens_at: day(-10), closes_at: day(n === 5 ? -1 : -8), window_type: 'unlimited' })),
      gazette_entries: draft ? REPORTS : [],
      draft_submissions: draft ? [{ league_id: MOCK_LEAGUE_ID, user_id: ME, status: 'processed', player_ids: ['p14', 'p10'] }, { league_id: MOCK_LEAGUE_ID, user_id: 'u3', status: 'processed', player_ids: ['p14', 'p10', 'p13'] }] : [],
      wishlist_draft_submissions: draft ? [{ league_id: MOCK_LEAGUE_ID, status: 'processed', target_ids: ['m5', 'p14'] }] : [],
      ...rows,
    },
  });
  if (slowMoves) await page.route('**/rest/v1/rpc/get_league_market_events*', async route => { await new Promise(r => setTimeout(r, 1500)); await route.fallback(); });
  await page.goto(`/league/${MOCK_LEAGUE_ID}?tab=market_report`);
  return calls;
}
