import { supabase } from './supabase';
import { POS_ORDER } from './formations';

/**
 * The players a manager has now in one league, from keeper to forward. The squad comes first: it
 * holds the transfers made after a draft. Before there is a squad, what the draft gave them.
 */
export async function leagueRoster(leagueId, userId) {
  const { data: squad } = await supabase.from('squads').select('players')
    .eq('league_id', leagueId).eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  let ids = squad?.players ?? [];
  if (!ids.length) {
    const { data: drafted } = await supabase.from('draft_allocations').select('allocated_players')
      .eq('league_id', leagueId).eq('user_id', userId);
    ids = (drafted ?? []).flatMap(d => d.allocated_players ?? []);
  }
  if (!ids.length) return [];
  const { data: players } = await supabase.from('players').select('id,name,position,club,price').in('id', ids);
  return [...(players ?? [])].sort((a, b) => POS_ORDER.indexOf(a.position) - POS_ORDER.indexOf(b.position));
}
