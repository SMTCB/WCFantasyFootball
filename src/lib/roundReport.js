// The rules of the round report: who came where in a round, and which players counted for what.

export const roundNo = id => parseInt(String(id).replace(/^.*-r/, ''), 10);

// The managers in the order of the round: points of their players plus points won on bets.
// No row for a manager yet: null, at the end.
export function ranked({ squads, points, bets, trades, round }) {
  const bySquad = new Map(points.map(p => [p.squad_id, p]));
  return squads.map(squad => {
    const row = bySquad.get(squad.id);
    const bet = bets[squad.user_id]?.[round];
    const pts = row ? Number(row.total) : null;
    return {
      squad, breakdown: row?.points_breakdown ?? null, bets: bet?.bets ?? [], betPts: bet?.total ?? 0,
      penalty: row?.points_breakdown?.transfer_penalty_deduction ?? 0,
      traded: trades[squad.id]?.[round] ?? 0,
      points: pts === null && !bet?.total ? null : (pts ?? 0) + (bet?.total ?? 0),
    };
  }).sort((a, b) => (b.points ?? -Infinity) - (a.points ?? -Infinity));
}

// Points given along with a trade, per team and round: they leave the one who offered and go to the one who
// accepted, in the first round that closes after it. rounds: [{ matchday_id, deadline_at }], oldest first.
export function tradesByRound(trades, rounds) {
  const out = {};
  for (const trade of trades) {
    const at = new Date(trade.resolved_at ?? trade.created_at);
    const round = (rounds.find(r => new Date(r.deadline_at) >= at) ?? rounds.at(-1))?.matchday_id;
    for (const [squad, amount] of [[trade.proposer_squad_id, -trade.points_sweetener], [trade.target_squad_id, +trade.points_sweetener]]) {
      const mine = (out[squad] ??= {});
      mine[round] = (mine[round] ?? 0) + amount;
    }
  }
  return out;
}

// The team behind a total. The last count of the points keeps the team it used, so what the manager changes
// for the next round does not show here. Substitutes and the moved armband are only settled with the round.
export function teamBehind(squad, breakdown) {
  const b = breakdown ?? {};
  const settled = b.effective_xi?.length > 0;
  const starters = settled ? b.effective_xi : [b.live_xi, squad.starting_xi, squad.players?.slice(0, 11)].find(xi => xi?.length) ?? [];
  const joker = b.joker_player_id ?? null;
  const bench = (settled ? b.bench_players : b.live_players ?? squad.players) ?? [];
  return {
    settled, starters, joker,
    bench: bench.filter(id => !starters.includes(id) && id !== joker),
    captain: settled ? b.effective_captain_id : squad.captain_id,
    armbandMoved: settled && !!b.captain_reassigned,
    triple: !!b.is_triple_captain, maxCap: !!b.is_max_cap,
    subsIn: (b.auto_subs ?? []).map(s => s.in),
  };
}

const COUNTED = { points: 'fantasy_points', goals: 'goals', assists: 'assists', minutes: 'minutes_played', yellow: 'yellow_cards', red: 'red_cards', saves: 'saves', keyPasses: 'key_passes', shots: 'shots_on_target', bigChances: 'big_chances_created', shootoutScored: 'shootout_scored', shootoutMissed: 'shootout_missed', shootoutSaved: 'shootout_saved', conceded: 'goals_conceded', bonus: 'bonus_points' };
export const STAT_COLUMNS = ['player_id', 'breakdown', ...Object.values(COUNTED)].join(', ');

// One line per player: a round can have two matches of the same club.
function addUp(stats) {
  const out = {};
  for (const row of stats) {
    const sum = (out[row.player_id] ??= { breakdown: {}, ...Object.fromEntries(Object.keys(COUNTED).map(k => [k, 0])) });
    for (const [key, column] of Object.entries(COUNTED)) sum[key] += Number(row[column] ?? 0);
    for (const [key, pts] of Object.entries(row.breakdown ?? {})) sum.breakdown[key] = (sum.breakdown[key] ?? 0) + (pts ?? 0);
  }
  return out;
}

const ORDER = ['GK', 'DEF', 'MID', 'FWD'];
const place = player => (ORDER.indexOf(player.position) + 1) || 9;

// The lines of an opened team: { played, bench }, keeper first, the Joker last. Points are rounded before the
// captain is doubled, as in the total.
export function teamLines(team, players, stats) {
  const about = Object.fromEntries(players.map(p => [p.id, p]));
  const scored = addUp(stats);
  let { captain, armbandMoved } = team;
  if (!team.settled && (team.maxCap || (captain && !team.starters.includes(captain)))) {
    const best = team.starters.reduce((top, id) => ((scored[id]?.points ?? 0) > (scored[top]?.points ?? 0) ? id : top), null);
    armbandMoved = !!best && best !== captain;
    captain = best;
  }
  const line = (id, times = 1, more = {}) => ({
    id, name: about[id]?.name ?? 'Unknown player', position: about[id]?.position ?? '?', stats: scored[id] ?? null, times,
    points: scored[id] ? Math.round(scored[id].points) * times : null, ...more,
  });
  const byPosition = (a, b) => place(a) - place(b);
  return {
    played: [
      ...team.starters.map(id => line(id, id !== captain ? 1 : team.triple ? 3 : 2, {
        captain: id === captain, armbandMoved: id === captain && armbandMoved, cameIn: team.subsIn.includes(id),
      })).sort(byPosition),
      ...(team.joker && !team.starters.includes(team.joker) ? [line(team.joker, 2, { joker: true })] : []),
    ],
    bench: team.bench.map(id => line(id)).sort(byPosition),
  };
}
