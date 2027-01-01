import { useMemo } from 'react';
import { roundKey } from '../lib/betText';
import { useRoundPoints } from './useRoundPoints';

// Live squad totals for "who scores more this matchweek" bets (MD-9).
// Settled bets use the points saved on the bet; bets still being played read the live table.
//
// Returns { totals: Map(challengeId -> { mine, theirs, final }), refresh }.
export function useChallengeLiveTotals(challenges, userId) {
  const keys = useMemo(
    () => [...new Set((challenges ?? []).filter(c => c.bet_type === 'gw_total' && c.status === 'accepted' && c.league_id && c.matchday_id).map(roundKey))].sort().join('|'),
    [challenges],
  );
  const { points, refresh } = useRoundPoints(keys);

  const totals = useMemo(() => {
    const out = new Map();
    for (const c of challenges ?? []) {
      if (c.bet_type !== 'gw_total') continue;
      const iAmChallenger = c.challenger_id === userId;
      const theirId = iAmChallenger ? c.opponent_id : c.challenger_id;
      const saved = c.challenger_pts != null
        ? { mine: iAmChallenger ? c.challenger_pts : c.opponent_pts, theirs: iAmChallenger ? c.opponent_pts : c.challenger_pts }
        : null;
      const table = c.status === 'accepted' ? points[roundKey(c)] : null;
      if (table) out.set(c.id, { mine: table.get(userId) ?? 0, theirs: table.get(theirId) ?? 0, final: false });
      else if (saved) out.set(c.id, { ...saved, final: c.status === 'resolved' });
    }
    return out;
  }, [challenges, points, userId]);

  return { totals, refresh };
}
