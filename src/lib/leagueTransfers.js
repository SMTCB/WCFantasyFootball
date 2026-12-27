// What the Transfers page of a league shows, from the moves in the database (one row per player bought or sold).
import { roundNo } from './roundReport';

// Newest round first, in it the manager who moved last first: [{ round, moves, managers: [{ user_id, ins, outs, latest }] }].
// A move from before the first round has no round and is left out.
export function movesByRound(events) {
  const rounds = {};
  for (const e of events) {
    const round = roundNo(e.matchday_id);
    if (!round) continue;
    const mine = ((rounds[round] ??= {})[e.user_id] ??= { user_id: e.user_id, ins: [], outs: [], latest: e.event_at });
    if (e.player_in) mine.ins.push(e.player_in);
    if (e.player_out) mine.outs.push(e.player_out);
    if (new Date(e.event_at) > new Date(mine.latest)) mine.latest = e.event_at;
  }
  return Object.entries(rounds).map(([round, by]) => {
    const managers = Object.values(by).sort((a, b) => new Date(b.latest) - new Date(a.latest));
    return { round: Number(round), managers, moves: managers.reduce((n, m) => n + m.ins.length + m.outs.length, 0) };
  }).sort((a, b) => b.round - a.round);
}

// The ten players most often on these lists: [{ id, count }].
export function mostWanted(ids) {
  const counts = {};
  for (const id of ids) if (id) counts[id] = (counts[id] ?? 0) + 1;
  return Object.entries(counts).map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count).slice(0, 10);
}

// Reports are stored as an object, or as the text of one.
function parsed(raw, fallback) {
  if (typeof raw !== 'string') return raw ?? fallback;
  try { return JSON.parse(raw) ?? fallback; } catch { return fallback; }
}

// The draft reports of a league: the last season draft and every wishlist round, newest first.
export function draftReports(entries) {
  const read = e => ({ id: e.id, headline: e.headline, at: e.published_at, bullets: parsed(e.bullets, []), ...parsed(e.full_data, {}) });
  const of = type => entries.filter(e => e.entry_type === type).sort((a, b) => new Date(b.published_at) - new Date(a.published_at)).map(read);
  return { season: of('draft_report')[0] ?? null, rounds: of('wishlist_draft_report') };
}

// Every player and manager a report names.
export function namedIn(reports, lists) {
  const players = lists.flatMap(l => l.player_ids ?? []), users = lists.map(l => l.user_id);
  for (const r of [reports.season, ...reports.rounds].filter(Boolean)) {
    for (const row of [...r.bullets, ...(r.pick_log ?? []), ...(r.skip_log ?? []), ...(r.formation_safety_net ?? []), ...(r.submissions ?? []), ...(r.allocations ?? [])]) {
      players.push(row.player_id, ...(row.target_ids ?? []), ...(row.drop_ids ?? []));
      users.push(row.user_id, row.winner_id, row.picked_by, row.owner_user_id);
    }
    users.push(...(r.snake_order ?? []), ...(r.order ?? []));
  }
  const once = list => [...new Set(list.filter(Boolean))];
  return { players: once(players), users: once(users) };
}
