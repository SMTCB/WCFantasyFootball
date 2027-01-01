import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// Which of my Clubhouses make bets in one tap. When that cannot be read they get the forms of before, which always work.
export function useOneTap(userId) {
  const [ids, setIds] = useState(null);
  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    supabase.from('p2p_bet_circles').select('circle_id').then(({ data }) => { if (alive) setIds((data ?? []).map(c => c.circle_id)); });
    return () => { alive = false; };
  }, [userId]);
  return { ready: !!ids, has: useCallback(id => !!ids?.includes(id), [ids]) };
}
