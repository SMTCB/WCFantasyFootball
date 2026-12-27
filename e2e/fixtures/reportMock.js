// The round report of the test league: three managers and two rounds that are settled, or with `live` a third
// one that is being played. Takes the same options as mockMyTeam.
import { mockMyTeam, MOCK_LEAGUE_ID } from './myTeamMock.js';

const day = d => new Date(Date.now() + d * 864e5).toISOString();
const XI = ['p1', 'p3', 'p4', 'p5', 'p8', 'p9', 'p10', 'p11', 'p13', 'p14'];
const points = (round, squad_id, total, more = {}) => ({ squad_id, matchday_id: round, total, points_breakdown: { effective_xi: XI, bench_players: [], effective_captain_id: 'p10', ...more } });
const played = (fixture_id, player_id, fantasy_points, more = {}) => ({ player_id, fixture_id, fantasy_points, minutes_played: 90, ...more });
const match = (id, round, kickoff, status, home_team, away_team, home_score, away_score) => ({ id, matchday_id: round, tournament_id: 'T1', kickoff_at: day(kickoff), status, home_team, away_team, home_score, away_score });

export async function openReport(page, { live = false, rows = {}, ...opts } = {}) {
  const calls = await mockMyTeam(page, {
    rivals: [['u2', XI], ['u3', XI]],
    ...opts,
    rows: {
      matchday_deadlines: [['T1-r4', -9], ['T1-r5', -2], ['T1-r6', live ? -0.1 : 5]].map(([matchday_id, d]) => ({ matchday_id, deadline_at: day(d), tournament_id: 'T1' })),
      fixtures: [
        match('F4', 'T1-r4', -8.9, 'finished', 'Fulham', 'Arsenal', 0, 3),
        match('F51', 'T1-r5', -1.9, 'finished', 'Chelsea', 'Arsenal', 2, 1), match('F52', 'T1-r5', -1.8, 'finished', 'Manchester City', 'Liverpool', 2, 0),
        live ? match('F6', 'T1-r6', -0.05, 'live', 'Everton', 'Arsenal', 0, 1) : match('F6', 'T1-r6', 5.1, 'scheduled', 'Everton', 'Arsenal', null, null),
      ],
      fantasy_points: [
        points('T1-r4', 'TEST_S1', 60), points('T1-r4', 'S-u2', 30), points('T1-r4', 'S-u3', 20),
        // Round 5: p15 did not play, so p12 came in, and I had bought one player too many.
        points('T1-r5', 'TEST_S1', 41, { effective_xi: [...XI, 'p12'], bench_players: ['p2', 'p6', 'p7', 'p15'], auto_subs: [{ out: 'p15', in: 'p12' }], transfer_penalty_deduction: 4 }),
        points('T1-r5', 'S-u2', 45), points('T1-r5', 'S-u3', 38),
        ...(live ? [{ squad_id: 'TEST_S1', matchday_id: 'T1-r6', total: 14, points_breakdown: { live_xi: ['p1', 'p3', 'p8', 'p2'], live_players: ['p1', 'p3', 'p8', 'p2', 'p7'], is_triple_captain: false } }] : []),
      ],
      player_match_stats: [
        played('F4', 'p10', 1), played('F4', 'p8', 12, { goals: 2 }),
        played('F51', 'p10', 8, { goals: 1, breakdown: { appearance: 2, goals: 5, shots_on_target: 1 } }), played('F51', 'p8', 6), played('F51', 'p12', 3), played('F51', 'p6', 1),
        ...['p1', 'p3', 'p4', 'p5', 'p9', 'p11'].map(p => played('F51', p, 2)), played('F52', 'p14', 9, { goals: 2 }), played('F52', 'p13', -1, { yellow_cards: 1 }),
        played('F6', 'p1', 2), played('F6', 'p3', 1), played('F6', 'p8', 5.4), played('F6', 'p7', 4),
      ],
      bet_submissions: [{ user_id: 'u3', is_correct: true, reward_awarded: 10, bet_instances: { league_id: MOCK_LEAGUE_ID, created_at: day(-1.95), scope_type: 'match', scope_ref: 'F51', title: 'Chelsea win', reward_type: 'points', status: 'resolved' } }],
      ...rows,
    },
  });
  await page.goto(`/league/${MOCK_LEAGUE_ID}?tab=recap`);
  return calls;
}
