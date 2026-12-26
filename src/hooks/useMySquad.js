import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { mySquad } from '../lib/mySquad';

const need = ({ data, error }) => { if (error) throw error; return data ?? []; };

/** My squad in the round that is open now, or else the last one I had. null = no squad yet. */
async function findSquad(userId, leagueId, tournamentId) {
  let round = null;
  if (tournamentId) {
    const { data } = await supabase
      .from('matchday_deadlines').select('matchday_id')
      .eq('tournament_id', tournamentId).gte('deadline_at', new Date().toISOString())
      .order('deadline_at', { ascending: true }).limit(1).maybeSingle();
    round = data?.matchday_id ?? null;
  }
  const mine = () => supabase.from('squads').select('*').eq('user_id', userId).eq('league_id', leagueId);
  const newest = async q => {
    const { data, error } = await q.order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data;
  };
  const squad = (round && await newest(mine().eq('matchday_id', round))) || await newest(mine());
  return { squad, round: round ?? squad?.matchday_id };
}

async function loadMySquad(userId, leagueId, cfg) {
  const { squad, round } = await findSquad(userId, leagueId, cfg.tournamentId);
  if (!squad) return null;
  const ids = squad.players ?? [];
  const [players, status, stats, fixtures, total] = await Promise.all([
    supabase.from('players').select('*').in('id', ids).then(need),
    supabase.from('player_status').select('*').in('player_id', ids).then(need),
    supabase.from('player_match_stats').select('player_id, fantasy_points, fixture_id').in('player_id', ids).then(need),
    supabase.from('fixtures').select('id, home_team, away_team, status, kickoff_at, home_score, away_score').eq('matchday_id', squad.matchday_id).then(need),
    // squads.is_triple_captain is never reset and holds the chip for the NEXT round during this
    // one, so the scored round says whether the captain counts three times.
    supabase.from('fantasy_points').select('points_breakdown').eq('squad_id', squad.id).eq('matchday_id', round).is('player_id', null).maybeSingle(),
  ]);
  const { toSave, ...mine } = mySquad({ squad, players, status, stats, fixtures, cfg, tripleCaptain: !!total.data?.points_breakdown?.is_triple_captain });
  if (Object.keys(toSave).length > 0) {
    // Not waited for: the next visit tries again.
    supabase.from('squads').update(toSave).eq('id', squad.id)
      .then(({ error }) => { if (error) console.warn('[useMySquad] line-up not saved:', error.message); });
  }
  return mine;
}

/**
 * My squad in one league. `squad` is null when there is none yet, `failed` says it could not be
 * loaded. `setSquad` is for a change the server has already accepted.
 */
export function useMySquad(userId, leagueId, cfg) {
  const [state, setState] = useState({ loading: true, failed: false, squad: null });
  const latest = useRef(0);
  const { loading: cfgLoading, tournamentId } = cfg;

  // `quiet` keeps the team on screen meanwhile.
  const reload = useCallback(async ({ quiet = false } = {}) => {
    const run = ++latest.current;
    if (!quiet) setState(s => ({ ...s, loading: true }));
    let next;
    try {
      next = { loading: false, failed: false, squad: await loadMySquad(userId, leagueId, cfg) };
    } catch (err) {
      console.error('[useMySquad]', err);
      next = { loading: false, failed: true, squad: null };
    }
    if (run === latest.current) setState(next);
  // cfg is a new object only when the league's settings were loaded again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, leagueId, tournamentId, cfgLoading]);

  useEffect(() => {
    if (userId && !cfgLoading) reload();
    return () => { latest.current++; };
  }, [userId, cfgLoading, reload]);

  const setSquad = useCallback(change => setState(s => ({ ...s, squad: change(s.squad) })), []);
  return { ...state, reload, setSquad };
}
