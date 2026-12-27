// What the Clubhouse paper says about a league without the AI: table, round and bets.
import type { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type TableRow  = { name: string; pts: number; rank: number; move: number | null };
type RoundScore = { name: string; pts: number; prev: number | null };
export type BetStat   = { name: string; answered: number; correct: number; accuracy: number };

type LeagueInsights = {
  name: string;
  standings: string[];
  table: TableRow[];
  round: { number: number | null; scores: RoundScore[]; prevNumber: number | null } | null;
  bets: {
    total: number;
    last: { title: string; reward: string; winners: string[]; submissions: number } | null;
    open: { title: string; deadline: string }[];
    mostActive: BetStat[];
    mostAccurate: BetStat[];
    coldest: BetStat[];
  } | null;
  news: string[];
};

// Some gazette_entries rows have `bullets` double-encoded (a jsonb *string*
// containing JSON text, instead of a jsonb array) — tolerate that shape so a
// single bad row can't throw and skip the whole edition.
export function asArray<T>(v: unknown): T[] {
  if (Array.isArray(v)) return v as T[];
  if (typeof v === 'string') {
    try {
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

// Bet titles are fixture names or a handful of generic template names; only the
// generic ones need translating.
function ptBetTitle(title: string): string {
  if (title === 'Free Bet') return 'Aposta Livre';
  if (title === 'Top Scorer') return 'Melhor Marcador';
  return title;
}

function ptReward(type: string, value: number): string {
  return type === 'budget' ? `+${value}M de orçamento` : `+${value} pts`;
}

function roundNumberOf(matchdayId: unknown): number | null {
  const m = /-r(\d+)$/.exec(String(matchdayId ?? ''));
  return m ? Number(m[1]) : null;
}

const BET_STATS_MIN_ANSWERED = 5;

async function collectBetInsights(
  sb: ReturnType<typeof createClient>,
  leagueId: string,
  userMap: Record<string, string>,
  testUserIds: Set<string>,
): Promise<LeagueInsights['bets']> {
  const { data: betRows } = await sb.from('bet_instances')
    .select('id, title, status, deadline_at, reward_type, reward_value, total_submissions')
    .eq('league_id', leagueId).in('status', ['resolved', 'open', 'upcoming'])
    .order('deadline_at', { ascending: false }).limit(200);
  const bets = (betRows ?? []) as { id: string; title: string; status: string; deadline_at: string; reward_type: string; reward_value: number; total_submissions: number | null }[];
  const resolved = bets.filter(b => b.status === 'resolved' && (b.total_submissions ?? 0) > 0);
  const open = bets.filter(b => b.status === 'open' && new Date(b.deadline_at).getTime() > Date.now()).slice(0, 2);
  if (resolved.length === 0 && open.length === 0) return null;

  // PostgREST caps a response at 1000 rows, so read submissions in chunks of bets.
  const subs: { bet_instance_id: string; user_id: string; is_correct: boolean | null }[] = [];
  for (let i = 0; i < resolved.length; i += 40) {
    const ids = resolved.slice(i, i + 40).map(b => b.id);
    const { data } = await sb.from('bet_submissions').select('bet_instance_id, user_id, is_correct').in('bet_instance_id', ids).limit(1000);
    subs.push(...((data ?? []) as typeof subs));
  }
  const missing = [...new Set(subs.map(s => s.user_id))].filter(id => !(id in userMap));
  if (missing.length > 0) {
    const { data: extra } = await sb.from('users').select('id, username').in('id', missing);
    for (const u of (extra ?? []) as { id: string; username: string }[]) {
      userMap[u.id] = u.username;
      if (/^test/i.test(u.username)) testUserIds.add(u.id);
    }
  }
  const realSubs = subs.filter(s => !testUserIds.has(s.user_id));

  const tally = new Map<string, { answered: number; correct: number }>();
  for (const s of realSubs) {
    const t = tally.get(s.user_id) ?? { answered: 0, correct: 0 };
    t.answered++;
    if (s.is_correct) t.correct++;
    tally.set(s.user_id, t);
  }
  const stats: BetStat[] = [...tally.entries()].map(([id, t]) => ({
    name: userMap[id] ?? '?', answered: t.answered, correct: t.correct,
    accuracy: t.answered ? Math.round((t.correct / t.answered) * 100) : 0,
  }));
  const eligible = stats.filter(s => s.answered >= BET_STATS_MIN_ANSWERED);

  const lastBet = resolved[0];
  const last = lastBet ? {
    title: ptBetTitle(lastBet.title),
    reward: ptReward(lastBet.reward_type, Number(lastBet.reward_value)),
    submissions: realSubs.filter(s => s.bet_instance_id === lastBet.id).length,
    winners: realSubs.filter(s => s.bet_instance_id === lastBet.id && s.is_correct).map(s => userMap[s.user_id] ?? '?'),
  } : null;

  return {
    total: resolved.length,
    last,
    open: open.map(b => ({ title: ptBetTitle(b.title), deadline: b.deadline_at })),
    mostActive: [...stats].sort((a, b) => b.answered - a.answered || b.correct - a.correct).slice(0, 3),
    mostAccurate: [...eligible].sort((a, b) => b.accuracy - a.accuracy || b.answered - a.answered).slice(0, 3),
    coldest: [...eligible].sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered).slice(0, 2),
  };
}

// Everything the Clubhouse paper says about one league that is not AI-written:
// the table with up/down movement, how each manager did last round, and the bets.
export async function collectLeagueInsights(
  sb: ReturnType<typeof createClient>,
  league: { id: string; name: string; tournament_id: string },
): Promise<LeagueInsights> {
  const [{ data: members }, { data: activity }, { data: news }] = await Promise.all([
    sb.from('league_members').select('user_id, total_points, rank').eq('league_id', league.id).order('rank', { ascending: true }).limit(30),
    sb.from('gazette_entries').select('full_data, published_at').eq('league_id', league.id).eq('entry_type', 'activity')
      .order('published_at', { ascending: false }).limit(8),
    sb.from('gazette_entries').select('headline').eq('league_id', league.id).eq('entry_type', 'breaking_news')
      .order('published_at', { ascending: false }).limit(2),
  ]);
  const userIds = (members ?? []).map((m: { user_id: string }) => m.user_id);
  const { data: users } = userIds.length > 0
    ? await sb.from('users').select('id, username').in('id', userIds)
    : { data: [] };
  const userMap: Record<string, string> = Object.fromEntries((users ?? []).map((u: { id: string; username: string }) => [u.id, u.username]));
  const testUserIds = new Set(Object.entries(userMap).filter(([, n]) => /^test/i.test(n)).map(([id]) => id));
  const realMembers = (members ?? []).filter((m: { user_id: string }) => !testUserIds.has(m.user_id)) as { user_id: string; total_points: number }[];

  // Rounds of THIS tournament only, newest first (full_data.scores is [{ username, pts }]).
  const rounds = ((activity ?? []) as { full_data: { matchday_id?: string; scores?: { username: string; pts: number }[] } | null }[])
    .map(a => a.full_data)
    .filter((fd): fd is { matchday_id?: string; scores: { username: string; pts: number }[] } =>
      !!fd && Array.isArray(fd.scores) && String(fd.matchday_id ?? '').startsWith(`${league.tournament_id}-r`));
  const lastRound = rounds[0];
  const prevRound = rounds[1];
  const lastPts = new Map((lastRound?.scores ?? []).map(s => [s.username, s.pts]));
  const prevPts = new Map((prevRound?.scores ?? []).map(s => [s.username, s.pts]));

  // Rank before the last round = rank by (total - last round's points).
  const current = realMembers.map((m, i) => ({
    name: userMap[m.user_id] ?? '?', pts: Math.round(m.total_points ?? 0), rank: i + 1,
  }));
  const before = current
    .map(r => ({ name: r.name, pts: r.pts - (lastPts.get(r.name) ?? 0), rank: r.rank }))
    .sort((a, b) => b.pts - a.pts || a.rank - b.rank);
  const prevRankOf = new Map(before.map((r, i) => [r.name, i + 1]));
  const hasMovement = !!lastRound && before.some(r => r.pts > 0);
  const table: TableRow[] = current.map(r => ({
    ...r, move: hasMovement ? (prevRankOf.get(r.name) ?? r.rank) - r.rank : null,
  }));

  const round = lastRound ? {
    number: roundNumberOf(lastRound.matchday_id),
    prevNumber: prevRound ? roundNumberOf(prevRound.matchday_id) : null,
    scores: lastRound.scores
      .filter(s => !/^test/i.test(s.username))
      .map(s => ({ name: s.username, pts: s.pts, prev: prevPts.has(s.username) ? (prevPts.get(s.username) as number) : null })),
  } : null;

  const bets = await collectBetInsights(sb, league.id, userMap, testUserIds);

  return {
    name: league.name,
    standings: table.slice(0, 3).map((r, i) => `${i + 1}. ${r.name} — ${r.pts} pts`),
    table, round, bets,
    news: (news ?? []).map((g: { headline: string }) => g.headline).filter(Boolean),
  };
}
