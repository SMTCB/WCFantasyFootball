// The statistics of the test league: twelve managers, of whom two have played. Two rounds are settled and a third
// is being played. Takes the same options as mockMyTeam.
import { mockMyTeam, MOCK_LEAGUE_ID } from './myTeamMock.js';
import { ME } from './clubhouseMock.js';

const id = n => `fp-${n}-T1`;
const player = (n, name, position, price) => ({ id: id(n), forza_player_id: String(n), tournament_id: 'T1', name, position, price, club: 'Arsenal' });
const PLAYERS = [player(1, 'Keeper One', 'GK', 5), player(2, 'Keeper Two', 'GK', 4), player(3, 'Back One', 'DEF', 5), player(4, 'Back Two', 'DEF', 4),
  player(5, 'Mid One', 'MID', 8), player(6, 'Mid Two', 'MID', 6), player(7, 'Striker', 'FWD', 10)];
const SCORES = { F1: [2, 6, 6, 2, 5.4, 8, 3], F2: [1, 0, -1, 2, 4, 2, 12], F3: [null, null, null, null, null, 3, 2] };
const XI = { me: [1, 3, 4, 5, 7].map(id), u2: [2, 3, 4, 6, 7].map(id) }, BENCH = { me: [2, 6].map(id), u2: [1, 5].map(id) };
const points = (squad_id, who, round, total, more = {}) => ({
  squad_id, matchday_id: `T1-r${round}`, total,
  points_breakdown: round < 3 ? { effective_xi: XI[who], bench_players: BENCH[who], effective_captain_id: who === 'me' ? id(7) : id(6), ...more } : { live_xi: XI[who] },
});

export async function openStats(page, { played = true, rows = {}, ...opts } = {}) {
  const league = { id: MOCK_LEAGUE_ID, name: 'TEST_Sunday League', tournament_id: 'T1', format: 'classic', league_mode: 'classic', commissioner_id: ME, sport: 'football', squad_size: 15, budget_total: 100 };
  const member = (user_id, username, total_points, rank) => ({ league_id: MOCK_LEAGUE_ID, user_id, rank, total_points, users: { username }, leagues: league });
  await mockMyTeam(page, {
    squad: { players: [...XI.me, ...BENCH.me], starting_xi: XI.me, captain_id: id(7), users: { username: 'Demo Manager' } },
    ...opts,
    rows: {
      league_members: played
        ? [member(ME, 'Demo Manager', 62, 1), member('u2', 'Priya', 56, 2), ...Array.from({ length: 9 }, (_, i) => member(`x${i}`, `Guest ${i}`, 10, 3 + i)), member('u3', 'Tom', 0, 12)]
        : [member(ME, 'Demo Manager', 0, 1), member('u2', 'Priya', 0, 1)],
      squads: [
        { id: 'TEST_S1', user_id: ME, league_id: MOCK_LEAGUE_ID, matchday_id: 'T1-r3', players: [...XI.me, ...BENCH.me], starting_xi: XI.me, captain_id: id(7), budget_remaining: 1, users: { username: 'Demo Manager' }, created_at: '2026-11-20T00:00:00Z' },
        { id: 'S-u2', user_id: 'u2', league_id: MOCK_LEAGUE_ID, matchday_id: 'T1-r3', players: [...XI.u2, ...BENCH.u2], starting_xi: XI.u2, captain_id: id(6), users: { username: 'Priya' }, created_at: '2026-11-19T00:00:00Z' },
      ],
      // The striker also played another tournament, for another price.
      players: [...PLAYERS, { ...PLAYERS[6], id: 'fp-7-T0', tournament_id: 'T0', price: 1 }],
      fixtures: ['F1', 'F2', 'F3'].map((f, i) => ({ id: f, matchday_id: `T1-r${i + 1}`, tournament_id: 'T1', status: i < 2 ? 'finished' : 'live', kickoff_at: `2026-12-0${i + 1}T15:00:00Z`, home_team: 'Arsenal', away_team: 'Everton' })),
      fantasy_points: !played ? [] : [
        points('TEST_S1', 'me', 1, 21), points('TEST_S1', 'me', 2, 26, { transfer_penalty_deduction: 4 }), points('TEST_S1', 'me', 3, 5),
        points('S-u2', 'u2', 1, 33), points('S-u2', 'u2', 2, 17), points('S-u2', 'u2', 3, 6),
      ],
      player_match_stats: !played ? [] : Object.entries(SCORES).flatMap(([fixture_id, all]) => all.flatMap((fantasy_points, i) => (fantasy_points === null ? [] : [{ player_id: id(i + 1), fixture_id, fantasy_points, minutes_played: 90 }]))),
      ...rows,
    },
  });
  await page.goto(`/league/${MOCK_LEAGUE_ID}?tab=stats`);
}
