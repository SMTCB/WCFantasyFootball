import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// The leagues of several Clubhouses at once. Returns { byCircle, failed: Set of Clubhouses that could not
// be read, loaded, refresh }. A Clubhouse that fails keeps what it had.
export function useHomeCompetitions(circleIds) {
  const key = circleIds.join(',');
  const [state, setState] = useState({ byCircle: {}, failed: new Set(), loaded: false });

  const refresh = useCallback(async () => {
    const ids = key ? key.split(',') : [];
    const answers = await Promise.all(ids.map(id => supabase.rpc('get_clubhouse_competitions', { p_circle_id: id })));
    setState(old => {
      const byCircle = {};
      const failed = new Set();
      ids.forEach((id, i) => {
        const { data, error } = answers[i];
        if (error || data?.error) { failed.add(id); if (old.byCircle[id]) byCircle[id] = old.byCircle[id]; }
        else byCircle[id] = data ?? { football: [], f1: [], tennis: [] };
      });
      return { byCircle, failed, loaded: true };
    });
  }, [key]);
  useEffect(() => { refresh(); }, [refresh]);

  return { ...state, refresh };
}
