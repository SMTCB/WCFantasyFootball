// The round a duel on points can be about: the first one that has not started yet.
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';

export function useNextRound(leagueId) {
  const [found, setFound] = useState(null); // { leagueId, round }

  useEffect(() => {
    if (!leagueId) return undefined;
    let alive = true;
    (async () => {
      const { data: league } = await supabase.from('leagues').select('tournament_id').eq('id', leagueId).single();
      const { data } = league?.tournament_id
        ? await supabase.from('matchday_deadlines').select('matchday_id').eq('tournament_id', league.tournament_id)
          .gt('deadline_at', new Date().toISOString()).order('deadline_at', { ascending: true }).limit(1)
        : {};
      if (alive) setFound({ leagueId, round: data?.[0]?.matchday_id ?? null });
    })();
    return () => { alive = false; };
  }, [leagueId]);

  const mine = found?.leagueId === leagueId ? found : null;
  return { round: mine?.round ?? null, loading: !!leagueId && !mine };
}
