import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const need = ({ data, error }) => { if (error) throw error; return data ?? []; };

/** The leagues I am in, by name, with how many people are in each. Only those of `circleId`, if given. */
export function useMyLeagues(userId, circleId) {
  const [state, setState] = useState({ leagues: [], loading: true, failed: false });

  const reload = useCallback(async () => {
    if (!userId) return;
    setState(s => ({ ...s, loading: true }));
    try {
      const [mine, inCircle] = await Promise.all([
        supabase.from('league_members').select('league_id, rank, total_points, role, leagues ( id, name, format, tournament_id, created_by, h2h_enabled, draft_deadline, cup_phase, league_mode, archived )').eq('user_id', userId).then(need),
        circleId ? supabase.from('circle_leagues').select('league_id').eq('circle_id', circleId).then(need) : null,
      ]);
      const wanted = inCircle && new Set(inCircle.map(r => r.league_id));
      const leagues = mine.filter(l => !wanted || wanted.has(l.league_id));
      const people = leagues.length ? await supabase.from('league_members').select('league_id').in('league_id', leagues.map(l => l.league_id)).then(need) : [];
      setState({
        loading: false, failed: false,
        leagues: leagues
          .map(l => ({ ...l, member_count: people.filter(p => p.league_id === l.league_id).length }))
          .sort((a, b) => (a.leagues?.name ?? '').localeCompare(b.leagues?.name ?? '')),
      });
    } catch (err) {
      console.error('[useMyLeagues]', err);
      setState({ leagues: [], loading: false, failed: true });
    }
  }, [userId, circleId]);

  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}
