// generate-frontpage-edition
//
// Generates a daily AI-powered newspaper edition via Groq.
//
// Three invocation modes:
//   CRON   — body: { "mode": "cron", "edition_type"?: "recap" | "preview" }   service-role JWT, processes all leagues + circles
//   LEAGUE — body: { "league_id": "uuid" }      user JWT, commissioner only, rate-limited 1/4h
//   CIRCLE — body: { "circle_id": "uuid" }      user JWT, Clubhouse owner only, rate-limited 1/4h
//
// CRON edition_type (defaults to "recap" for back-compat with the existing job):
//   "recap"   — the day-after report on games that happened yesterday. Skipped for a
//               league/circle whose tournament(s) had no fixtures yesterday — no games,
//               nothing to recap.
//   "preview" — a same-day, pre-kickoff edition for the FIRST day of a new fixture
//               block (today has fixtures, but the preceding PREVIEW_LOOKBACK_DAYS did
//               not) so transfers/auctions ahead of a new round get covered too.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logError } from '../_shared/log.ts';

const FN                     = 'generate-frontpage-edition';
const ANNOUNCE_COOLDOWN_MS   = 10 * 60 * 1000;
const GROQ_URL               = 'https://api.groq.com/openai/v1/chat/completions';
// llama-3.1-8b-instant was retired by Groq on 2026-08-16; openai/gpt-oss-20b is
// Groq's documented recommended replacement for it.
const GROQ_MODEL             = 'openai/gpt-oss-20b';
const RATE_LIMIT_MS          = 4 * 60 * 60 * 1000;
const CRON_SKIP_MS           = 12 * 60 * 60 * 1000;
const PREVIEW_LOOKBACK_DAYS  = 3;

// ── Helpers ───────────────────────────────────────────────────────────────────

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extra },
  });
}

function today(): string {
  return new Date().toISOString().split('T')[0];
}

// Some gazette_entries rows have `bullets` double-encoded (a jsonb *string*
// containing JSON text, instead of a jsonb array) — tolerate that shape so a
// single bad row can't throw and skip the whole edition.
function asArray<T>(v: unknown): T[] {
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

function addDays(dateStr: string, delta: number): string {
  const d = new Date(dateStr + 'T00:00:00.000Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().split('T')[0];
}

// Half-open [start, end) UTC-day boundary for a "YYYY-MM-DD" calendar date.
function dayRangeUTC(dateStr: string): [string, string] {
  return [`${dateStr}T00:00:00.000Z`, `${addDays(dateStr, 1)}T00:00:00.000Z`];
}

// Does this tournament have any fixture kicking off on the given calendar date (UTC)?
async function tournamentHasFixturesOnDate(sb: ReturnType<typeof createClient>, tournamentId: string, dateStr: string): Promise<boolean> {
  const [start, end] = dayRangeUTC(dateStr);
  const { count } = await sb.from('fixtures').select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId).gte('kickoff_at', start).lt('kickoff_at', end);
  return (count ?? 0) > 0;
}

// Does this tournament have any fixture in [fromDateStr, toDateStrExclusive)?
async function tournamentHasFixturesInRange(sb: ReturnType<typeof createClient>, tournamentId: string, fromDateStr: string, toDateStrExclusive: string): Promise<boolean> {
  const [start] = dayRangeUTC(fromDateStr);
  const [end]   = dayRangeUTC(toDateStrExclusive);
  const { count } = await sb.from('fixtures').select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId).gte('kickoff_at', start).lt('kickoff_at', end);
  return (count ?? 0) > 0;
}

// Recap: only for a tournament that had fixtures yesterday.
// Preview: only for a tournament kicking off today that had no fixtures in the
// preceding lookback window — i.e. today is the first day of a new round.
async function leagueShouldGenerate(sb: ReturnType<typeof createClient>, tournamentId: string, editionType: 'recap' | 'preview'): Promise<boolean> {
  if (editionType === 'recap') {
    return tournamentHasFixturesOnDate(sb, tournamentId, addDays(today(), -1));
  }
  const hasToday = await tournamentHasFixturesOnDate(sb, tournamentId, today());
  if (!hasToday) return false;
  const hadRecent = await tournamentHasFixturesInRange(sb, tournamentId, addDays(today(), -PREVIEW_LOOKBACK_DAYS), today());
  return !hadRecent;
}

async function getCircleTournamentIds(sb: ReturnType<typeof createClient>, circleId: string): Promise<string[]> {
  const { data } = await sb.from('circle_leagues').select('leagues(tournament_id)').eq('circle_id', circleId);
  const ids = new Set<string>();
  for (const row of (data ?? []) as { leagues: { tournament_id: string } | null }[]) {
    if (row.leagues?.tournament_id) ids.add(row.leagues.tournament_id);
  }
  return [...ids];
}

// Same recap/preview rule as leagueShouldGenerate, applied across every football
// tournament linked to the Clubhouse (any one having games is enough). A Clubhouse
// with no linked football leagues (e.g. F1-only) has nothing to gate on, so it falls
// back to the old always-eligible behaviour rather than never generating.
async function circleShouldGenerate(sb: ReturnType<typeof createClient>, tournamentIds: string[], editionType: 'recap' | 'preview'): Promise<boolean> {
  if (tournamentIds.length === 0) return true;
  if (editionType === 'recap') {
    const yesterday = addDays(today(), -1);
    for (const id of tournamentIds) if (await tournamentHasFixturesOnDate(sb, id, yesterday)) return true;
    return false;
  }
  let hasToday = false;
  for (const id of tournamentIds) if (await tournamentHasFixturesOnDate(sb, id, today())) { hasToday = true; break; }
  if (!hasToday) return false;
  const lookbackStart = addDays(today(), -PREVIEW_LOOKBACK_DAYS);
  for (const id of tournamentIds) if (await tournamentHasFixturesInRange(sb, id, lookbackStart, today())) return false;
  return true;
}

// ── Groq call ─────────────────────────────────────────────────────────────────

// Fields the model returns; movers is the only non-string one.
type Generated = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

