// This round and the next, for a duel on round points.
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';

// Current/next gameweek for a league's tournament — same matchday_deadlines pattern
// BetCreatorPanel.jsx uses for its own gameweek picker.
export function useGameweekOptions(leagueId) {
  const [current, setCurrent] = useState(null);
  const [next, setNext]       = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!leagueId) { setCurrent(null); setNext(null); return; }
    let cancelled = false;
    setLoading(true);
    (async () => {
      const { data: league } = await supabase.from('leagues').select('tournament_id').eq('id', leagueId).single();
      const tournamentId = league?.tournament_id;
      if (!tournamentId) {
        if (!cancelled) { setCurrent(null); setNext(null); setLoading(false); }
        return;
      }
      const now = new Date().toISOString();
      const [{ data: nextRows }, { data: currentRows }] = await Promise.all([
        supabase.from('matchday_deadlines').select('matchday_id, deadline_at').eq('tournament_id', tournamentId).gt('deadline_at', now).order('deadline_at', { ascending: true }).limit(1),
        supabase.from('matchday_deadlines').select('matchday_id, deadline_at').eq('tournament_id', tournamentId).lte('deadline_at', now).order('deadline_at', { ascending: false }).limit(1),
      ]);
      if (!cancelled) {
        setCurrent(currentRows?.[0] ?? null);
        setNext(nextRows?.[0] ?? null);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [leagueId]);

  return { current, next, loading };
}
