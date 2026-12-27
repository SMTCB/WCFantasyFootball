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
import { today, leagueShouldGenerate, getCircleTournamentIds, circleShouldGenerate } from './when.ts';
import { callGroq } from './groq.ts';
import { collectLeagueData, buildLeaguePrompt } from './league.ts';
import { collectCircleData, buildCirclePrompt } from './circle.ts';
import { writeLeagueEdition, writeCircleEdition } from './write.ts';

const FN                     = 'generate-frontpage-edition';
const ANNOUNCE_COOLDOWN_MS   = 10 * 60 * 1000;
const RATE_LIMIT_MS          = 4 * 60 * 60 * 1000;

// ── Helpers ───────────────────────────────────────────────────────────────────

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extra },
  });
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
