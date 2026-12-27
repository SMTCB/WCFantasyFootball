// One match as the data provider sends it, read by the real function: who scored, how long everybody
// played and what they let in. All points come from these rows. A tournament of its own.
import { test, expect } from '@playwright/test';
import { feedRow, feedRows, makeFeedTournament, runFeed } from './football.js';

test.describe.configure({ mode: 'serial' });

const CUP = 'TEST_MATCH';
const TEAM = { home: { id: 'mh', name: 'TEST_Hosts' }, away: { id: 'mv', name: 'TEST_Visitors' } };
const HOME = { hk: 'goalkeeper', hd: 'defender', hm: 'midfielder', hf: 'attacker', hs: 'midfielder', hb: 'goalkeeper' };
const AWAY = { vk: 'goalkeeper', vd: 'defender', vf: 'attacker' };
const squad = list => ({ players: Object.entries(list).map(([id, position]) => ({ id, last_name: `TEST_${id}`, position })) });
const on = (...ids) => ids.map(player_id => ({ player_id }));
const event = (match_minute, team_side, type, player, more = {}) => ({ match_minute, team_side, type, player: { id: player }, ...more });

const game = id => ({ id, round: 1, kickoff_at: '2026-01-10T20:00:00.000Z', status: 'before', home_team: TEAM.home, away_team: TEAM.away });
const read = (id, { score, lineups, periods, stats }, more = {}) => runFeed('ingest-match-events', { forza_match_id: id }, {
  [`/v1/matches/${id}`]: score ? { match: { status: 'after', home_team: TEAM.home, away_team: TEAM.away, score: { current: score } } } : 500,
  [`/v1/matches/${id}/lineups`]: lineups ? { lineups } : 404,
  [`/v2/matches/${id}/periods`]: periods ? { periods } : 404,
  [`/v2/matches/${id}/player_statistics`]: stats ? { player_statistics: stats } : 404,
  ...more,
});
const rowsOf = (table, match) => feedRows(table, `f-${match}`, 'fixture_id');
const line = async (match, id) => (await rowsOf('player_match_stats', match)).find(r => r.player_id === `fp-${id}-${CUP}`);

// Hosts 3, Visitors 1: a goal from open play and a penalty by hf, an own goal by vd, and one back by vf.
const FULL = {
  score: [3, 1],
  lineups: {
    home: { pitch_players: on('hk', 'hd', 'hm', 'hf'), bench_players: on('hs', 'hb') },
    away: { pitch_players: [...on('vk', 'vf'), { player_id: 'vd', event_digest: { own_goal_count: 1 } }] },
  },
  periods: [
    { name: 'First half', events: [
      event('10', 'home', 'goal', 'hf', { assisting_player: { id: 'hm' }, score: [1, 0] }),
      event('30', 'home', 'missed_goal', 'hd', { detail: 'penalty' }),
      event('40', 'away', 'card', 'vd', { detail: 'yellow' }),
    ] },
    { name: 'Second half', events: [
      event('50', 'away', 'goal', 'vd', { detail: 'own_goal', score: [2, 0] }),
      { match_minute: '60', team_side: 'home', type: 'substitution', player_out: { id: 'hm' }, player_in: { id: 'hs' } },
      event('70', 'home', 'goal', 'hf', { detail: 'penalty', score: [3, 0] }),
      event('75', 'away', 'card', 'vd', { detail: 'yellow' }),
      event('80', 'away', 'goal', 'vf', { score: [3, 1] }),
    ] },
  ],
  // The provider counts penalties and own goals as goals, and leaves out whoever did nothing of note.
  stats: { goals: [['hf', 'mh', 2], ['vd', 'mv', 1], ['vf', 'mv', 1]], assists: [['hm', 'mh', 1]], yellow_cards: [['vd', 'mv', 2]], saves: [['vk', 'mv', 4]] },
};
FULL.stats = Object.fromEntries(Object.entries(FULL.stats).map(([k, list]) => [k, list.map(([player_id, team_id, value]) => ({ player_id, team_id, value }))]));

test.beforeAll(async () => {
  await makeFeedTournament(CUP);
  await runFeed('sync-fixtures', CUP, { [`/v1/tournaments/${CUP}/matches`]: { matches: ['g1', 'g2', 'g3'].map(game) } });
  await runFeed('sync-players', CUP, { '/v1/teams/mh/squad': squad(HOME), '/v1/teams/mv/squad': squad(AWAY) });
});

