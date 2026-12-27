import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './useAuth';
import { useAutoSave } from './useAutoSave';
import { normalisePlayers } from '../lib/players';

const must = ({ data, count, error }) => { if (error) throw new Error(error.message); return data ?? count; };

/** Throws when any of it cannot be read: a list that looks empty would be saved over the real one. */
async function readDraft(leagueId, userId) {
  const [league, allocated] = await Promise.all([
    supabase.from('leagues').select('draft_deadline').eq('id', leagueId).single().then(must),
    supabase.from('draft_allocations').select('id', { count: 'exact', head: true }).eq('league_id', leagueId).then(must),
  ]);
  if (allocated > 0) return { status: 'done' };
  const [pool, mine] = await Promise.all([
    supabase.rpc('get_cup_available_players', { p_league_id: leagueId }).then(must), // a cup leaves out clubs that are out
    supabase.from('draft_submissions').select('player_ids').eq('league_id', leagueId).eq('user_id', userId).eq('phase', 'group').maybeSingle().then(must),
  ]);
  const byId = new Map(normalisePlayers(pool ?? []).map(p => [p.id, p]));
  return {
    status: 'ready', deadline: league.draft_deadline, players: [...byId.values()],
    list: (mine?.player_ids ?? []).map(id => byId.get(id)).filter(Boolean),
  };
}

/** My list for the first draft of a league: `list` in my order, `edit` changes it and it saves itself. */
export function useDraftList(leagueId) {
  const { user } = useAuth();
  const userId = user?.id;
  const [read, setRead] = useState({ status: 'loading' });

  const auto = useAutoSave(useCallback(async (list, { asked }) => {
    const { error } = await supabase.from('draft_submissions').upsert({
      league_id: leagueId, user_id: userId, phase: 'group', player_ids: list.map(p => p.id),
      // No `status`: a new list is pending by itself, and one the draft has used must stay used. Otherwise
      // a page left open would reopen it, and running the draft again would undo every transfer since.
      ...(asked && { submitted_at: new Date().toISOString() }), // tells the league admin that I am done, not just busy
    }, { onConflict: 'league_id,user_id,phase' });
    return error ? { ok: false, error: error.message } : { ok: true };
  }, [leagueId, userId]));
  const { start } = auto;

  const load = useCallback(async () => {
    if (!leagueId || !userId) return;
    try {
      const next = await readDraft(leagueId, userId);
      if (next.list) start(next.list);
      setRead(next);
    } catch (err) {
      console.error('useDraftList: could not load', err);
      setRead({ status: 'failed' });
    }
  }, [leagueId, userId, start]);
  useEffect(() => { load(); }, [load]);

  const retry = () => { setRead({ status: 'loading' }); load(); };
  return { ...read, ...auto, list: auto.value, edit: auto.change, retry };
}
