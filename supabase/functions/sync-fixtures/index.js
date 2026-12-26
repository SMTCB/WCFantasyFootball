// Edge Function: sync-fixtures
// Fetches all matches for a tournament from Forza and upserts them into
// the fixtures table. Also derives and upserts matchday deadlines
// (MIN kickoff_at per round).
//
// The provider uses one number for every season of a competition. Matches of a season we do not
// have yet become a tournament of their own (season.js); they never land on top of the last one.
//
// POST body: { forza_id: string }   — our tournament ID, e.g. '426'
// Returns:   { ok: true, fixtures_upserted: N, deadlines_upserted: N }
//
// DOES NOT run unless tournaments.sync_enabled = true for this forza_id.
// To activate: UPDATE tournaments SET sync_enabled = true WHERE forza_id = '426';

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logError } from '../_shared/log.ts';
import { requireServiceRole } from '../_shared/auth.ts';
import { forzaFetch as forza, mapStatus } from '../_shared/providers/forza.ts';
import { keepRoundedMatches } from './match-filter.js';
import { nextSeason, splitBySeason } from './season.js';

const FN      = 'sync-fixtures';
const COLUMNS = 'forza_id, name, slug, sync_enabled, environment, provider, sport_id, starts_at, ends_at, provider_tournament_id';
const supabase = createClient(
  Deno.env.get('SUPABASE_URL'),
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
);

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** The seasons we have of a competition, and which stored match is in which. */
async function knownSeasons(providerId) {
  const { data: seasons, error } = await supabase
    .from('tournaments').select('forza_id, starts_at, ends_at')
    .or(`forza_id.eq.${providerId},provider_tournament_id.eq.${providerId}`);
  if (error) throw new Error(`seasons query: ${error.message}`);
  const storedIn = {};
  for (let from = 0; ; from += 1000) { // the database gives a thousand rows at a time
    const { data: page, error: fErr } = await supabase
      .from('fixtures').select('forza_match_id, tournament_id, kickoff_at')
      .in('tournament_id', seasons.map(s => s.forza_id)).not('forza_match_id', 'is', null)
      .order('id').range(from, from + 999);
    if (fErr) throw new Error(`fixtures query: ${fErr.message}`);
    for (const f of page) {
      storedIn[f.forza_match_id] = f.tournament_id;
      const season = seasons.find(s => s.forza_id === f.tournament_id);
      if (!season.firstKickoff || new Date(f.kickoff_at) < new Date(season.firstKickoff)) season.firstKickoff = f.kickoff_at;
    }
    if (page.length < 1000) break;
  }
  return { seasons, storedIn };
}

