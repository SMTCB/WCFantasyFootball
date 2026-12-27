import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { fetchRoundBets } from '../lib/roundBets';
import { ranked, roundNo, STAT_COLUMNS, teamBehind, teamLines, tradesByRound } from '../lib/roundReport';
import { rows, useLoaded } from './useLoaded';

const DEADLINE = 'matchday_id, deadline_at';

// The rounds whose deadline has passed, and the next one if a match of it has already been played.
async function startedRounds(tournamentId) {
  const now = new Date().toISOString();
  const [past, [next]] = await Promise.all([
    rows(supabase.from('matchday_deadlines').select(DEADLINE).eq('tournament_id', tournamentId).lte('deadline_at', now)),
    rows(supabase.from('matchday_deadlines').select(DEADLINE).eq('tournament_id', tournamentId).gt('deadline_at', now).order('deadline_at').limit(1)),
  ]);
  past.sort((a, b) => roundNo(a.matchday_id) - roundNo(b.matchday_id));
  if (!next) return past;
  const early = await rows(supabase.from('fixtures').select('id').eq('matchday_id', next.matchday_id).in('status', ['live', 'finished']).limit(1));
  return early.length ? [...past, next] : past;
}

// Everything of a league that does not change with the round on the page.
async function loadLeague(leagueId, tournamentId, h2h) {
  const [rounds, squads, trades, duels] = await Promise.all([
    startedRounds(tournamentId),
    rows(supabase.from('squads').select('id, user_id, players, starting_xi, captain_id').eq('league_id', leagueId).order('created_at', { ascending: false })),
    rows(supabase.from('trade_proposals').select('proposer_squad_id, target_squad_id, points_sweetener, resolved_at, created_at')
      .eq('league_id', leagueId).eq('status', 'accepted').gt('points_sweetener', 0)),
    h2h ? rows(supabase.rpc('get_h2h_standings', { p_league_id: leagueId })) : [],
  ]);
  const bets = rounds.length ? await fetchRoundBets({ leagueId, tournamentId, roundIds: rounds.map(r => r.matchday_id) }) : {};
  return {
    rounds, bets, trades: tradesByRound(trades, rounds),
    squads: [...new Map([...squads].reverse().map(s => [s.user_id, s])).values()], // the newest of each manager
    duelPoints: Object.fromEntries(duels.map(d => [d.user_id, d.total_h2h_pts ?? 0])),
  };
}

async function loadRound(squads, round) {
  const [points, fixtures] = await Promise.all([
    squads.length ? rows(supabase.from('fantasy_points').select('squad_id, total, points_breakdown').in('squad_id', squads.map(s => s.id)).eq('matchday_id', round)) : [],
    rows(supabase.from('fixtures').select('id, home_team, away_team, home_score, away_score, status, kickoff_at').eq('matchday_id', round).order('kickoff_at')),
  ]);
  return { points, fixtures };
}

// The report of one league, round by round. `lines` and `fixtures` are null while they load.
export function useRoundReport({ leagueId, tournamentId, h2h }) {
  const league = useLoaded(leagueId && tournamentId && `round report ${leagueId}`, () => loadLeague(leagueId, tournamentId, h2h));
  const [picked, setPicked] = useState(null);
  const rounds = league.data?.rounds ?? null;
  const round = (rounds?.find(r => r.matchday_id === picked) ?? rounds?.at(-1))?.matchday_id ?? null;
  const report = useLoaded(round && `round ${leagueId} ${round}`, () => loadRound(league.data.squads, round));

  const { points, fixtures } = report.data ?? {};
  return {
    rounds, round, pick: setPicked, fixtures: fixtures ?? null,
    lines: points ? ranked({ ...league.data, points, round }) : null,
    // Until every match is over the points can still change.
    running: !!fixtures?.some(f => f.status !== 'finished') && !points.some(p => p.points_breakdown?.effective_xi?.length),
    duelPoints: league.data?.duelPoints ?? {},
    failed: !!(league.error || report.error),
    retry: league.error ? league.retry : report.retry,
  };
}

// The players behind one line of the report. `lines` is null while it loads.
export function useTeamOfRound({ squad, breakdown, round, fixtures }) {
  const { data, error, retry } = useLoaded(`team ${squad.id} ${round}`, async () => {
    const team = teamBehind(squad, breakdown);
    const ids = [...team.starters, ...team.bench, ...(team.joker ? [team.joker] : [])];
    const [players, stats] = await Promise.all([
      rows(supabase.from('players').select('id, name, position').in('id', ids)),
      rows(supabase.from('player_match_stats').select(STAT_COLUMNS).in('player_id', ids).in('fixture_id', fixtures.map(f => f.id))),
    ]);
    return teamLines(team, players, stats);
  });
  return { lines: data, failed: !!error, retry };
}
