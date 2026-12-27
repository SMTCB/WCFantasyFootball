import { matchesPlayerSearch } from './players';

/** The list with the player at `from` on place `to`. The same list when that is not a place. */
export function moved(list, from, to) {
  if (from === to || !list[from] || !list[to]) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export const without = (list, id) => list.filter(p => p.id !== id);

export const added = (list, player, most) =>
  (list.length >= most || list.some(p => p.id === player.id) ? list : [...list, player]);

/** Players that can still be put on a list. */
export const poolFor = (players, takenIds, { position, clubs, search }) => players.filter(p =>
  !takenIds.has(p.id)
  && (position === 'ALL' || p.position === position)
  && (clubs.size === 0 || clubs.has(p.club))
  && (!search || matchesPlayerSearch(p.name, search)));

export const clubsOf = players => [...new Set(players.map(p => p.club).filter(Boolean))].sort();

/** Fills a draft list up to `size` with other players, with at most `caps[position]` of each position. */
export function filled(list, players, size, caps, random = Math.random) {
  const taken = new Set(list.map(p => p.id));
  const count = {};
  for (const p of list) count[p.position] = (count[p.position] ?? 0) + 1;
  const others = players.filter(p => !taken.has(p.id)).map(p => [random(), p]).sort((a, b) => a[0] - b[0]);
  const next = [...list];
  for (const [, p] of others) {
    if (next.length >= size) break;
    if ((count[p.position] ?? 0) >= (caps[p.position] ?? 0)) continue;
    count[p.position] = (count[p.position] ?? 0) + 1;
    next.push(p);
  }
  return next;
}

/**
 * A wishlist, without what is no longer true: players I have in the meantime are not wanted any more,
 * and somebody who left my team cannot be released (the server would refuse the whole list).
 */
export function stillTrue(list, squadIds) {
  const targets = list.targets.filter(p => !squadIds.has(p.id));
  const drops = list.drops.filter(id => squadIds.has(id));
  return targets.length === list.targets.length && drops.length === list.drops.length ? list : { targets, drops };
}
