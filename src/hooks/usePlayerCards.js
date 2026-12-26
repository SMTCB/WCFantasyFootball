import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Players who miss the next match of this tournament: sent off in the last match their team
 * played. Returns a Map<playerId, intelPatch>. Yellow cards do not stop anyone from playing.
 */
export function usePlayerCards(tournamentId) {
  const [cardMap, setCardMap] = useState(new Map());

  useEffect(() => {
    if (!tournamentId) return;
    let gone = false;
    (async () => {
      const [{ data: reds }, { data: played }] = await Promise.all([
        supabase.from('player_match_stats')
          .select('player_id, red_cards, players(club), fixtures!inner(kickoff_at)')
          .eq('fixtures.tournament_id', String(tournamentId)).eq('fixtures.status', 'finished').gt('red_cards', 0),
        supabase.from('fixtures').select('home_team, away_team, kickoff_at')
          .eq('tournament_id', String(tournamentId)).eq('status', 'finished')
          .order('kickoff_at', { ascending: false }),
      ]);
      if (gone || !reds?.length) return;
      const missesNext = ({ players, fixtures }) =>
        !(played ?? []).some(f => f.kickoff_at > fixtures.kickoff_at && [f.home_team, f.away_team].includes(players?.club));
      setCardMap(new Map(reds.filter(missesNext)
        .map(r => [r.player_id, { status: 'suspended', confidence: 100, reason: 'Red card', risk: 3 }])));
    })();
    return () => { gone = true; };
  }, [tournamentId]);

  return cardMap;
}