/** Writes the matches of one season, and the deadline of each of its rounds. */
async function store(tournament, matches) {
  const { forza_id } = tournament;
  if (!matches.length) return { fixtures_upserted: 0, deadlines_upserted: 0 };

  // Our fixtures.id must be a stable TEXT key — use forza_match_id as the
  // primary key for Forza-sourced fixtures (prefix 'f-' to avoid collisions
  // with existing mock data like 'md1-f1').
  const fixtureRows = matches.map(m => ({
    id:                   `f-${m.id}`,                    // stable internal ID
    forza_match_id:       String(m.id),
    tournament_id:        forza_id,
    round_number:         m.round ?? null,
    matchday_id:          m.round ? `${forza_id}-r${m.round}` : null,
    home_team:            m.home_team?.name ?? 'TBD',
    away_team:            m.away_team?.name ?? 'TBD',
    home_team_forza_id:   m.home_team?.id ? String(m.home_team.id) : null,
    away_team_forza_id:   m.away_team?.id ? String(m.away_team.id) : null,
    kickoff_at:           m.kickoff_at,
    competition:          `${tournament.name} · Round ${m.round ?? '?'}`,
    status:               mapStatus(m.status),
    status_detail:        m.status_detail ?? null,
    // Forza API uses 'm.score.current', not 'm.scores.current'
    home_score:  m.score?.current?.[0] ?? null,
    away_score:  m.score?.current?.[1] ?? null,
    scores: m.score?.current
      ? { home: m.score.current[0], away: m.score.current[1] }
      : null,
  }));

  const { error: fixErr } = await supabase
    .from('fixtures')
    .upsert(fixtureRows, { onConflict: 'id' });

  if (fixErr) throw new Error(`fixtures upsert: ${JSON.stringify(fixErr)}`);

  // Matchday deadlines: MIN(kickoff_at) per round.
  // Group all matches by round number, take the earliest kickoff.
  // DATA-19/2.2.b: use new Date() for date comparison, not raw string compare
  const deadlineMap = {};
  for (const m of matches) {
    const round = m.round;
    if (!round || !m.kickoff_at) continue;
    if (!deadlineMap[round] || new Date(m.kickoff_at) < new Date(deadlineMap[round])) {
      deadlineMap[round] = m.kickoff_at;
    }
  }

  const deadlineRows = Object.entries(deadlineMap).map(([round, kickoff]) => ({
    matchday_id:   `${forza_id}-r${round}`,   // e.g. '426-r35'
    deadline_at:   kickoff,                    // squad lock = first kickoff of the round
    tournament_id: forza_id,
  }));

  const { error: dlErr } = await supabase
    .from('matchday_deadlines')
    .upsert(deadlineRows, { onConflict: 'matchday_id' });

  if (dlErr) throw new Error(`matchday_deadlines upsert failed — transfer deadlines not saved: ${dlErr.message}`);

  return { fixtures_upserted: fixtureRows.length, deadlines_upserted: deadlineRows.length };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return respond(405, { error: 'POST required' });
  const authErr = await requireServiceRole(req);
  if (authErr) return authErr;

  let forza_id;
  try { ({ forza_id } = await req.json()); }
  catch { return respond(400, { error: 'Invalid JSON body' }); }
  if (!forza_id) return respond(400, { error: 'forza_id required' });

  // ── 1. Load tournament and check the plug ──────────────────────────────────
  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select(COLUMNS)
    .eq('forza_id', forza_id)
    .single();

  if (tErr || !tournament) return respond(404, { error: `Tournament ${forza_id} not found` });
  if (!tournament.sync_enabled) {
    return respond(403, {
      error: `sync_enabled = false for tournament ${forza_id}. ` +
             `Run: UPDATE tournaments SET sync_enabled = true WHERE forza_id = '${forza_id}';`
    });
  }

  const providerId = tournament.provider_tournament_id ?? forza_id;

  try {
    // ── 2. Fetch all matches from Forza ───────────────────────────────────────
    const { matches: allMatches } = await forza(`/v1/tournaments/${providerId}/matches`);
    const matches = keepRoundedMatches(allMatches);
    if (!matches?.length) {
      // #13: a previously-populated tournament returning 0 matches is almost certainly a
      // Forza outage/partial response, not a legitimate empty — surface it instead of
      // reporting healthy (otherwise live data silently stops with no trail).
      const { count: existing } = await supabase
        .from('fixtures').select('id', { count: 'exact', head: true }).eq('tournament_id', forza_id);
      if ((existing ?? 0) > 0) {
        await logError(FN, 'warning',
          `Forza returned 0 matches for tournament ${forza_id} but ${existing} fixtures exist — possible API outage`,
          { forza_id, existing });
      }
      return respond(200, { ok: true, fixtures_upserted: 0, deadlines_upserted: 0 });
    }

    // ── 3. Which of them are of this season? ──────────────────────────────────
    const { seasons, storedIn } = await knownSeasons(providerId);
    const { of, next } = splitBySeason(matches, seasons, storedIn);
    const stored = await store(tournament, of[forza_id]);

    let new_season;
    if (next.length) {
      const row = nextSeason(tournament, providerId, next);
      const { error } = await supabase.from('tournaments').insert(row);
      if (error) throw new Error(`new season ${row.forza_id} not stored: ${error.message}`);
      new_season = row.forza_id;
      await logError(FN, 'warning',
        `A new season is here: ${row.name}. The players need prices before it can be opened for leagues.`,
        { tell_admin: true, tournament_id: row.forza_id, last_season: forza_id });
      await store(row, next);
    }

    return respond(200, { ok: true, ...stored, new_season, tournament: tournament.name, environment: tournament.environment });

  } catch (err) {
    await logError(FN, 'error', err.message, { stack: err.stack });
    return respond(500, { error: err.message });
  }
});
