// The paper of a Clubhouse: everything in it, and the question for the AI.
import type { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { type BetStat, collectLeagueInsights } from './insights.ts';

export async function collectCircleData(sb: ReturnType<typeof createClient>, circleId: string) {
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

export function buildCirclePrompt(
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
