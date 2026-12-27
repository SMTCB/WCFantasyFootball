// The paper of one league: what happened in it, and the question for the AI.
import type { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { asArray } from './insights.ts';

export async function collectLeagueData(sb: ReturnType<typeof createClient>, league: { id: string; name: string; tournament_id: string; league_mode: string }) {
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

export function buildLeaguePrompt(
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
