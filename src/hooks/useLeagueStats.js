import { supabase } from '../lib/supabase';
import { leagueNumbers } from '../lib/leagueStats';
import { useLiveUpdates } from './useLiveUpdates';
import { rows, useLoaded } from './useLoaded';

const some = (list, query) => (list.length ? rows(query()) : []);
const unique = list => [...new Set(list.filter(Boolean))];

async function load(leagueId) {
  const [members, all] = await Promise.all([
    rows(supabase.from('league_members').select('user_id, rank, total_points, users(username)').eq('league_id', leagueId).order('total_points', { ascending: false })),
    rows(supabase.from('squads').select('id, user_id, starting_xi, players').eq('league_id', leagueId).order('created_at', { ascending: false })),
  ]);
  const squads = all.filter((s, i) => all.findIndex(o => o.user_id === s.user_id) === i); // the newest of each manager
  const points = await some(squads, () => supabase.from('fantasy_points').select('squad_id, matchday_id, total, points_breakdown').in('squad_id', squads.map(s => s.id)));

  const teams = points.map(p => p.points_breakdown ?? {});
  const ids = unique([...squads.flatMap(s => s.players ?? []), ...teams.flatMap(b => [...(b.effective_xi ?? []), ...(b.bench_players ?? []), b.joker_player_id])]);
  const [players, stats, fixtures] = await Promise.all([
    some(ids, () => supabase.from('players').select('id, name, position, price').in('id', ids)),
    some(ids, () => supabase.from('player_match_stats').select('player_id, fixture_id, fantasy_points, minutes_played').in('player_id', ids)),
    some(points, () => supabase.from('fixtures').select('id, matchday_id, status').in('matchday_id', unique(points.map(p => p.matchday_id)))),
  ]);
  const running = new Set(fixtures.filter(f => f.status !== 'finished').map(f => f.matchday_id));
  return leagueNumbers({
    members: members.map(m => ({ ...m, username: m.users?.username || 'Unknown' })), squads, points, players, stats,
    rounds: Object.fromEntries(fixtures.map(f => [f.id, f.matchday_id])),
    over: new Set(fixtures.map(f => f.matchday_id).filter(r => !running.has(r))),
  });
}

// The numbers of the Stats tab (see lib/leagueStats). They follow the table: a change there loads them again.
export function useLeagueStats(leagueId) {
  const { data, error, retry, refresh } = useLoaded(leagueId && `league stats ${leagueId}`, () => load(leagueId));
  useLiveUpdates(leagueId && `league-stats:${leagueId}`, [{ table: 'league_members', event: 'UPDATE', filter: `league_id=eq.${leagueId}` }], refresh);
  return { numbers: data, failed: !!error, retry };
}
