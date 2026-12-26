// Edge Function: sync-players
// Fetches teams from fixtures table, then fetches each team's squad from Forza
// and upserts into teams (global) and players (per-tournament) tables.
//
// POST body: { forza_id: string }   — Forza tournament ID, e.g. '426' or '429'
// Returns:   { ok: true, teams_upserted: N, players_upserted: N }
//
// NOTE: Forza's /v1/tournaments/:id/teams endpoint is CloudFront-blocked from
// direct access, so teams are derived from fixtures table instead. Run
// sync-fixtures first to ensure fixture rows exist for the tournament.
//
// DOES NOT run unless tournaments.sync_enabled = true for this forza_id.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logError } from '../_shared/log.ts';
import { requireServiceRole } from '../_shared/auth.ts';
import { forzaFetch as forza, POSITION_MAP } from '../_shared/providers/forza.ts';
import { relevantFixtures } from './team-filter.js';

const FN      = 'sync-players';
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

// Skip placeholder fixture entries (e.g. '1E', 'W101', '3A/3B/3C/3D/3F')
function isRealTeam(name) {
  if (!name || name.length <= 2) return false;
  // Slash-joined placeholders list only short digit-led group codes (e.g. '3A/3B/3C').
  // A real club name can also contain '/' (e.g. 'FK Bodø/Glimt') — only reject when
  // every segment looks like a group code, not just because a slash is present.
  if (name.includes('/') && name.split('/').every(p => /^\d/.test(p.trim()))) return false;
  if (name.startsWith('W') && /^\d/.test(name.slice(1))) return false;
  if (name.startsWith('RU')) return false;
  if (/^\d/.test(name)) return false;
  return true;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return respond(405, { error: 'POST required' });
  const authErr = await requireServiceRole(req);
  if (authErr) return authErr;

  let forza_id;
  try { ({ forza_id } = await req.json()); }
  catch { return respond(400, { error: 'Invalid JSON body' }); }
  if (!forza_id) return respond(400, { error: 'forza_id required' });

  // ── 1. Check tournament exists and sync is enabled ─────────────────────────
  const { data: tournament } = await supabase
    .from('tournaments')
    .select('forza_id, name, sync_enabled, starts_at, provider_tournament_id')
    .eq('forza_id', forza_id)
    .single();

  if (!tournament) return respond(404, { error: `Tournament ${forza_id} not found` });
  if (!tournament.sync_enabled) {
    return respond(403, { error: `sync_enabled = false for tournament ${forza_id}` });
  }

  // Once the next season is here (sync-fixtures makes it), last season's squads stay as they were.
  const { data: later, error: laterErr } = await supabase
    .from('tournaments').select('forza_id')
    .eq('provider_tournament_id', tournament.provider_tournament_id ?? forza_id)
    .neq('forza_id', forza_id)
    .gt('starts_at', tournament.starts_at ?? '1900-01-01')
    .limit(1);
  if (laterErr) return respond(500, { error: `seasons query: ${laterErr.message}` });
  if (later.length) return respond(200, { ok: true, skipped: `season ${later[0].forza_id} has begun` });

  try {
    // ── 2. Extract unique real teams from fixtures ──────────────────────────
    // Forza's /v1/tournaments/:id/teams endpoint is blocked by CloudFront from
    // outside Supabase IPs, so we derive teams from fixture data instead.
    const { data: fixtures, error: fErr } = await supabase
      .from('fixtures')
      .select('home_team_forza_id, away_team_forza_id, home_team, away_team, round_number')
      .eq('tournament_id', forza_id);

    if (fErr) return respond(500, { error: `fixtures query: ${fErr.message}` });

    const relevant = relevantFixtures(fixtures);

    const teamMap = {};
    for (const f of relevant) {
      if (f.home_team_forza_id && isRealTeam(f.home_team))
        teamMap[f.home_team_forza_id] = f.home_team;
      if (f.away_team_forza_id && isRealTeam(f.away_team))
        teamMap[f.away_team_forza_id] = f.away_team;
    }

    const teamEntries = Object.entries(teamMap);
    if (!teamEntries.length) {
      return respond(200, {
        ok: true, teams_upserted: 0, players_upserted: 0,
        note: 'No fixtures found — run sync-fixtures first',
      });
    }

    // ── 3. Upsert teams (global — one row per team across all tournaments) ──
    // Teams are shared across tournaments (e.g. Arsenal in EPL + Champions League).
    // Unique constraint is on forza_team_id only. tournament_id records which
    // tournament most recently synced this team.
    const teamRows = teamEntries.map(([teamId, teamName]) => ({
      forza_team_id: String(teamId),
      name:          teamName,
      tournament_id: forza_id,
    }));

    const { error: teamErr } = await supabase
      .from('teams')
      .upsert(teamRows, { onConflict: 'forza_team_id' });

    if (teamErr) {
      console.error('teams upsert error:', JSON.stringify(teamErr));
    }

    // ── 4. Fetch each team's squad and upsert players (per-tournament) ──────
    // Players are scoped per-tournament: same player can have different fantasy
    // contexts (e.g. Mbappe for PSG in Ligue 1, for France in WC2026).
    // ID format: 'fp-{forza_player_id}-{tournament_id}'
    const BATCH = 5;
    let totalPlayers = 0;
    const errors = [];
    const activeForzaPlayerIds = new Set();
    const teamsWithSquad = new Set();

    for (let i = 0; i < teamEntries.length; i += BATCH) {
      const batch = teamEntries.slice(i, i + BATCH);

      await Promise.all(batch.map(async ([teamId, teamName]) => {
        try {
          const data = await forza(`/v1/teams/${teamId}/squad`);
          const squad = data?.players ?? data?.squad ?? [];
          if (!squad.length) return;
          teamsWithSquad.add(String(teamId));

          const playerRows = squad.map(p => {
            const name = p.nickname
              ? p.nickname
              : [p.first_name, p.last_name].filter(Boolean).join(' ');
            activeForzaPlayerIds.add(String(p.id));
            return {
              id:              `fp-${p.id}-${forza_id}`,
              name,
              position:        POSITION_MAP[p.position] ?? 'MID',
              nationality:     p.region?.name ?? null,
              club:            teamName,
              forza_player_id: String(p.id),
              forza_team_id:   String(teamId),
              tournament_id:   forza_id,
              birthdate:       p.birthdate ?? null,
              height:          p.height ?? null,
              is_active:       true,
              // price intentionally omitted — preserve existing valuations on conflict.
            };
          });

          const { error: pErr } = await supabase
            .from('players')
            .upsert(playerRows, { onConflict: 'forza_player_id,tournament_id' });

          if (pErr) {
            console.error(`players upsert for team ${teamName}:`, JSON.stringify(pErr));
            errors.push(`${teamName}: ${pErr.message}`);
          } else {
            totalPlayers += playerRows.length;
          }
        } catch (e) {
          console.error(`Failed to fetch squad for team ${teamId} (${teamName}):`, e.message);
          errors.push(`${teamName}: ${e.message}`);
        }
      }));
    }

    // ── 5. Soft-delete players no longer in Forza's squad lists ──────────────
    // A club whose list did not arrive keeps its players: one failed call must not
    // take the whole club off the market.
    let deactivated = 0;
    if (totalPlayers > 0 && activeForzaPlayerIds.size > 0) {
      const teamsWithoutSquad = new Set(Object.keys(teamMap).filter(id => !teamsWithSquad.has(id)));
      const dbPlayers = [];
      for (let from = 0; ; from += 1000) { // the database gives a thousand rows at a time
        const { data: page, error } = await supabase
          .from('players')
          .select('forza_player_id, forza_team_id')
          .eq('tournament_id', forza_id)
          .eq('is_active', true)
          .order('id')
          .range(from, from + 999);
        if (error) throw new Error(`players query: ${error.message}`);
        dbPlayers.push(...page);
        if (page.length < 1000) break;
      }

      const toDeactivate = dbPlayers
        .filter(p => !activeForzaPlayerIds.has(p.forza_player_id) && !teamsWithoutSquad.has(p.forza_team_id))
        .map(p => p.forza_player_id);

      if (toDeactivate.length > 0) {
        const { error: deactErr } = await supabase
          .from('players')
          .update({ is_active: false })
          .eq('tournament_id', forza_id)
          .in('forza_player_id', toDeactivate);

        if (deactErr) {
          console.error('soft-delete error:', JSON.stringify(deactErr));
        } else {
          deactivated = toDeactivate.length;
        }
      }
    } else if (totalPlayers === 0) {
      // #13: a previously-populated tournament yielding 0 players is almost certainly a
      // Forza outage/partial response — surface it rather than reporting healthy.
      const { count: existing } = await supabase
        .from('players').select('id', { count: 'exact', head: true }).eq('tournament_id', forza_id);
      if ((existing ?? 0) > 0) {
        await logError(FN, 'warning',
          `Forza returned 0 players for tournament ${forza_id} but ${existing} players exist — possible API outage`,
          { forza_id, existing, team_errors: errors });
      }
    }

    return respond(200, {
      ok:               true,
      teams_upserted:   teamEntries.length,
      players_upserted: totalPlayers,
      players_deactivated: deactivated,
      errors:           errors.length ? errors : undefined,
    });

  } catch (err) {
    await logError(FN, 'error', err.message, { stack: err.stack });
    return respond(500, { error: err.message });
  }
});
