// What the matches of a knockout draw say about each player. Plain functions, no database and no network.
// A draw of 128 or 64 is full. One of 96 or 56 is not: the best seeds skip the first round (a bye),
// which is not a round won.

/** The last four rounds have names of their own, so rounds are counted from the end of the draw. */
const NAMES = ['r128', 'r64', 'r32', 'r16', 'qf', 'sf', 'runner_up'];
const roundsIn = drawSize => Math.ceil(Math.log2(drawSize));
export const roundName = (round, drawSize) => NAMES[NAMES.length - roundsIn(drawSize) + round - 1];

const seedOf = raw => (/^\d+$/.test(String(raw ?? '')) ? Number(raw) : null); // also "q" and "WC"

/** Tier 1 is seeds 1 to 4. With 32 seeds, tiers 2 and 3 are 5 to 16 and 17 to 32; with 16 they are 5 to 10 and 11 to 16. */
export function tierOf(seed, drawSize) {
  const lastOfTier2 = drawSize > 64 ? 16 : 10;
  if (!seed || seed > (drawSize > 64 ? 32 : 16)) return 4;
  return seed <= 4 ? 1 : seed <= lastOfTier2 ? 2 : 3;
}

/** Everybody named in a list of matches, once. A seed can be missing in one match and there in another. */
export function playersIn(matches, drawSize) {
  const found = new Map();
  for (const m of matches) {
    for (const [side, rawSeed] of [[m.player1, m.seed1], [m.player2, m.seed2]]) {
      if (!side?.id || !side.name) continue;
      const seed = found.get(side.id)?.seed ?? seedOf(rawSeed) ?? seedOf(side.seed);
      found.set(side.id, { player_name: side.name, nationality: side.countryAcr ?? null, seed, tier: tierOf(seed, drawSize), external_player_id: side.id });
    }
  }
  return [...found.values()];
}

/** The feed sometimes leaves out a seed it gave before. Without this the player would drop to the last tier. */
export function keepSeeds(players, stored, drawSize) {
  const before = new Map(stored.map(p => [p.external_player_id, p.seed]));
  return players.map(p => {
    const seed = p.seed ?? before.get(p.external_player_id) ?? null;
    return { ...p, seed, tier: tierOf(seed, drawSize) };
  });
}

/** Seeds that no player in the draw has: left out by the feed, or withdrawn. */
export function missingSeeds(players, drawSize) {
  const known = new Set(players.map(p => p.seed));
  return Array.from({ length: drawSize > 64 ? 32 : 16 }, (_, i) => i + 1).filter(seed => !known.has(seed));
}

/** A squad needs one player of tier 1 and two of every other, and there must be something to choose. */
export function enoughToPick(players) {
  const inTier = tier => players.filter(p => p.tier === tier).length;
  return inTier(1) >= 3 && [2, 3, 4].every(tier => inTier(tier) >= 4);
}

/**
 * How far everybody got: player id -> { rounds_won, eliminated, round_reached }.
 * A match counts as soon as it has a winner, also when the other gave up or did not play.
 */
export function standings(matches, drawSize) {
  const played = new Map(); // two people meet only once in a knockout
  for (const m of matches) {
    if (!m.match_winner || (m.match_winner !== m.player1Id && m.match_winner !== m.player2Id)) continue;
    const loser = m.match_winner === m.player1Id ? m.player2Id : m.player1Id;
    if (loser) played.set([m.match_winner, loser].sort().join('-'), { winner: m.match_winner, loser, date: String(m.date ?? '') });
  }
  const wins = {};
  for (const { winner } of played.values()) wins[winner] = (wins[winner] ?? 0) + 1;

  // In order of time. On the same day, who had won less went out in the earlier round.
  const inOrder = [...played.values()].sort((a, b) => a.date.localeCompare(b.date) || (wins[a.loser] ?? 0) - (wins[b.loser] ?? 0));
  const lastRound = new Map();
  const result = new Map();
  for (const { winner, loser } of inOrder) {
    const round = Math.min(Math.max(lastRound.get(winner) ?? 0, lastRound.get(loser) ?? 0) + 1, roundsIn(drawSize));
    lastRound.set(winner, round);
    lastRound.set(loser, round);
    result.set(loser, { rounds_won: wins[loser] ?? 0, eliminated: true, round_reached: roundName(round, drawSize) });
    const won = round === roundsIn(drawSize);
    result.set(winner, { rounds_won: wins[winner], eliminated: false, round_reached: won ? 'champion' : null });
  }
  return result;
}

/** True when only eight are left: every match of the round of 16 has a winner. */
export const lastEight = results =>
  [...results.values()].filter(r => r.round_reached === 'r16').length === 8;
