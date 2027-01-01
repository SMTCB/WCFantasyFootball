import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const REFRESH_MS = 60 * 1000;

// The points of everybody in the rounds that bets are about, while they are played: { "league:round": Map(user -> points) }.
// The same numbers as the Matchweek tab and Home. `keys` is a list of roundKeys with | between them.
export function useRoundPoints(keys) {
  const [points, setPoints] = useState({});

  const load = useCallback(async () => {
    if (!keys) return;
    const rounds = keys.split('|');
    const results = await Promise.all(rounds.map(p => supabase.rpc('get_live_league_table', {
      p_league_id: p.slice(0, p.indexOf(':')), p_matchday_id: p.slice(p.indexOf(':') + 1),
    })));
    const next = {};
    results.forEach((r, i) => {
      if (r.error || !Array.isArray(r.data)) return;
      next[rounds[i]] = new Map(r.data.map(row => [row.user_id, Number(row.matchday_points ?? 0)]));
    });
    setPoints(prev => ({ ...prev, ...next }));
  }, [keys]);

  useEffect(() => {
    if (!keys) return undefined;
    load();
    const t = setInterval(load, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [keys, load]);

  return { points, refresh: load };
}
