// Runs every Grand Slam and Masters 1000 of tennis from the draw to the champion, three times a day:
//   - the draw is out: put its players in and open the squads (up to four days before the start)
//   - the first match starts: close the squads
//   - results: who won how many rounds, and who is out
//   - eight are left: open the captain window
//   - there is a champion: score the tournament, which also closes it
// The app admin can run it for one tournament with a button (body: { tournament_id }).
//
// The provider allows 50 calls a day; one run makes one call for each tournament that is on.
// The ATP Finals are not a knockout from the start: see score-atp-finals.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireServiceRoleOrAdmin } from '../_shared/auth.ts';
import { logError } from '../_shared/log.ts';
import { enoughToPick, keepSeeds, lastEight, missingSeeds, playersIn, standings } from './draw.js';

const NAME = 'sync-tennis-results';
const HOST = 'tennis-api-atp-wta-itf.p.rapidapi.com';
const DAY = 24 * 60 * 60 * 1000;
const OPENS_BEFORE = 4 * DAY;
const CAPTAIN_WINDOW = 2 * DAY;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

/** Puts a line on the app admin's home page. */
const tellAdmin = (message: string, tournament: string) => logError(NAME, 'warning', message, { tell_admin: true, tournament });

async function ask(path: string) {
  const key = Deno.env.get('RAPIDAPI_TENNIS_KEY');
  if (!key) throw new Error('RAPIDAPI_TENNIS_KEY is not set');
  const answer = await fetch(`https://${HOST}/tennis/v2/atp/${path}?pageSize=300`, { headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': HOST } });
  if (!answer.ok) throw new Error(`The tennis feed answered ${answer.status}`);
  const { data } = await answer.json();
  const matches = data?.singles ?? data; // results come as { singles: [...] }, a draw as a plain list
  return Array.isArray(matches) ? matches : [];
}

async function run(supabase, t) {
  const must = async query => {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data;
  };
  const rpc = (name: string, more = {}) => must(supabase.rpc(name, { p_tournament_id: t.id, ...more }));
  const start = new Date(t.start_date).getTime();
  const lockAt = t.roster_lock_at ? new Date(t.roster_lock_at).getTime() : start;
  const done: Record<string, unknown> = { tournament: t.name };

  if (!t.external_id) {
    await tellAdmin(`${t.name} starts on ${t.start_date}, but it is not linked to the results feed`, t.id);
    return { ...done, skipped: 'NOT_LINKED' };
  }

  const stored = () => must(supabase.from('tennis_tournament_players')
    .select('id, external_player_id, seed, rounds_won, eliminated, round_reached').eq('tournament_id', t.id));

  if (t.status === 'upcoming' || t.status === 'roster_open') {
    const draw = keepSeeds(playersIn(await ask(`fixtures/tournament/${t.external_id}`), t.draw_size), await stored(), t.draw_size);
    done.players = draw.length;
    if (draw.length) await rpc('admin_seed_tournament_players', { p_players: draw });
    if (t.status === 'upcoming') {
      if (!enoughToPick(draw)) {
        if (start - Date.now() < DAY) await tellAdmin(`The draw of ${t.name} is not complete, so nobody can pick a squad yet`, t.id);
        return { ...done, skipped: 'DRAW_NOT_COMPLETE' };
      }
      await rpc('admin_open_tournament', { p_roster_lock_at: new Date(lockAt).toISOString() });
      done.squads = 'open';
      const missing = missingSeeds(draw, t.draw_size);
      if (missing.length) await tellAdmin(`Nobody in the draw of ${t.name} has seed ${missing.join(', ')}. Without a seed a player is in tier 4`, t.id);
    }
    if (Date.now() < lockAt) return done;
    await rpc('admin_start_tournament');
    done.squads = 'closed';
    t.status = 'in_progress';
  }

  const matches = await ask(`tournament/results/${t.external_id}`);
  const results = standings(matches, t.draw_size);
  done.matches = matches.length;
  if (!results.size) {
    if (Date.now() - start > 2 * DAY) await tellAdmin(`${t.name} started on ${t.start_date}, but no results have come in`, t.id);
    return done;
  }

  let players = await stored();
  const known = new Set(players.map(p => p.external_player_id));
  const late = playersIn(matches, t.draw_size).filter(p => !known.has(p.external_player_id));
  if (late.length) {
    await rpc('admin_seed_tournament_players', { p_players: late });
    players = await stored();
  }

  const champion = [...results.values()].some(r => r.round_reached === 'champion');
  const eightLeft = lastEight(results);
  // Everybody who got to the same point is written in one go.
  const changes = new Map<string, string[]>();
  for (const p of players) {
    // By then, whoever is in no match at all withdrew before the start.
    const now = results.get(p.external_player_id) ?? (champion || eightLeft ? { rounds_won: 0, eliminated: true, round_reached: null } : null);
    if (!now || (now.rounds_won === p.rounds_won && now.eliminated === p.eliminated && now.round_reached === p.round_reached)) continue;
    // The admin can be ahead of the feed: who was taken out stays out.
    if (p.eliminated && !now.eliminated && now.round_reached !== 'champion') continue;
    const key = JSON.stringify(now);
    changes.set(key, [...(changes.get(key) ?? []), p.id]);
  }
  for (const [now, ids] of changes) await must(supabase.from('tennis_tournament_players').update(JSON.parse(now)).in('id', ids));
  done.changed = [...changes.values()].flat().length;

  if (champion) {
    // The library does not pass a key of the newer kind on to another function by itself.
    const { data, error } = await supabase.functions.invoke('score-tennis-tournament', {
      body: { tournament_id: t.id }, headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    });
    if (error) throw new Error(`Scoring failed: ${error.message}`);
    done.scored = data?.scored ?? 0;
  } else if (eightLeft && t.status === 'in_progress') {
    await rpc('admin_open_qf_window', { p_opens_at: new Date().toISOString(), p_closes_at: new Date(Date.now() + CAPTAIN_WINDOW).toISOString() });
    done.captains = 'open';
  }
  return done;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const refused = await requireServiceRoleOrAdmin(req, async (userClient, userId) => {
    const { data } = await userClient.from('users').select('is_admin').eq('id', userId).maybeSingle();
    return data?.is_admin === true;
  });
  if (refused) return refused;

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { tournament_id } = await req.json().catch(() => ({}));
    let wanted = supabase.from('tennis_tournaments')
      .select('id, name, external_id, draw_size, status, start_date, roster_lock_at')
      .in('tournament_type', ['grand_slam', 'masters_1000']).neq('status', 'completed');
    if (tournament_id) wanted = wanted.eq('id', tournament_id);
    else wanted = wanted.lte('start_date', new Date(Date.now() + OPENS_BEFORE).toISOString().slice(0, 10));
    const { data: tournaments, error } = await wanted.order('start_date');
    if (error) throw new Error(error.message);

    const results = [];
    let failed = 0;
    for (const t of tournaments) {
      try {
        results.push(await run(supabase, t));
      } catch (err) {
        failed++;
        await logError(NAME, 'error', `${t.name}: ${err.message}`, { tournament: t.id });
        results.push({ tournament: t.name, error: err.message });
      }
    }
    return reply({ ok: failed === 0, results });
  } catch (err) {
    await logError(NAME, 'error', String(err));
    return reply({ error: 'INTERNAL_ERROR' }, 500);
  }
});
