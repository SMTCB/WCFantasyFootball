// Which clubs are really out of a cup, from its matches alone.
import { it, expect, describe } from 'vitest';
import { clubsOut } from '../../src/lib/clubsOut';

const NOW = Date.parse('2027-02-10T12:00:00Z');
const day = n => new Date(NOW + n * 864e5).toISOString();
const played = (round_number, home_team, away_team, home_score, away_score, days = -5) => ({ round_number, home_team, away_team, home_score, away_score, status: 'finished', kickoff_at: day(days) });
const coming = (round_number, home_team, away_team, days = 5) => ({ round_number, home_team, away_team, home_score: null, away_score: null, status: 'scheduled', kickoff_at: day(days) });
const names = matches => [...clubsOut(matches, NOW)].sort();

// 36 clubs in one table. The stronger club, the one with the lower number, always wins, so C1 ends first.
const clubs = Array.from({ length: 36 }, (_, i) => `C${i + 1}`);
const goals = i => Math.max(0, 36 - i);
const leaguePhase = [1, 2].flatMap(round => Array.from({ length: 18 }, (_, i) => {
  const [a, b] = [i, 35 - ((i + round - 1) % 18)];
  return played(round, clubs[a], clubs[b], goals(a), 0, -20 + round);
}));
// Rounds one and two pair the best eighteen with the others; a third one orders the lower half.
const lowerHalf = Array.from({ length: 18 }, (_, i) => (i < 9 ? played(3, clubs[18 + i], clubs[35 - i], 40 - i, 0, -10) : played(3, clubs[i - 9], clubs[17 - (i - 9)], 1, 0, -10)));
const table = [...leaguePhase, ...lowerHalf];

describe('one table of 36, as in the Champions League', () => {
  // The best eight wait for the round after the play-offs; the last twelve are out.
  const ranked = () => {
    const points = new Map(clubs.map(c => [c, [0, 0, 0]]));
    for (const m of table) for (const [me, f, a] of [[m.home_team, m.home_score, m.away_score], [m.away_team, m.away_score, m.home_score]]) {
      const row = points.get(me); row[0] += f > a ? 3 : f === a ? 1 : 0; row[1] += f - a; row[2] += f;
    }
    return [...clubs].sort((x, y) => [0, 1, 2].map(i => points.get(y)[i] - points.get(x)[i]).find(Boolean) ?? 0);
  };
  const place = ranked();
  const playoffs = Array.from({ length: 8 }, (_, i) => coming(4, place[8 + i], place[23 - i]));

  it('leaves the best eight alone while only the play-offs are known, and marks the last twelve', () => {
    expect(names([...table, ...playoffs])).toEqual(place.slice(24).sort());
  });

  it('marks nobody while a match of the league phase is still to be played', () => {
    const late = table.map((m, i) => (i === 0 ? { ...m, status: 'scheduled', kickoff_at: day(2) } : m));
    expect(names([...late, ...playoffs])).toEqual([]);
  });

  it('counts both legs of a play-off: only the loser is out', () => {
    const [first, ...others] = playoffs;
    const legs = [played(4, first.home_team, first.away_team, 0, 1, -8), played(5, first.away_team, first.home_team, 0, 3, -1)];
    expect(names([...table, ...others, ...legs])).toEqual([...place.slice(24), first.away_team].sort());
  });
});

describe('groups and then knockout rounds, as in a World Cup', () => {
  const group = (a, b, c, d) => [
    played(1, a, b, 2, 0), played(1, c, d, 1, 0), played(2, a, c, 1, 0), played(2, b, d, 2, 0), played(3, a, d, 3, 0), played(3, b, c, 1, 0),
  ];
  const groups = [...group('A1', 'A2', 'A3', 'A4'), ...group('B1', 'B2', 'B3', 'B4')];

  it('marks the clubs that did not get through, and never the first two of a group', () => {
    expect(names([...groups, coming(4, 'A1', 'B2')])).toEqual(['A3', 'A4', 'B3', 'B4']);
  });

  it('a winner that waits for its next opponent is not out, the loser is', () => {
    expect(names([...groups, played(4, 'A1', 'B2', 1, 0), coming(4, 'B1', 'A2')])).toEqual(['A3', 'A4', 'B2', 'B3', 'B4']);
  });

  it('after penalties the loser is known once the winner has its next match', () => {
    const tie = played(4, 'A1', 'B2', 1, 1, -4);
    expect(names([...groups, tie, coming(4, 'B1', 'A2')])).toEqual(['A3', 'A4', 'B3', 'B4']);
    expect(names([...groups, tie, played(4, 'B1', 'A2', 2, 0), coming(5, 'A1', 'B1')])).toEqual(['A2', 'A3', 'A4', 'B2', 'B3', 'B4']);
    // Also when that winner has gone out since.
    expect(names([...groups, tie, played(4, 'B1', 'A2', 2, 0), played(5, 'A1', 'B1', 0, 1, -1), coming(6, 'B1', 'A2')])).toContain('B2');
  });
});

it('nobody is out while no next match is known, nor during a match that is being played', () => {
  expect(names(table)).toEqual([]);
  expect(names([{ ...coming(1, 'X', 'Y', -0.01), status: 'live' }, coming(1, 'V', 'W')])).toEqual([]);
});
