import { matchesPlayerSearch } from './players';
import { MARKET_SORTS, DEFAULT_MARKET_SORT, sortMarketPlayers } from './marketSort';

export const PRICE_CEILING = 15; // the price slider runs from €0M to €15M; at the top it means "any price"

/**
 * The market list for `f` (see useMarketFilters), my own players first.
 * `m`: { mine: Set, canSign(player), knockedOut: Set, isTaken(id), statsMap, minutesMap }
 */
export function marketList(players, f, m) {
  const clubs = new Set(f.clubs);
  const points = id => (m.statsMap[id] ?? []).reduce((sum, p) => sum + (p ?? 0), 0);
  const shown = players.filter(p => {
    if (f.position !== 'ALL' && p.position !== f.position) return false;
    if (!matchesPlayerSearch(p.name, f.search)) return false;
    if (clubs.size > 0 && !clubs.has(p.club)) return false;
    if (p.price < f.priceMin || (f.priceMax < PRICE_CEILING && p.price > f.priceMax)) return false;
    if (f.minPoints > 0 && points(p.id) < f.minPoints) return false;
    if (m.mine.has(p.id)) return true;
    return !(f.signable && !m.canSign(p))
      && !(f.hideOut && m.knockedOut.has(p.club))
      && !(f.hideTaken && m.isTaken(p.id));
  });
  // Before the first round there is nothing to sort by points.
  const needsStats = MARKET_SORTS.find(s => s.id === f.sort)?.needsStats;
  const sortKey = needsStats && Object.keys(m.statsMap).length === 0 ? DEFAULT_MARKET_SORT : f.sort;
  return sortMarketPlayers(shown, { sortKey, ownedIds: [...m.mine], statsMap: m.statsMap, minutesMap: m.minutesMap });
}