async function callGroq(userPrompt: string): Promise<Generated> {
  const apiKey = Deno.env.get('GROQ_API_KEY');
  if (!apiKey) throw new Error('GROQ_API_KEY secret not configured');

  const resp = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify({
      model:            GROQ_MODEL,
      temperature:      0.85,
      // gpt-oss-20b is a reasoning model — it spends tokens on a hidden reasoning
      // pass before the final JSON answer, so max_tokens must cover both. 500 was
      // sized for the old non-reasoning llama model and left zero room for the
      // final answer, producing an empty completion that failed JSON validation.
      max_tokens:       2500,
      reasoning_effort: 'low',
      reasoning_format: 'hidden',
      response_format:  { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'És o diretor d\'O Jornal, um jornal de fantasy desportivo escrito em português de Portugal. ' +
            'Escreve como um cronista desportivo brincalhão: ironia, trocadilhos e alcunhas, sempre divertido mas nunca cruel nem pessoal. ' +
            'Cita sempre os nomes reais dos managers que vêm nos dados e nunca inventes factos ou números. ' +
            'Escreve TUDO em português de Portugal, sem palavras em inglês. ' +
            'Responde APENAS com JSON válido.',
        },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq ${resp.status}: ${err.slice(0, 200)}`);
  }

  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty Groq response');

  try {
    return JSON.parse(content);
  } catch {
    throw new Error(`Groq returned invalid JSON: ${content.slice(0, 200)}`);
  }
}

// ── League data collection ────────────────────────────────────────────────────

async function collectLeagueData(sb: ReturnType<typeof createClient>, league: { id: string; name: string; tournament_id: string; league_mode: string }) {
  const since7d  = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const next48h  = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
  const isDraft  = league.league_mode === 'draft';

  const [
    { data: members },
    { data: rawTransfers },
    { data: chatRows },
    { data: fixtures },
    { data: gazetteRows },
    { data: configRows },
    { data: rawSquads },
    { data: draftRows },
  ] = await Promise.all([
    // Limit widened to 15 (from 7) so filtering out test accounts below still
    // leaves enough real managers for the top-5 + bottom standings slice.
    sb.from('league_members').select('user_id, total_points, rank').eq('league_id', league.id).order('rank', { ascending: true }).limit(15),
    // Widened to a 7-day window / 25 rows so the edition reflects the full recent
    // market, not just a 24h/5-row slice.
    sb.from('squad_events').select('user_id, player_in, player_out, event_at').eq('league_id', league.id).in('event_type', ['transfer_buy', 'transfer_sell']).gte('event_at', since7d).order('event_at', { ascending: false }).limit(25),
    sb.from('chat_messages').select('message, user_id').eq('league_id', league.id).or('is_deleted.eq.false,is_deleted.is.null').order('created_at', { ascending: false }).limit(3),
    sb.from('fixtures').select('home_team, away_team, kickoff_at').eq('tournament_id', league.tournament_id).eq('status', 'scheduled').lte('kickoff_at', next48h).gte('kickoff_at', new Date().toISOString()).order('kickoff_at').limit(4),
    // bullets carries the actual scorelines (activity) / contested-pick data (draft_report) —
    // headline alone was never enough to report real results.
    sb.from('gazette_entries').select('entry_type, headline, bullets, full_data').eq('league_id', league.id).in('entry_type', ['breaking_news', 'classified', 'activity']).order('published_at', { ascending: false }).limit(9),
    sb.from('league_config').select('config_key, config_value').eq('league_id', league.id).in('config_key', ['frontpage_pinned_quote', 'frontpage_pinned_quote_author']),
    // Roster arrays — "teams created by the managers".
    sb.from('squads').select('user_id, players, created_at').eq('league_id', league.id).order('created_at', { ascending: false }),
    // Draft-overlap data (draft-mode leagues only).
    isDraft
      ? sb.from('gazette_entries').select('entry_type, bullets, full_data').eq('league_id', league.id).in('entry_type', ['draft_report', 'wishlist_draft_report']).order('published_at', { ascending: false }).limit(1)
      : Promise.resolve({ data: [] }),
  ]);

  // One squad per manager — most recent by created_at.
  const latestSquadByUser = new Map<string, { user_id: string; players: string[] }>();
  for (const s of (rawSquads ?? []) as { user_id: string; players: string[]; created_at: string }[]) {
    if (!latestSquadByUser.has(s.user_id)) latestSquadByUser.set(s.user_id, s);
  }
  const squads = [...latestSquadByUser.values()];

  const draftEntry = (draftRows ?? [])[0] as
    | { entry_type: 'draft_report'; bullets: Array<{ text?: string; player_id?: string; wanted_by?: number; winner_id?: string }> }
    | { entry_type: 'wishlist_draft_report'; bullets: unknown; full_data: { submissions?: Array<{ user_id: string; target_ids?: string[] }> } }
    | undefined;

  const userIdSet = new Set<string>([
    ...(members ?? []).map((m: { user_id: string }) => m.user_id),
    ...(rawTransfers ?? []).map((t: { user_id: string }) => t.user_id),
    ...(chatRows ?? []).map((c: { user_id: string }) => c.user_id),
    ...squads.map(s => s.user_id),
  ]);
  if (draftEntry?.entry_type === 'draft_report') {
    for (const b of asArray<{ winner_id?: string }>(draftEntry.bullets)) if (b.winner_id) userIdSet.add(b.winner_id);
  } else if (draftEntry?.entry_type === 'wishlist_draft_report') {
    for (const sub of draftEntry.full_data?.submissions ?? []) userIdSet.add(sub.user_id);
  }
  const { data: userRows } = await sb.from('users').select('id, username').in('id', [...userIdSet]);
  const userMap: Record<string, string> = Object.fromEntries(
    (userRows ?? []).map((u: { id: string; username: string }) => [u.id, u.username])
  );

  const playerIdSet = new Set<string>();
  for (const t of (rawTransfers ?? []) as { player_in?: string; player_out?: string }[]) {
    if (t.player_in)  playerIdSet.add(t.player_in);
    if (t.player_out) playerIdSet.add(t.player_out);
  }
  for (const s of squads) for (const pid of s.players ?? []) playerIdSet.add(pid);
  if (draftEntry?.entry_type === 'draft_report') {
    for (const b of asArray<{ player_id?: string }>(draftEntry.bullets)) if (b.player_id) playerIdSet.add(b.player_id);
  } else if (draftEntry?.entry_type === 'wishlist_draft_report') {
    for (const sub of draftEntry.full_data?.submissions ?? []) for (const pid of sub.target_ids ?? []) playerIdSet.add(pid);
  }
  let playerMap: Record<string, { name: string; position: string; price: number }> = {};
  if (playerIdSet.size > 0) {
    const { data: playerRows } = await sb.from('players').select('id, name, position, price').in('id', [...playerIdSet]);
    playerMap = Object.fromEntries(
      (playerRows ?? []).map((p: { id: string; name: string; position: string; price: number }) => [p.id, p])
    );
  }

  const configMap: Record<string, string> = Object.fromEntries(
    (configRows ?? []).map((r: { config_key: string; config_value: unknown }) => [r.config_key, String(r.config_value)])
  );

  // Test/QA accounts (username prefix "test", case-insensitive) should never surface
  // in generated content — standings, transfers, chat, or squads.
  const testUserIds = new Set(
    Object.entries(userMap).filter(([, name]) => /^test/i.test(name)).map(([id]) => id)
  );
  const realMembers   = (members ?? []).filter((m: { user_id: string }) => !testUserIds.has(m.user_id));
  const realTransfers = (rawTransfers ?? []).filter((t: { user_id: string }) => !testUserIds.has(t.user_id));
  const realChatRows  = (chatRows ?? []).filter((c: { user_id: string }) => !testUserIds.has(c.user_id));
  const realSquads    = squads.filter(s => !testUserIds.has(s.user_id));

  return { members: realMembers, rawTransfers: realTransfers, chatRows: realChatRows, fixtures, gazetteRows, configMap, userMap, playerMap, squads: realSquads, draftEntry, isDraft };
}

// ── League prompt builder ─────────────────────────────────────────────────────

function buildLeaguePrompt(
  league: { id: string; name: string },
  data: Awaited<ReturnType<typeof collectLeagueData>>
): { prompt: string; rawInput: Record<string, unknown> } {
  const { members, rawTransfers, chatRows, fixtures, gazetteRows, configMap, userMap, playerMap, squads, draftEntry, isDraft } = data;

  const sortedMembers = (members ?? []) as { user_id: string; total_points: number; rank: number }[];
  const top5 = sortedMembers.slice(0, 5);
  const bottom = sortedMembers[sortedMembers.length - 1];
  const standingsLines = top5.map((m, i) =>
    `${i + 1}. ${userMap[m.user_id] ?? 'Desconhecido'} — ${Math.round(m.total_points ?? 0)} pts`
  );
  if (bottom && bottom.user_id !== top5[top5.length - 1]?.user_id) {
    standingsLines.push(`Último: ${userMap[bottom.user_id] ?? 'Desconhecido'} — ${Math.round(bottom.total_points ?? 0)} pts`);
  }

  const transfers = (rawTransfers ?? []) as { user_id: string; player_in?: string; player_out?: string }[];
  const transferLines = transfers.map(t => {
    const mgr  = userMap[t.user_id] ?? 'Um manager';
    const pIn  = t.player_in  ? playerMap[t.player_in]?.name  : null;
    const pOut = t.player_out ? playerMap[t.player_out]?.name : null;
    if (pIn && pOut) return `${mgr} trocou ${pOut} por ${pIn}`;
    if (pIn)         return `${mgr} contratou ${pIn}`;
    if (pOut)        return `${mgr} vendeu ${pOut}`;
    return null;
  }).filter(Boolean);

  const chatLines = (chatRows ?? []).map(
    (c: { message: string; user_id: string }) => `"${c.message}" — ${userMap[c.user_id] ?? 'Desconhecido'}`
  );

  const fixtureLines = (fixtures ?? []).map((f: { home_team: string; away_team: string; kickoff_at: string }) => {
    const d = new Date(f.kickoff_at);
    const label = d.toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Lisbon' }) +
      ' ' + d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
    return `${f.home_team} vs ${f.away_team} — ${label}`;
  });

  const gazette = (gazetteRows ?? []) as { entry_type: string; headline: string; bullets: unknown }[];
  const newsLines       = gazette.filter(e => e.entry_type === 'breaking_news').slice(0, 3).map(e => `• ${e.headline}`);
  const classifiedLines = gazette.filter(e => e.entry_type === 'classified').slice(0, 3).map(e => `• ${e.headline}`);
  const lastScores      = gazette.find(e => e.entry_type === 'activity');
  // bullets holds the actual scorelines (e.g. "BernasLima 28 pts beat Fonzinho 19 pts  +5");
  // headline alone is just a section title like "Matchday 8 H2H Results".
  const resultLines = Array.isArray(lastScores?.bullets)
    ? (lastScores!.bullets as string[]).slice(0, 6)
    : [];

  // "Teams created by the managers" — roster headline names per squad, cheapest-first
  // filtered out, top 2 by price as the flavour names.
  const squadLines = squads.map(s => {
    const names = (s.players ?? [])
      .map(pid => playerMap[pid])
      .filter(Boolean)
      .sort((a, b) => (b.price ?? 0) - (a.price ?? 0))
      .slice(0, 2)
      .map(p => p.name);
    if (!names.length) return null;
    return `${userMap[s.user_id] ?? 'Um manager'} montou a equipa à volta de ${names.join(' e ')}`;
  }).filter(Boolean) as string[];

  // Draft-overlap — contested picks, draft-mode leagues only.
  let draftLines: string[] = [];
  if (isDraft && draftEntry) {
    if (draftEntry.entry_type === 'draft_report') {
      draftLines = asArray<{ player_id?: string; wanted_by?: number; winner_id?: string }>(draftEntry.bullets)
        .filter(b => b.player_id && (b.wanted_by ?? 0) > 1)
        .sort((a, b) => (b.wanted_by ?? 0) - (a.wanted_by ?? 0))
        .slice(0, 5)
        .map(b => {
          const name = playerMap[b.player_id!]?.name ?? 'Um jogador';
          const winner = b.winner_id ? (userMap[b.winner_id] ?? 'alguém') : 'alguém';
          return `${name} era desejado por ${b.wanted_by} managers — ficou com ${winner}`;
        });
    } else if (draftEntry.entry_type === 'wishlist_draft_report') {
      const overlapCount = new Map<string, number>();
      for (const sub of draftEntry.full_data?.submissions ?? []) {
        for (const pid of sub.target_ids ?? []) overlapCount.set(pid, (overlapCount.get(pid) ?? 0) + 1);
      }
      draftLines = [...overlapCount.entries()]
        .filter(([, count]) => count > 1)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([pid, count]) => `${playerMap[pid]?.name ?? 'Um jogador'} foi alvo de ${count} managers nesta ronda`);
    }
  }

  const pinnedQuote  = configMap['frontpage_pinned_quote'];
  const pinnedAuthor = configMap['frontpage_pinned_quote_author'];

  const rawInput = {
    standings: standingsLines, transfers: transferLines, chat: chatLines,
    fixtures: fixtureLines, news: newsLines, classifieds: classifiedLines,
    lastScores: lastScores?.headline ?? null, resultLines, squads: squadLines,
    draftOverlap: draftLines, pinnedQuote: pinnedQuote ?? null,
    memberCount: sortedMembers.length,
  };

  const prompt = `Escreve a edição do jornal da liga de fantasy "${league.name}" (${sortedMembers.length} managers). Português de Portugal, tom brincalhão de cronista desportivo, sem inglês.

CLASSIFICAÇÃO GERAL:
${standingsLines.join('\n') || 'A época ainda não começou.'}

MERCADO (últimos 7 dias):
${transferLines.length ? transferLines.join('\n') : 'Sem transferências nos últimos 7 dias.'}

EQUIPAS MONTADAS PELOS MANAGERS:
${squadLines.length ? squadLines.join('\n') : 'Ainda não há equipas montadas.'}

ÚLTIMA JORNADA CONCLUÍDA — ${lastScores?.headline ?? 'Ainda não há jornadas concluídas.'}
${resultLines.length ? resultLines.join('\n') : ''}
${draftLines.length ? '\nDRAFT — ESCOLHAS DISPUTADAS:\n' + draftLines.join('\n') : ''}

PRÓXIMOS JOGOS (48h):
${fixtureLines.length ? fixtureLines.join('\n') : 'Sem jogos nas próximas 48 horas.'}

CONVERSA RECENTE:
${chatLines.length ? chatLines.join('\n') : 'O chat da liga está calado.'}

AVISOS DO COMISSÁRIO:
${newsLines.length ? newsLines.join('\n') : 'Nenhum.'}
${classifiedLines.length ? '\nCLASSIFICADOS:\n' + classifiedLines.join('\n') : ''}
${pinnedQuote ? `\nCITAÇÃO EM DESTAQUE: "${pinnedQuote}" — ${pinnedAuthor ?? 'O Comissário'}` : ''}

Baseia o título e a opinião na classificação. A "wooden_spoon" é o ÚLTIMO classificado. Usa só nomes e números que estão acima. Inclui resultados reais da ÚLTIMA JORNADA e, se existir, uma escolha disputada do DRAFT.

Responde APENAS com JSON válido:
{
  "headline": "TÍTULO EM MAIÚSCULAS, PUNCHY, MÁX 70 CARACTERES",
  "deck": "Texto de abertura de 2-3 frases. Cita o líder pelo nome. Ironia com respeito. Se houver conversa recente, mete lá uma citação ou piada. Máx 260 caracteres.",
  "hot_take": "Uma observação provocadora sobre a conversa da liga ou a forma na classificação. Máx 100 caracteres.",
  "wooden_spoon": "Piada gentil sobre o ÚLTIMO classificado, pelo nome. Máx 100 caracteres.",
  "transfer_rumour": "Boato de mercado sobre uma transferência dos últimos 7 dias. Máx 120 caracteres. null se não houver."
}`;

  return { prompt, rawInput };
}

// ── League insights: standings movement, last round, bets ────────────────────

type TableRow  = { name: string; pts: number; rank: number; move: number | null };
type RoundScore = { name: string; pts: number; prev: number | null };
type BetStat   = { name: string; answered: number; correct: number; accuracy: number };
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
async function collectLeagueInsights(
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

// ── Circle data collection ────────────────────────────────────────────────────

async function collectCircleData(sb: ReturnType<typeof createClient>, circleId: string) {
  const next48h = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

  const [{ data: clRows }, { data: cpRows }] = await Promise.all([
    sb.from('circle_leagues').select('league_id, leagues(id, name, tournament_id, archived)').eq('circle_id', circleId),
    sb.from('circle_paddocks').select('paddock_id, paddocks(id, name)').eq('circle_id', circleId),
  ]);

  const allLeagues = ((clRows ?? []) as { leagues: { id: string; name: string; tournament_id: string; archived?: boolean } }[])
    .map(r => r.leagues).filter(Boolean);
  // A finished tournament (or archived league) is history: keep it out of the edition so the
  // paper stops talking about, say, a World Cup that ended months ago.
  // leagues.tournament_id holds the provider id (tournaments.forza_id, e.g. '429'), NOT the
  // tournaments.id uuid — matching on id found nothing, so finished competitions were never dropped.
  const tIds = [...new Set(allLeagues.map(l => l.tournament_id).filter(Boolean))];
  const { data: tRows } = tIds.length > 0
    ? await sb.from('tournaments').select('forza_id, status').in('forza_id', tIds)
    : { data: [] };
  const doneTournaments = new Set((tRows ?? []).filter((t: { status: string }) => t.status === 'completed').map((t: { forza_id: string }) => t.forza_id));
  const leagues = allLeagues.filter(l => !l.archived && !doneTournaments.has(l.tournament_id));
  const paddocks = ((cpRows ?? []) as { paddocks: { id: string; name: string } }[])
    .map(r => r.paddocks).filter(Boolean);

  const leagueDataSections = await Promise.all(leagues.map(l => collectLeagueInsights(sb, l)));

  // Upcoming fixtures across all linked tournament_ids
  const tournamentIds = leagues.map(l => l.tournament_id).filter(Boolean);
  let fixtureLines: string[] = [];
  if (tournamentIds.length > 0) {
    const { data: fixtures } = await sb.from('fixtures')
      .select('home_team, away_team, kickoff_at')
      .in('tournament_id', tournamentIds)
      .eq('status', 'scheduled')
      .lte('kickoff_at', next48h)
      .gte('kickoff_at', new Date().toISOString())
      .order('kickoff_at').limit(5);
    fixtureLines = (fixtures ?? []).map((f: { home_team: string; away_team: string; kickoff_at: string }) => {
      const d = new Date(f.kickoff_at);
      return `${f.home_team} vs ${f.away_team} — ` +
        d.toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Lisbon' }) + ' ' +
        d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
    });
  }

  // Market activity across all linked leagues, last 7 days — mirrors the league-level
  // pipeline (collectLeagueData) so Clubhouse editions can reference real transfers too;
  // previously this was never collected at all, so circle editions had no market content.
  const leagueIds = leagues.map(l => l.id);
  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  let transferLines: string[] = [];
  if (leagueIds.length > 0) {
    const { data: rawTransfers } = await sb.from('squad_events')
      .select('user_id, player_in, player_out, event_at')
      .in('league_id', leagueIds)
      .in('event_type', ['transfer_buy', 'transfer_sell'])
      .gte('event_at', since7d)
      .order('event_at', { ascending: false })
      .limit(25);

    const transferUserIds = [...new Set((rawTransfers ?? []).map((t: { user_id: string }) => t.user_id))];
    const { data: transferUsers } = transferUserIds.length > 0
      ? await sb.from('users').select('id, username').in('id', transferUserIds)
      : { data: [] };
    const transferUserMap: Record<string, string> = Object.fromEntries(
      (transferUsers ?? []).map((u: { id: string; username: string }) => [u.id, u.username])
    );

    const playerIds = [...new Set(
      (rawTransfers ?? []).flatMap((t: { player_in?: string; player_out?: string }) => [t.player_in, t.player_out].filter(Boolean))
    )] as string[];
    const { data: transferPlayers } = playerIds.length > 0
      ? await sb.from('players').select('id, name').in('id', playerIds)
      : { data: [] };
    const transferPlayerMap: Record<string, string> = Object.fromEntries(
      (transferPlayers ?? []).map((p: { id: string; name: string }) => [p.id, p.name])
    );

    transferLines = (rawTransfers ?? [])
      .filter((t: { user_id: string }) => !/^test/i.test(transferUserMap[t.user_id] ?? ''))
      .map((t: { user_id: string; player_in?: string; player_out?: string }) => {
        const mgr  = transferUserMap[t.user_id] ?? 'Um manager';
        const pIn  = t.player_in  ? transferPlayerMap[t.player_in]  : null;
        const pOut = t.player_out ? transferPlayerMap[t.player_out] : null;
        if (pIn && pOut) return `${mgr} trocou ${pOut} por ${pIn}`;
        if (pIn)         return `${mgr} contratou ${pIn}`;
        if (pOut)        return `${mgr} vendeu ${pOut}`;
        return null;
      })
      .filter(Boolean) as string[];
  }

  // Commissioner announcements (breaking_news) from the last 48h, passed through verbatim
  // so the Frontrow can show them as a notice, not just hint at them via the AI headline.
  const since48h = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  let announcements: { league: string; headline: string; bullets: string[]; posted_at: string }[] = [];
  if (leagueIds.length > 0) {
    const { data: ann } = await sb.from('gazette_entries')
      .select('league_id, headline, bullets, published_at')
      .in('league_id', leagueIds).eq('entry_type', 'breaking_news')
      .gte('published_at', since48h).order('published_at', { ascending: false }).limit(3);
    const nameById = Object.fromEntries(leagues.map(l => [l.id, l.name]));
    announcements = (ann ?? []).map((a: { league_id: string; headline: string; bullets: unknown; published_at: string }) => ({
      league: nameById[a.league_id] ?? '',
      headline: a.headline,
      bullets: Array.isArray(a.bullets) ? (a.bullets as unknown[]).filter((b): b is string => typeof b === 'string') : [],
      posted_at: a.published_at,
    }));
  }

  return { leagueDataSections, paddocks, fixtureLines, transferLines, announcements };
}

// ── Circle prompt builder ─────────────────────────────────────────────────────

function buildCirclePrompt(
  circleName: string,
  data: Awaited<ReturnType<typeof collectCircleData>>
): { prompt: string; rawInput: Record<string, unknown> } {
  const { leagueDataSections, paddocks, fixtureLines, transferLines, announcements } = data;

  const moveLabel = (m: number | null) => m === null ? '' : m > 0 ? ` (sobe ${m})` : m < 0 ? ` (desce ${-m})` : ' (igual)';
  const betStat = (s: BetStat) => `${s.name} ${s.correct}/${s.answered} certas (${s.accuracy}%)`;

  const sportBlocks = leagueDataSections.map(s => {
    const lines = [`LIGA DE FUTEBOL "${s.name}"`];
    if (s.table.length) {
      lines.push('  CLASSIFICAÇÃO (total de pontos, variação desde a jornada anterior):');
      for (const r of s.table.slice(0, 12)) lines.push(`    ${r.rank}. ${r.name} — ${r.pts} pts${moveLabel(r.move)}`);
    }
    if (s.round) {
      lines.push(`  JORNADA ${s.round.number ?? '?'} (pontos de cada um): ` +
        s.round.scores.map(x => `${x.name} ${x.pts}${x.prev !== null ? ` (antes ${x.prev})` : ''}`).join(', '));
    }
    if (s.bets) {
      const b = s.bets;
      lines.push(`  APOSTAS (${b.total} resolvidas ao todo):`);
      if (b.last) lines.push(`    Última: "${b.last.title}" ${b.last.reward} — acertaram ${b.last.winners.length} de ${b.last.submissions}${b.last.winners.length ? ': ' + b.last.winners.join(', ') : ''}`);
      if (b.open.length) lines.push(`    Abertas agora: ${b.open.map(o => o.title).join('; ')}`);
      if (b.mostActive.length)   lines.push(`    Quem mais aposta: ${b.mostActive.map(x => `${x.name} (${x.answered})`).join(', ')}`);
      if (b.mostAccurate.length) lines.push(`    Mais certeiros: ${b.mostAccurate.map(betStat).join(', ')}`);
      if (b.coldest.length)      lines.push(`    Pior pontaria: ${b.coldest.map(betStat).join(', ')}`);
    }
    if (s.news.length) lines.push('  Avisos do comissário: ' + s.news.join(' · '));
    return lines.join('\n');
  });

  const paddockLines = paddocks.map(p => `PADDOCK DE F1: "${p.name}"`);

  const rawInput = { clubhouse: circleName, leagues: leagueDataSections, paddocks: paddocks.map(p => p.name), fixtures: fixtureLines, transfers: transferLines, announcements };

  const announcementBlock = announcements.length
    ? '\nAVISOS DO COMISSÁRIO — são a NOTÍCIA DE ABERTURA. O título e o texto de abertura TÊM de dar a notícia mais recente (não inventes detalhes além do que está escrito):\n' +
      announcements.map(a => `• [${a.league}] ${a.headline}${a.bullets.length ? ' — ' + a.bullets.join('; ') : ''}`).join('\n') + '\n'
    : '';

  const prompt = `Escreve a edição de hoje do jornal "O Jornal" para o Clubhouse "${circleName}".
${announcementBlock}
${sportBlocks.join('\n\n') || 'Ainda não há ligas ativas.'}
${paddockLines.length ? '\n' + paddockLines.join('\n') : ''}
${fixtureLines.length ? '\nPRÓXIMOS JOGOS (48h):\n' + fixtureLines.join('\n') : ''}

MERCADO (últimos 7 dias, todas as ligas):
${transferLines.length ? transferLines.join('\n') : 'Sem transferências nos últimos 7 dias.'}

REGRAS
- Português de Portugal, tom de cronista desportivo brincalhão: ironia, trocadilhos, alcunhas, exageros divertidos. Nunca cruel nem pessoal.
- Usa SÓ os nomes e números que estão acima, escritos exatamente assim. Não inventes resultados, jogadores nem pontos.
- Cita managers pelo nome e usa números concretos (pontos da jornada, subidas e descidas na tabela).
- Se uma liga não tiver dados de jornada ou apostas, ignora essa parte.
- Nada de inglês.

Responde APENAS com JSON válido:
{
  "headline": "TÍTULO EM MAIÚSCULAS, PUNCHY, MÁX 70 CARACTERES",
  "deck": "Texto de abertura: o grande tema da semana, 2-3 frases, cita o líder e quem subiu ou desceu. Máx 260 caracteres.",
  "round_recap": "Resumo brincalhão da última jornada em 3-4 frases: quem arrasou, quem desiludiu, quem subiu ou desceu na classificação, com os pontos de cada um. Máx 520 caracteres.",
  "movers": [ { "name": "nome exato do manager", "line": "uma frase curta e divertida sobre a prestação ou a subida/descida dele. Máx 110 caracteres." } ],
  "hot_take": "Uma opinião provocadora sobre a classificação. Máx 100 caracteres.",
  "wooden_spoon": "Piada gentil sobre o último classificado, pelo nome. Máx 100 caracteres.",
  "transfer_rumour": "Boato de mercado com base numa transferência real acima, ou null se não houver. Máx 120 caracteres.",
  "bets_take": "Duas frases curtas e divertidas sobre as apostas: quem aposta mais, quem tem melhor pontaria e quem anda às cegas. Máx 260 caracteres. null se não houver dados de apostas."
}
"movers" tem 3 a 5 entradas: o melhor da jornada, quem mais subiu, quem mais desceu, e o último classificado.`;

  return { prompt, rawInput };
}

// ── Write edition (league) ────────────────────────────────────────────────────

async function writeLeagueEdition(
  sb: ReturnType<typeof createClient>,
  leagueId: string,
  generated: Generated,
  rawInput: Record<string, unknown>,
  isManual: boolean
) {
  const editionDate = today();
  const { data: existing } = await sb.from('frontpage_editions').select('id, edition_number').eq('league_id', leagueId).eq('edition_date', editionDate).maybeSingle();

  const payload = {
    headline: str(generated.headline), deck: str(generated.deck),
    hot_take: str(generated.hot_take), wooden_spoon: str(generated.wooden_spoon),
    transfer_rumour: str(generated.transfer_rumour), raw_input: rawInput,
    is_manual: isManual, generated_at: new Date().toISOString(),
  };

  if (existing) {
    await sb.from('frontpage_editions').update(payload).eq('id', existing.id);
  } else {
    const { count } = await sb.from('frontpage_editions').select('*', { count: 'exact', head: true }).eq('league_id', leagueId);
    await sb.from('frontpage_editions').insert({ league_id: leagueId, edition_date: editionDate, edition_number: (count ?? 0) + 1, ...payload });
  }
}

// ── Write edition (circle) ────────────────────────────────────────────────────

async function writeCircleEdition(
  sb: ReturnType<typeof createClient>,
  circleId: string,
  generated: Generated,
  rawInput: Record<string, unknown>,
  isManual: boolean
) {
  const editionDate = today();
  const { data: existing } = await sb.from('frontpage_editions').select('id, edition_number').eq('circle_id', circleId).eq('edition_date', editionDate).maybeSingle();

  // The extra Portuguese sections have no columns of their own; they ride in raw_input.ai.
  const movers = Array.isArray(generated.movers)
    ? (generated.movers as { name?: unknown; line?: unknown }[])
        .map(m => ({ name: str(m?.name), line: str(m?.line) }))
        .filter((m): m is { name: string; line: string } => !!m.name && !!m.line)
        .slice(0, 5)
    : [];
  const ai = { round_recap: str(generated.round_recap), movers, bets_take: str(generated.bets_take) };

  const payload = {
    headline: str(generated.headline), deck: str(generated.deck),
    hot_take: str(generated.hot_take), wooden_spoon: str(generated.wooden_spoon),
    transfer_rumour: str(generated.transfer_rumour), raw_input: { ...rawInput, ai },
    is_manual: isManual, generated_at: new Date().toISOString(),
  };

  if (existing) {
    await sb.from('frontpage_editions').update(payload).eq('id', existing.id);
  } else {
    const { count } = await sb.from('frontpage_editions').select('*', { count: 'exact', head: true }).eq('circle_id', circleId);
    await sb.from('frontpage_editions').insert({ circle_id: circleId, edition_date: editionDate, edition_number: (count ?? 0) + 1, ...payload });
  }
}

// ── Generate for one league ───────────────────────────────────────────────────

async function generateForLeague(
  sb: ReturnType<typeof createClient>,
  league: { id: string; name: string; tournament_id: string; league_mode: string },
  isManual: boolean
) {
  const data = await collectLeagueData(sb, league);
  const { prompt, rawInput } = buildLeaguePrompt(league, data);
  const generated = await callGroq(prompt);
  await writeLeagueEdition(sb, league.id, generated, rawInput, isManual);
  console.log(`[${FN}] Generated league edition for ${league.id} (${league.name})`);
}

// ── Generate for one circle ───────────────────────────────────────────────────

async function generateForCircle(
  sb: ReturnType<typeof createClient>,
  circle: { id: string; name: string },
  isManual: boolean
) {
  const data = await collectCircleData(sb, circle.id);
  const { prompt, rawInput } = buildCirclePrompt(circle.name, data);
  const generated = await callGroq(prompt);
  await writeCircleEdition(sb, circle.id, generated, rawInput, isManual);
  console.log(`[${FN}] Generated circle edition for ${circle.id} (${circle.name})`);
}

// ── Main handler ──────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  };

  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const sb = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const isCronMode = body.mode === 'cron';
    const editionType = (body.edition_type === 'preview' ? 'preview' : 'recap') as 'recap' | 'preview';

    // ── CRON mode ─────────────────────────────────────────────────────────────
    if (isCronMode) {
      const cronLeagueId = body.league_id as string | undefined;
      const cronCircleId = body.circle_id as string | undefined;
      const results = { processed: 0, skipped: 0, errors: 0 };
      const DELAY_MS = 15_000;

      // A call scoped to a single league or circle (via league_id/circle_id) only
      // runs that one loop — otherwise every scoped call would still pay the full
      // 14-circle (or 12-league) sweep afterward, which is what made single-item
      // calls just as likely to hit the platform's ~150s idle-connection timeout
      // as the unscoped run.
      //
      // `scope` ('leagues' | 'circles') splits the sweep across separate invocations:
      // the unscoped run does 4 leagues (~35s each incl. delay) and then ~10 circles,
      // which exceeds the platform timeout, so circles never ran. With scope 'circles'
      // each call handles at most `limit` circles that don't yet have an edition today
      // and is re-invoked by cron every few minutes until all are done (idempotent).
      const scope = body.scope === 'leagues' || body.scope === 'circles' ? body.scope as 'leagues' | 'circles' : null;
      const circleBatchLimit = Number.isInteger(body.limit) && body.limit > 0 ? body.limit as number : null;
      const runLeagues = !cronCircleId && scope !== 'circles';
      const runCircles = !cronLeagueId && scope !== 'leagues';

      // ── Per-league editions ──
      if (runLeagues) {
      const { data: memberRows } = await sb.from('league_members').select('league_id, leagues(id, name, tournament_id, league_mode)');
      const leagueMap: Record<string, { info: { id: string; name: string; tournament_id: string; league_mode: string }; count: number }> = {};
      for (const row of (memberRows ?? []) as { league_id: string; leagues: { id: string; name: string; tournament_id: string; league_mode: string } }[]) {
        if (!row.leagues) continue;
        if (!leagueMap[row.league_id]) leagueMap[row.league_id] = { info: row.leagues, count: 0 };
        leagueMap[row.league_id].count++;
      }
      let activeLeagues = Object.values(leagueMap).filter(l => l.count > 1).map(l => l.info);
      if (cronLeagueId) activeLeagues = activeLeagues.filter(l => l.id === cronLeagueId);

      for (let i = 0; i < activeLeagues.length; i++) {
        const league = activeLeagues[i];
        if (i > 0) await new Promise(resolve => setTimeout(resolve, DELAY_MS));
        try {
          if (!(await leagueShouldGenerate(sb, league.tournament_id, editionType))) { results.skipped++; continue; }
          const { data: todayEdition } = await sb.from('frontpage_editions').select('is_manual, generated_at').eq('league_id', league.id).eq('edition_date', today()).maybeSingle();
          if (todayEdition?.is_manual) {
            const hoursSince = (Date.now() - new Date(todayEdition.generated_at).getTime()) / 3_600_000;
            if (hoursSince < 12) { results.skipped++; continue; }
          }
          await generateForLeague(sb, league, false);
          results.processed++;
        } catch (err) {
          results.errors++;
          await logError(FN, 'error', `League ${league.id}: ${(err as Error).message}`, { league_id: league.id });
        }
      }
      }

      // ── Per-circle editions ──
      if (runCircles) {
      const { data: circleRows } = cronCircleId
        ? await sb.from('circles').select('id, name').eq('id', cronCircleId)
        : await sb.from('circles').select('id, name');
      let circlesAttempted = 0;
      for (const circle of (circleRows ?? []) as { id: string; name: string }[]) {
        if (circleBatchLimit !== null && circlesAttempted >= circleBatchLimit) break;
        try {
          // Skip if circle has no linked leagues (nothing to report)
          const { count: linkedCount } = await sb.from('circle_leagues').select('*', { count: 'exact', head: true }).eq('circle_id', circle.id);
          if (!linkedCount) { results.skipped++; continue; }

          const circleTournamentIds = await getCircleTournamentIds(sb, circle.id);
          if (!(await circleShouldGenerate(sb, circleTournamentIds, editionType))) { results.skipped++; continue; }

          const { data: todayEdition } = await sb.from('frontpage_editions').select('is_manual, generated_at').eq('circle_id', circle.id).eq('edition_date', today()).maybeSingle();
          if (todayEdition?.is_manual) {
            const hoursSince = (Date.now() - new Date(todayEdition.generated_at).getTime()) / 3_600_000;
            if (hoursSince < 12) { results.skipped++; continue; }
          }
          // Batched calls are re-run by cron, so skip circles already done today.
          if (circleBatchLimit !== null && todayEdition) { results.skipped++; continue; }
          if (circlesAttempted > 0) await new Promise(resolve => setTimeout(resolve, DELAY_MS));
          circlesAttempted++;
          await generateForCircle(sb, circle, false);
          results.processed++;
        } catch (err) {
          results.errors++;
          await logError(FN, 'error', `Circle ${circle.id}: ${(err as Error).message}`, { circle_id: circle.id });
        }
      }
      }

      return json({ ok: true, ...results }, 200, corsHeaders);
    }

    // ── ANNOUNCEMENT mode (commissioner posted breaking news → refresh the Frontrow) ──
    const announceLeagueId = body.announce_league_id as string | undefined;
    if (announceLeagueId) {
      const { data: { user }, error: authErr } = await sb.auth.getUser(authHeader.replace('Bearer ', ''));
      if (authErr || !user) return json({ ok: false, error: 'Unauthorised' }, 401, corsHeaders);

      const { data: m } = await sb.from('league_members').select('role').eq('league_id', announceLeagueId).eq('user_id', user.id).maybeSingle();
      if (m?.role !== 'commissioner') return json({ ok: false, error: 'Forbidden — commissioners only' }, 403, corsHeaders);

      const { data: cl } = await sb.from('circle_leagues').select('circles(id, name)').eq('league_id', announceLeagueId);
      const circles = ((cl ?? []) as unknown as { circles: { id: string; name: string } | null }[]).map(r => r.circles).filter(Boolean) as { id: string; name: string }[];

      let regenerated = 0, patched = 0;
      for (const circle of circles) {
        // Cooldown protects the Groq quota; inside it we only refresh the verbatim notice.
        const { data: recent } = await sb.from('frontpage_editions').select('id, raw_input').eq('circle_id', circle.id).eq('edition_date', today())
          .gte('generated_at', new Date(Date.now() - ANNOUNCE_COOLDOWN_MS).toISOString()).maybeSingle();
        if (recent) {
          const fresh = (await collectCircleData(sb, circle.id)).announcements;
          await sb.from('frontpage_editions').update({ raw_input: { ...(recent.raw_input ?? {}), announcements: fresh } }).eq('id', recent.id);
          patched++;
        } else {
          await generateForCircle(sb, circle, true);
          regenerated++;
        }
      }
      return json({ ok: true, regenerated, patched }, 200, corsHeaders);
    }

    // ── CIRCLE mode (Clubhouse owner manual trigger) ───────────────────────────
    const circleId = body.circle_id as string | undefined;
    if (circleId) {
      const { data: { user }, error: authErr } = await sb.auth.getUser(authHeader.replace('Bearer ', ''));
      if (authErr || !user) return json({ ok: false, error: 'Unauthorised' }, 401, corsHeaders);

      const { data: membership } = await sb.from('circle_members').select('role').eq('circle_id', circleId).eq('user_id', user.id).maybeSingle();
      if (membership?.role !== 'owner') return json({ ok: false, error: 'Forbidden — Clubhouse owner only' }, 403, corsHeaders);

      const { data: recentManual } = await sb.from('frontpage_editions').select('generated_at').eq('circle_id', circleId).eq('is_manual', true).gte('generated_at', new Date(Date.now() - RATE_LIMIT_MS).toISOString()).maybeSingle();
      if (recentManual) {
        const hoursSince = (Date.now() - new Date(recentManual.generated_at).getTime()) / 3_600_000;
        return json({ ok: false, error: `Edição especial já publicada há ${hoursSince.toFixed(1)}h. A próxima só daqui a ${(4 - hoursSince).toFixed(1)}h.` }, 429, corsHeaders);
      }

      const { data: circle } = await sb.from('circles').select('id, name').eq('id', circleId).maybeSingle();
      if (!circle) return json({ ok: false, error: 'Circle not found' }, 404, corsHeaders);

      await generateForCircle(sb, circle as { id: string; name: string }, true);
      return json({ ok: true, message: 'Edição especial publicada' }, 200, corsHeaders);
    }

    // ── LEAGUE mode (commissioner manual trigger) ──────────────────────────────
    const leagueId = body.league_id as string | undefined;
    if (!leagueId) return json({ ok: false, error: 'league_id or circle_id required' }, 400, corsHeaders);

    const { data: { user }, error: authErr } = await sb.auth.getUser(authHeader.replace('Bearer ', ''));
    if (authErr || !user) return json({ ok: false, error: 'Unauthorised' }, 401, corsHeaders);

    const { data: leagueMembership } = await sb.from('league_members').select('role').eq('league_id', leagueId).eq('user_id', user.id).maybeSingle();
    if (leagueMembership?.role !== 'commissioner') return json({ ok: false, error: 'Forbidden — commissioners only' }, 403, corsHeaders);

    const { data: recentManual } = await sb.from('frontpage_editions').select('generated_at').eq('league_id', leagueId).eq('is_manual', true).gte('generated_at', new Date(Date.now() - RATE_LIMIT_MS).toISOString()).maybeSingle();
    if (recentManual) {
      const hoursSince = (Date.now() - new Date(recentManual.generated_at).getTime()) / 3_600_000;
      return json({ ok: false, error: `Edição especial já publicada há ${hoursSince.toFixed(1)}h. A próxima só daqui a ${(4 - hoursSince).toFixed(1)}h.` }, 429, corsHeaders);
    }

    const { data: leagueRow } = await sb.from('leagues').select('id, name, tournament_id, league_mode').eq('id', leagueId).maybeSingle();
    if (!leagueRow) return json({ ok: false, error: 'League not found' }, 404, corsHeaders);

    await generateForLeague(sb, leagueRow as { id: string; name: string; tournament_id: string; league_mode: string }, true);
    return json({ ok: true, message: 'Edição especial publicada' }, 200, corsHeaders);

  } catch (err) {
    await logError(FN, 'critical', (err as Error).message);
    return json({ ok: false, error: 'Internal error' }, 500);
  }
});
