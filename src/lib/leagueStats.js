// The numbers of the Stats tab, worked out from what the database has: { members, squads, points, players, stats,
// rounds: { [fixture]: round }, over: Set of rounds whose matches are all finished }.
import { roundNo } from './roundReport';

export const POSITIONS = ['GK', 'DEF', 'MID', 'FWD'];
const sum = list => list.reduce((total, n) => total + n, 0);
const whole = n => Math.round(Number(n) || 0);
const elevenOf = squad => (squad.starting_xi?.length ? squad.starting_xi : (squad.players ?? []).slice(0, 11));

// Points of each player per round, rounded once a round is added up, as in the totals.
function scoreBook({ stats, rounds }) {
  const book = {};
  for (const s of stats) {
    const mine = ((book[s.player_id] ??= {})[rounds[s.fixture_id]] ??= { points: 0, minutes: 0 });
    mine.points += Number(s.fantasy_points) || 0;
    mine.minutes += Number(s.minutes_played) || 0;
  }
  return {
    in: (player, round) => Math.round(book[player]?.[round]?.points ?? 0),
    season: player => sum(Object.values(book[player] ?? {}).map(r => Math.round(r.points))),
    minutes: player => sum(Object.values(book[player] ?? {}).map(r => r.minutes)),
  };
}

// Everybody's points round by round, each on top of the last: { rounds, lines: [{ user_id, username, points }] }.
function progress(rows, name) {
  const rounds = [...new Set(rows.map(r => r.matchday_id))].sort((a, b) => roundNo(a) - roundNo(b));
  const lines = {};
  for (const r of rows) (lines[r.user_id] ??= {})[r.matchday_id] = whole(r.total);
  return {
    rounds,
    lines: Object.entries(lines).map(([user_id, by]) => {
      let so_far = 0;
      return { user_id, username: name(user_id), points: rounds.map(r => (so_far += by[r] ?? 0)) };
    }).sort((a, b) => b.points.at(-1) - a.points.at(-1)),
  };
}

// Where a manager's points came from: { GK, DEF, MID, FWD, other }, and what extra transfers cost. The captain's
// double and the Joker go to the position of that player. `other`: bets and trades. The positions are stretched
// to the points of all rounds, because a round being played has no settled team yet.
function sources(member, rows, players, book) {
  const raw = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const { matchday_id: round, points_breakdown: b } of rows) {
    for (const id of b?.effective_xi ?? []) {
      const times = id !== b.effective_captain_id ? 1 : b.is_triple_captain ? 3 : 2;
      if (players[id]?.position in raw) raw[players[id].position] += book.in(id, round) * times;
    }
    const joker = b?.effective_xi?.length && players[b.joker_player_id];
    if (joker) raw[joker.position] += book.in(joker.id, round) * 2;
  }
  const total = whole(member.total_points);
  const played = Math.max(0, sum(rows.map(r => whole(r.total))));
  const kept = POSITIONS.filter(p => raw[p] > 0);
  const all = sum(kept.map(p => raw[p]));
  const parts = Object.fromEntries(kept.map(p => [p, Math.floor((raw[p] / all) * played)]));
  if (kept.length) parts[kept.at(-1)] += played - sum(Object.values(parts));
  return {
    ...member, total, parts, unplaced: kept.length ? 0 : played, other: Math.max(0, total - played),
    transferCosts: sum(rows.map(r => whole(r.points_breakdown?.transfer_penalty_deduction))),
  };
}

// Was the captain the best of the eleven? One row per finished round.
function captaincy(row, players, book) {
  const { effective_xi: xi, effective_captain_id: captain } = row.points_breakdown;
  const points = book.in(captain, row.matchday_id);
  const best = Math.max(0, ...xi.filter(id => id !== captain).map(id => book.in(id, row.matchday_id)));
  return { round: row.matchday_id, captain: players[captain]?.name ?? 'Unknown player', points, best, hit: points >= best };
}

// Points a better eleven from the same fifteen would have had: keeper for keeper, the others in any mix.
function missed(row, players, book) {
  const { effective_xi: xi, bench_players: bench = [] } = row.points_breakdown;
  const of = (ids, keeper) => ids.filter(id => (players[id]?.position === 'GK') === keeper).map(id => book.in(id, row.matchday_id));
  const better = keeper => {
    const started = of(xi, keeper);
    const best = [...started, ...of(bench, keeper)].sort((a, b) => b - a).slice(0, started.length);
    return sum(best) - sum(started);
  };
  return { round: row.matchday_id, points: better(true) + better(false) };
}

export function leagueNumbers({ members, squads, points, players: list, stats, rounds, over }) {
  const players = Object.fromEntries(list.map(p => [p.id, p]));
  const book = scoreBook({ stats, rounds });
  const owner = Object.fromEntries(squads.map(s => [s.id, s.user_id]));
  const names = Object.fromEntries(members.map(m => [m.user_id, m.username]));
  const name = id => names[id] ?? 'Unknown';
  const rows = points.map(p => ({ ...p, user_id: owner[p.squad_id] })).filter(p => names[p.user_id]);
  const of = id => rows.filter(r => r.user_id === id);
  const settled = id => of(id).filter(r => r.points_breakdown?.effective_xi?.length && over.has(r.matchday_id))
    .sort((a, b) => roundNo(a.matchday_id) - roundNo(b.matchday_id));
  const everybody = members.map(({ user_id, username }) => ({ user_id, username }));
  const total = sum(members.map(m => whole(m.total_points)));

  const owners = {};
  for (const s of squads) for (const id of elevenOf(s)) (owners[id] ??= []).push(name(s.user_id));

  return {
    head: { total, average: members.length ? Math.round(total / members.length) : 0, leader: Math.max(0, ...members.map(m => whole(m.total_points))), rounds: new Set(rows.map(r => r.matchday_id)).size },
    progress: progress(rows, name),
    totals: members.map(m => sources(m, of(m.user_id), players, book)),
    best: everybody.map(m => {
      const top = of(m.user_id).reduce((a, r) => (!a || whole(r.total) > whole(a.total) ? r : a), null);
      return top && { ...m, points: whole(top.total), round: top.matchday_id };
    }).filter(Boolean).sort((a, b) => b.points - a.points),
    captains: everybody.map(m => {
      const all = settled(m.user_id).filter(r => r.points_breakdown.effective_captain_id).map(r => captaincy(r, players, book));
      const hits = all.filter(r => r.hit).length;
      return { ...m, rounds: all, hits, rate: all.length ? hits / all.length : 0 };
    }).filter(m => m.rounds.length).sort((a, b) => b.rate - a.rate || b.rounds.length - a.rounds.length),
    bench: everybody.map(m => ({ ...m, rounds: settled(m.user_id).map(r => missed(r, players, book)) })).filter(m => m.rounds.length),
    managerValue: squads.filter(s => names[s.user_id]).map(s => {
      const cost = sum(elevenOf(s).map(id => Number(players[id]?.price) || 0));
      const pts = whole(members.find(m => m.user_id === s.user_id).total_points);
      return { user_id: s.user_id, username: name(s.user_id), points: pts, cost, value: cost > 0 ? pts / cost : 0 };
    }).filter(m => m.cost > 0).sort((a, b) => b.value - a.value),
    playerValue: Object.entries(owners).map(([id, who]) => {
      const p = players[id], price = Number(p?.price) || 0, pts = book.season(id);
      return { id, name: p?.name, position: p?.position, price, points: pts, played: book.minutes(id) > 0, value: price > 0 ? pts / price : 0, owners: who };
    }).filter(p => p.played && p.price > 0).sort((a, b) => b.value - a.value),
  };
}
