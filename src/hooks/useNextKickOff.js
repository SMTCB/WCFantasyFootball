import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// When the next match starts in the leagues of this Clubhouse, or null when there is none to be found.
export function useNextKickOff(circleId) {
  const [found, setFound] = useState(null); // { circleId, at }
  useEffect(() => {
    if (!circleId) return undefined;
    let alive = true;
    (async () => {
      const { data: leagues } = await supabase.from('leagues').select('tournament_id').eq('circle_id', circleId).eq('archived', false);
      const ids = [...new Set((leagues ?? []).map(l => l.tournament_id).filter(Boolean))];
      const { data } = ids.length
        ? await supabase.from('fixtures').select('kickoff_at').in('tournament_id', ids).gt('kickoff_at', new Date().toISOString()).order('kickoff_at', { ascending: true }).limit(1)
        : {};
      if (alive) setFound({ circleId, at: data?.[0]?.kickoff_at ?? null });
    })();
    return () => { alive = false; };
  }, [circleId]);
  return found?.circleId === circleId ? found.at : null;
}
