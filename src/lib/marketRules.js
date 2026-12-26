// What the market allows, the same rules as execute_transfers_atomic. The server checks again.

export const POSITIONS = ['GK', 'DEF', 'MID', 'FWD'];

/** My team with the pending changes done: who is in, how many per position and per club. */
export function teamAfter(squadIds, basket, players) {
  const ids = new Set(squadIds);
  for (const { type, player } of basket) if (type === 'sell') ids.delete(player.id); else ids.add(player.id);
  const byPosition = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  const byClub = {};
  for (const p of players) {
    if (!ids.has(p.id)) continue;
    if (p.position in byPosition) byPosition[p.position]++;
    byClub[p.club] = (byClub[p.club] ?? 0) + 1;
  }
  return { ids, byPosition, byClub };
}

/**
 * Why I cannot sign this player now, or null when I can.
 * `m`: { team, money, limits, clubCap, squadSize, knockedOut, takenFrom(id) }
 */
export function whyNot(player, m) {
  if (m.takenFrom(player.id)) return 'taken';
  if (m.knockedOut.has(player.club)) return 'out';
  if ((m.team.byClub[player.club] ?? 0) >= m.clubCap) return 'club';
  if (m.team.byPosition[player.position] >= m.limits[player.position]) return 'position';
  if (player.price > m.money) return 'money';
  if (m.team.ids.size >= m.squadSize) return 'full';
  return null;
}

/** Free transfers left this round and the points the pending signings cost. `penalty`: points, or a list that grows. */
export function transferCost({ used, paid, buys, perRound, penalty }) {
  const costs = [penalty].flat();
  const extra = Math.max(0, used + buys - Math.max(used, perRound));
  let points = 0;
  for (let i = paid; i < paid + extra; i++) points += costs[Math.min(i, costs.length - 1)];
  return { left: Math.max(0, perRound - used - buys), points };
}
