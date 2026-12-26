// Edge Function: calculate-scores
// Fantasy points for one match: first every player's, then the round total of every team that plays in
// this tournament. Called by ingest-match-events, by timed jobs, and by hand for made-up matches.
//
// POST body: { fixture_id: string }
// Returns:   { ok: true, updated_squads: number, player_stats: number, source: 'forza' | 'manual' }
//
//   match-points.js   the points of each player in the match, by the rules in scoring_rules
//   round.js          every team's total for the round, and settling the round for good
//   team-total.js     the sum for one team: line-up, substitutions, captain, chips, transfer costs
//   after-round.js    messages, league news, backup, duels and trophies of a settled round
//   scoring-logic.js  the sums themselves
//   db.js             the database and the error log

import { requireServiceRole } from '../_shared/auth.ts';
import { supabase } from './db.js';
import { loadScoringRules, pointsFromEvents, pointsFromFeed } from './match-points.js';
import { updateRound } from './round.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST')    return respond(405, { error: 'POST required' });

  // ── Authorization guard ────────────────────────────────────────────────────
  // verify_jwt=false — Supabase doesn't enforce JWT automatically.
  // Acceptance paths (in order):
  //  A) Service-role key exact match (SUPABASE_SERVICE_ROLE_KEY env var)
  //  B) Old-format service-role JWT — HMAC-SHA256 verified via requireServiceRole()
  //  C) Valid authenticated user JWT — fallback for admin manual rescore button
  const authHeader = req.headers.get('Authorization') ?? '';
  const authErr = await requireServiceRole(req);
  if (authErr) {
    // Not service-role — fall back to valid authenticated user (admin manual button)
    const { data: { user } } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
    if (!user) return respond(401, { error: 'Unauthorized' });
  }

  let fixture_id;
  try { ({ fixture_id } = await req.json()); }
  catch { return respond(400, { error: 'Invalid JSON body' }); }
  if (!fixture_id) return respond(400, { error: 'fixture_id required' });

  try {
    // ── Load fixture ─────────────────────────────────────────────────────────
    const { data: fixture, error: fixErr } = await supabase
      .from('fixtures')
      .select('tournament_id')
      .eq('id', fixture_id)
      .single();

    if (fixErr || !fixture) return respond(404, { error: 'Fixture not found' });

    const tournament_id = fixture.tournament_id ?? '';
    const rules = await loadScoringRules(tournament_id);

    let source = 'forza';
    let points = await pointsFromFeed(fixture_id, rules);
    if (!points) {
      source = 'manual';
      points = await pointsFromEvents(fixture_id, rules);
    }
    if (!points) {
      return respond(200, { ok: true, message: 'No events yet', updated_squads: 0, player_stats: 0, source });
    }

    const updated_squads = await updateRound(fixture_id, points, tournament_id, rules);
    await supabase.channel('scores').send({
      type:    'broadcast',
      event:   'points_updated',
      payload: { fixture_id, updated_at: new Date().toISOString() },
    });
    return respond(200, { ok: true, source, player_stats: Object.keys(points).length, updated_squads });

  } catch (err) {
    console.error('calculate-scores error:', err.message);
    return respond(500, { error: err.message });
  }
});
