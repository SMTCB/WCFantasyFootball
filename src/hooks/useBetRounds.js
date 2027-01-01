import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// The rounds of my leagues in this Clubhouse that still have no bet on who scores most. None when that cannot be read:
// every other bet works without it.
export function useBetRounds(circleId) {
  const [found, setFound] = useState(null); // { circleId, rounds }
  const load = useCallback(async () => {
    if (!circleId) return;
    const { data } = await supabase.rpc('get_p2p_rounds', { p_circle_id: circleId });
    setFound({ circleId, rounds: (Array.isArray(data) ? data : []).filter(r => !r.bet_id) });
  }, [circleId]);
  useEffect(() => { load(); }, [load]);
  return { rounds: found?.circleId === circleId ? found.rounds : [], refresh: load };
}
