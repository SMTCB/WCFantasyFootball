import { roundLabel } from './chips';

/** My eleven of one round, sorted by the match each of them plays. `rest`: those without a match. */
export function roundCard({ round, eleven, captain, fixtures, players, stats }) {
  const team = eleven.map(id => players.find(p => p.id === id)).filter(Boolean).map(p => {
    const played = stats.find(s => s.player_id === p.id);
    return { ...p, isCaptain: p.id === captain, points: Number(played?.fantasy_points ?? 0), minutes: played ? played.minutes_played ?? 0 : null };
  });
  // Club leagues have clubs in their matches, a World Cup has countries.
  const plays = (p, f) => [p.club, p.nationality].some(t => t && (t === f.home_team || t === f.away_team));
  return {
    label: roundLabel(round),
    matches: fixtures.map(f => ({ ...f, players: team.filter(p => plays(p, f)) })).filter(f => f.players.length),
    rest: team.filter(p => !fixtures.some(f => plays(p, f))),
  };
}