test('everybody gets their own goals, cards and minutes, and only what was let in while they played', async () => {
  await read('g1', FULL);
  expect(await feedRow('fixtures', 'f-g1')).toMatchObject({ status: 'finished', home_score: 3, away_score: 1 });
  // One from open play, one penalty: never both for the same goal.
  expect(await line('g1', 'hf')).toMatchObject({ goals: 1, penalty_scored: 1, minutes_played: 90, goals_conceded: 1, clean_sheet: false });
  // Off after an hour, before the goal against.
  expect(await line('g1', 'hm')).toMatchObject({ assists: 1, minutes_played: 60, goals_conceded: 0, clean_sheet: true });
  expect(await line('g1', 'hs')).toMatchObject({ minutes_played: 30, goals_conceded: 1 });
  // The provider had nothing on this keeper: his minutes come from the line-up.
  expect(await line('g1', 'hk')).toMatchObject({ minutes_played: 90, goals_conceded: 1, penalty_saved: 0 });
  expect(await line('g1', 'hb')).toMatchObject({ minutes_played: 0, penalty_saved: 0 });
  expect(await line('g1', 'hd')).toMatchObject({ penalty_missed: 1, red_cards: 0 });
  expect(await line('g1', 'vk')).toMatchObject({ penalty_saved: 1, saves: 4, goals_conceded: 3 });
  // Two yellow cards are a red one, and an own goal is no goal. Sent off, he still shares in what comes in later.
  expect(await line('g1', 'vd')).toMatchObject({ goals: 0, own_goals: 1, yellow_cards: 2, red_cards: 1, goals_conceded: 3 });
});

test('the points follow at once, and the match has its events once, also when it is read again', async () => {
  expect(Number((await line('g1', 'hf')).fantasy_points)).toBeGreaterThan(Number((await line('g1', 'hs')).fantasy_points));
  const before = await rowsOf('match_events', 'g1');
  expect(before.map(e => e.type).sort()).toEqual(['goal', 'goal', 'goal', 'goal', 'penalty_missed', 'red', 'sub', 'yellow', 'yellow']);
  expect(before.find(e => e.type === 'goal' && e.minute === '10')).toMatchObject({ team: 'TEST_Hosts', outcome: { is_penalty: false, assist_player: `fp-hm-${CUP}` } });
  await read('g1', FULL);
  expect(await rowsOf('match_events', 'g1')).toHaveLength(before.length);
  expect(await rowsOf('player_match_stats', 'g1')).toHaveLength(9);
});

test('extra time and a shoot-out count, also when the statistics are missing', async () => {
  await read('g2', {
    score: [1, 1],
    lineups: { home: { pitch_players: on('hk', 'hd', 'hf') }, away: { pitch_players: on('vk', 'vd', 'vf') } },
    periods: [
      { name: 'Second half', events: [event('90+2', 'home', 'goal', 'hf')] },
      { name: 'Extra time', events: [event('118', 'away', 'goal', 'vf'), event('120+1', 'away', 'card', 'vf', { detail: 'yellow' })] },
      { name: 'Penalty Shootout', events: [
        event(null, 'home', 'penalty_shootout_shot', 'hf', { scored: true }), event(null, 'away', 'penalty_shootout_shot', 'vf', { scored: false }), event(null, 'home', 'penalty_shootout_shot', 'hd', { scored: true }),
      ] },
    ],
  });
  expect(await line('g2', 'hf')).toMatchObject({ goals: 1, minutes_played: 120, shootout_scored: 1, penalty_scored: 0 });
  expect(await line('g2', 'vf')).toMatchObject({ goals: 1, shootout_missed: 1, penalty_missed: 0 });
  expect(await line('g2', 'hk')).toMatchObject({ shootout_saved: 1, penalty_saved: 0, goals_conceded: 1 });
});

test('when the events miss a goal, the final score decides what was let in', async () => {
  await read('g3', { ...FULL, score: [3, 2] });
  expect(await line('g3', 'hm')).toMatchObject({ minutes_played: 60, goals_conceded: 2, clean_sheet: false });
});

test('a match the provider cannot give changes nothing, and statistics that cannot be saved are reported', async () => {
  const before = await rowsOf('player_match_stats', 'g1');
  expect(await read('g1', { score: null })).toMatchObject({ players_ingested: 0 });
  expect(await rowsOf('player_match_stats', 'g1')).toEqual(before);
  await read('g3', FULL, { '/rest/v1/player_match_stats': 500 });
  const reports = await feedRows('edge_function_errors', 'ingest-match-events', 'function');
  expect(reports.filter(r => r.severity === 'critical' && /statistics/.test(r.message))).toHaveLength(1);
});
