import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { clubsOut } from '../lib/clubsOut';

/**
 * Returns the Set of eliminated club names for this league.
 *
 * Draft/cup leagues: authoritative `cup_active_clubs.eliminated_at IS NOT NULL`
 * (set by sync_cup_eliminations, manually correctable via eliminate_cup_club).
 * Client-side safety check: if a club is marked eliminated in the DB but has a
 * future fixture in the tournament, it is NOT shown as eliminated — this prevents
 * the race condition where sync_cup_eliminations runs before the next-round
 * fixture schedule is published by Forza's sync cron.
 *
 * Classic leagues have no list, so it is worked out from the matches: src/lib/clubsOut.js.
 * There a club that waits for the next draw does not count as out.
 */
export function useEliminatedClubs(leagueId, tournamentId) {
  const [eliminatedClubs, setEliminatedClubs] = useState(new Set());

  const load = useCallback(async () => {
    if (!leagueId) { setEliminatedClubs(new Set()); return; }

    const { data: cupRows } = await supabase
      .from('cup_active_clubs')
      .select('club_id, eliminated_at')
      .eq('league_id', leagueId);

    if (cupRows && cupRows.length > 0) {
      const dbEliminated = new Set(cupRows.filter(r => r.eliminated_at).map(r => r.club_id));

      // Safety check: if the tournament is known, reinstate any DB-eliminated club
      // that still has a future fixture. This catches the race where sync_cup_eliminations
      // ran before the next round's schedule was published.
      if (tournamentId && dbEliminated.size > 0) {
        const { data: fixtures } = await supabase
          .from('fixtures')
          .select('home_team, away_team, status, kickoff_at')
          .eq('tournament_id', tournamentId);

        if (fixtures) {
          const now = Date.now();
          const hasFuture = new Set();
          fixtures.forEach(f => {
            [f.home_team, f.away_team].forEach(team => {
              if (!team) return;
              if (f.status !== 'finished' && new Date(f.kickoff_at).getTime() > now) {
                hasFuture.add(team);
              }
            });
          });
          // Remove any club the DB thinks is eliminated but actually has a future game
          hasFuture.forEach(club => dbEliminated.delete(club));
        }
      }

      setEliminatedClubs(dbEliminated);
      return;
    }

    if (!tournamentId) { setEliminatedClubs(new Set()); return; }

    const { data: fixtures } = await supabase
      .from('fixtures')
      .select('home_team, away_team, home_score, away_score, round_number, status, kickoff_at')
      .eq('tournament_id', tournamentId);
    setEliminatedClubs(clubsOut(fixtures ?? []));
  }, [leagueId, tournamentId]);

  useEffect(() => { load(); }, [load]);

  return eliminatedClubs;
}
