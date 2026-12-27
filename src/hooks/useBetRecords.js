import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Per member of a Clubhouse: settled bets they were in, and how many they won.
 * A Map, or null until it is known. RLS lets members see each other's settled bets.
 */
export function useBetRecords(circleId) {
  const [state, setState] = useState({ circleId: null, records: null });
  useEffect(() => {
    if (!circleId) return undefined;
    let alive = true;
    supabase
      .from('p2p_bet_participants')
      .select('user_id, is_winner, p2p_bets!inner(circle_id, status)')
      .eq('p2p_bets.circle_id', circleId)
      .eq('p2p_bets.status', 'resolved')
      .eq('status', 'joined')
      .then(({ data }) => {
        if (!alive || !data) return;
        const records = new Map();
        for (const r of data) {
          const mine = records.get(r.user_id) ?? { played: 0, won: 0 };
          records.set(r.user_id, { played: mine.played + 1, won: mine.won + (r.is_winner ? 1 : 0) });
        }
        setState({ circleId, records });
      });
    return () => { alive = false; };
  }, [circleId]);
  return state.circleId === circleId ? state.records : null;
}
