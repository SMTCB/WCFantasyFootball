// Which clubs are out of a cup, worked out from its matches. A club without a next match may only be
// waiting: the best eight of the Champions League skip the play-offs, and a winner waits for the draw.

const THROUGH_FROM_TABLE = 24; // Champions, Europa and Conference League: 36 clubs in one table
const THROUGH_FROM_GROUP = 2;  // the first two always go on; best third places have a match by then

/** Both sides of a match: [club, opponent, goals for, goals against]. */
const sides = m => [[m.home_team, m.away_team, m.home_score, m.away_score], [m.away_team, m.home_team, m.away_score, m.home_score]];

/** Clubs that met each other, directly or through others: a group, or the whole table. */
function groupsOf(matches) {
  const groupOf = new Map();
  for (const m of matches) {
    const together = new Set([...(groupOf.get(m.home_team) ?? [m.home_team]), ...(groupOf.get(m.away_team) ?? [m.away_team])]);
    for (const club of together) groupOf.set(club, together);
  }
  return groupOf;
}

/** Points, then goal difference, goals, away goals and wins: a list to compare one by one. */
function standing(matches) {
  const rows = new Map();
  for (const m of matches) {
    sides(m).forEach(([club, , scored, conceded], away) => {
      const row = rows.get(club) ?? [0, 0, 0, 0, 0];
      const won = scored > conceded;
      const add = [won ? 3 : scored === conceded ? 1 : 0, scored - conceded, scored, away ? scored : 0, won ? 1 : 0];
      rows.set(club, row.map((n, i) => n + add[i]));
    });
  }
  return rows;
}
const better = (a, b) => (a.map((n, i) => n - b[i]).find(d => d !== 0) ?? 0) > 0;

/**
 * @param {object[]} fixtures - all matches of one competition
 * @returns {Set<string>} the clubs that are out; empty while no next match is known
 */
export function clubsOut(fixtures, now = Date.now()) {
  const matches = fixtures.filter(m => m.home_team && m.away_team);
  const open = matches.filter(m => m.status !== 'finished');
  const busy = new Set(open.flatMap(m => [m.home_team, m.away_team]));
  if (!open.some(m => new Date(m.kickoff_at).getTime() > now)) return new Set();

  // The rounds in which every club plays come first; after those it is win or go home.
  const clubs = new Set(matches.flatMap(m => [m.home_team, m.away_team]));
  const inRound = new Map();
  for (const m of matches) inRound.set(m.round_number, (inRound.get(m.round_number) ?? new Set()).add(m.home_team).add(m.away_team));
  const full = [...inRound].filter(([, playing]) => playing.size === clubs.size).map(([round]) => round);
  const lastFull = full.length ? Math.max(...full) : -Infinity;
  const early = matches.filter(m => m.round_number <= lastFull);
  const ties  = matches.filter(m => m.round_number > lastFull);
  const earlyDone = early.length > 0 && early.every(m => m.status === 'finished');
  const groupOf = groupsOf(early);
  const rows = standing(early.filter(m => m.status === 'finished'));

  const isOut = (club) => {
    if (busy.has(club)) return false;
    const mine = ties.filter(m => m.home_team === club || m.away_team === club)
      .sort((a, b) => new Date(b.kickoff_at) - new Date(a.kickoff_at));
    if (mine.length > 0) {
      // Its last tie, both legs together.
      const opponent = mine[0].home_team === club ? mine[0].away_team : mine[0].home_team;
      const lead = mine.flatMap(sides).filter(([me, other]) => me === club && other === opponent)
        .reduce((sum, [, , scored, conceded]) => sum + scored - conceded, 0);
      if (lead !== 0) return lead < 0;
      // Level: the penalties are not in the data, but the one that won them plays on.
      return matches.some(m => (m.home_team === opponent || m.away_team === opponent) && new Date(m.kickoff_at) > new Date(mine[0].kickoff_at));
    }
    if (!earlyDone) return false;
    const group = [...groupOf.get(club)];
    const above = group.filter(other => better(rows.get(other), rows.get(club))).length;
    return above >= (group.length > THROUGH_FROM_TABLE ? THROUGH_FROM_TABLE : THROUGH_FROM_GROUP);
  };
  return new Set([...clubs].filter(isOut));
}
