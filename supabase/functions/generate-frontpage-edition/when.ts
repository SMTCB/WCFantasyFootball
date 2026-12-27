// Is there something to write about? Days, and whether a tournament played on them.
import type { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const PREVIEW_LOOKBACK_DAYS  = 3;

export function today(): string {
  return new Date().toISOString().split('T')[0];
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
export async function leagueShouldGenerate(sb: ReturnType<typeof createClient>, tournamentId: string, editionType: 'recap' | 'preview'): Promise<boolean> {
  if (editionType === 'recap') {
    return tournamentHasFixturesOnDate(sb, tournamentId, addDays(today(), -1));
  }
  const hasToday = await tournamentHasFixturesOnDate(sb, tournamentId, today());
  if (!hasToday) return false;
  const hadRecent = await tournamentHasFixturesInRange(sb, tournamentId, addDays(today(), -PREVIEW_LOOKBACK_DAYS), today());
  return !hadRecent;
}

export async function getCircleTournamentIds(sb: ReturnType<typeof createClient>, circleId: string): Promise<string[]> {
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
export async function circleShouldGenerate(sb: ReturnType<typeof createClient>, tournamentIds: string[], editionType: 'recap' | 'preview'): Promise<boolean> {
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
