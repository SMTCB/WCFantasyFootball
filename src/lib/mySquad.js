// My team as the screen shows it, worked out from the database rows. No database calls here.
import { normalizeIntelligence } from './intelligence';
import { normalisePlayer, buildFixtureInfo, formatFixtureStatus } from './players';

const swap = (list, out, into) => [...list.filter(p => p.id !== out.id), into];

/**
 * A valid eleven from the players in the order they were bought (`isBench` says where each
 * stands now): one goalkeeper, eleven in total, at least `minFormation` per position as far
 * as the squad allows. `changed` says whether anything had to move.
 */
export function startingEleven(players, minFormation) {
  let pitch = players.filter(p => !p.isBench);
  let bench = players.filter(p => p.isBench);
  let changed = false;

  const keepers = pitch.filter(p => p.position === 'GK');
  if (keepers.length > 1) {
    bench = [...bench, ...keepers.slice(1)];
    pitch = pitch.filter(p => p.position !== 'GK' || p === keepers[0]);
    changed = true;
  } else if (keepers.length === 0) {
    const keeper = bench.find(p => p.position === 'GK');
    if (keeper) {
      bench = bench.filter(p => p !== keeper);
      pitch = [keeper, ...pitch]; // first, or the cut to eleven below takes them off again
      changed = true;
    }
  }

  if (pitch.length > 11) {
    bench = [...bench, ...pitch.slice(11)];
    pitch = pitch.slice(0, 11);
    changed = true;
  } else if (pitch.length < 11) {
    const outfieldFirst = [...bench.filter(p => p.position !== 'GK'), ...bench.filter(p => p.position === 'GK')];
    const up = outfieldFirst.slice(0, 11 - pitch.length);
    pitch = [...pitch, ...up];
    bench = bench.filter(p => !up.includes(p));
    if (pitch.length === 11) changed = true;
  }

  // Someone of the missing position comes in for the last one bought of the position that is
  // furthest above its own minimum.
  for (const [pos, min] of Object.entries(minFormation)) {
    if (pos === 'GK') continue;
    for (let guard = 0; guard < 5; guard++) {
      const counts = { DEF: 0, MID: 0, FWD: 0 };
      pitch.forEach(p => { if (counts[p.position] !== undefined) counts[p.position]++; });
      if (counts[pos] >= min) break;
      const into = bench.find(p => p.position === pos);
      if (!into) break;
      const spare = p => counts[p] - (minFormation[p] ?? 1);
      const donor = Object.keys(counts).filter(p => p !== pos).reduce((best, p) => (spare(p) > spare(best) ? p : best));
      const out = pitch.filter(p => p.position === donor).pop();
      if (!out) break;
      pitch = swap(pitch, out, into);
      bench = swap(bench, into, out);
      changed = true;
    }
  }
  return { pitch, bench, changed };
}

/**
 * The squad row with everything known about its players. `finished` are the fixtures of this
 * round that are over: points are strictly per round, so between rounds everyone shows 0.
 */
export function mySquad({ squad, players, status, stats, fixtures, tripleCaptain, cfg }) {
  const ids = squad.players ?? [];
  const over = new Set(fixtures.filter(f => f.status === 'finished').map(f => f.id));
  const scored = {};
  for (const s of stats) if (over.has(s.fixture_id)) scored[s.player_id] = (scored[s.player_id] ?? 0) + Number(s.fantasy_points);

  const savedXi  = squad.starting_xi?.length > 0;
  const starters = new Set(savedXi ? squad.starting_xi : ids.slice(0, 11));
  const locks    = new Set(squad.lineup_locks?.[squad.matchday_id] ?? []);
  const captain  = squad.captain_id || ids[0] || '';

  // In the order they were bought. The database returns them in any order, and who starts
  // in a new team is decided by it.
  const known = [...players].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map(p => {
    const isStarter = starters.has(p.id);
    // Rounded before the armband counts, like the recap: round(4.75) x 2 = 10.
    const rawPoints = Math.round(scored[p.id] ?? 0);
    const times     = p.id === captain && isStarter ? (tripleCaptain ? 3 : 2) : 1;
    const fixtureInfo = buildFixtureInfo(p, fixtures);
    return {
      ...normalisePlayer({ ...p, points: rawPoints * times, intel: normalizeIntelligence(status.find(s => s.player_id === p.id)) }),
      rawPoints, // what a substitution costs: without the armband
      isBench: !isStarter,
      isLineupLocked: locks.has(p.id),
      fixtureInfo,
      fixtureStatus: formatFixtureStatus(fixtureInfo),
    };
  });

  const { pitch, bench, changed } = startingEleven(known, cfg.minFormation);
  return {
    squadId:         squad.id,
    matchdayId:      squad.matchday_id,
    budget:          { current: Number(squad.budget_remaining ?? cfg.budgetTotal) },
    captainId:       captain,
    players:         pitch,
    bench,
    isTripleCaptain: tripleCaptain,
    // What the database does not know yet, so the server never has to guess it.
    toSave: {
      ...(changed || !savedXi ? { starting_xi: pitch.map(p => p.id) } : {}),
      ...(!squad.captain_id && captain ? { captain_id: captain } : {}),
    },
  };
}
