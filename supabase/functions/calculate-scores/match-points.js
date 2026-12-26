// The points of every player in one match, and why. Stored in player_match_stats.
import { supabase, logError } from './db.js';
import { scorePlayer, buildBreakdown, STANDARD_POINTS, STANDARD_UNIVERSAL } from './scoring-logic.js';

/** The rules of a tournament, by position. The standard rules where it has none. */
export async function loadScoringRules(tournament_id) {
  const { data: rows, error } = await supabase
    .from('scoring_rules')
    .select('position, rules')
    .eq('tournament_id', tournament_id);

  if (error || !rows?.length) {
    console.warn(`[calculate-scores] No scoring_rules for tournament ${tournament_id} (${error?.message ?? 'none stored'}): using the standard rules`);
    return { POINTS: STANDARD_POINTS, UNIVERSAL: STANDARD_UNIVERSAL };
  }

  const POINTS    = { ...STANDARD_POINTS };
  let   UNIVERSAL = { ...STANDARD_UNIVERSAL };

  for (const row of rows) {
    if (row.position === 'UNIVERSAL') {
      UNIVERSAL = { ...STANDARD_UNIVERSAL, ...row.rules };
    } else if (['GK', 'DEF', 'MID', 'FWD'].includes(row.position)) {
      POINTS[row.position] = { ...STANDARD_POINTS[row.position], ...row.rules };
    }
  }

  return { POINTS, UNIVERSAL };
}

/**
 * From the numbers the feed (ingest-match-events) stored for this match: rows with a forza_match_id.
 * Returns { player id: points }, or null when the feed has none.
 */
export async function pointsFromFeed(fixture_id, { POINTS, UNIVERSAL }) {
  const { data: rows } = await supabase
    .from('player_match_stats')
    .select('*')
    .eq('fixture_id', fixture_id)
    .not('forza_match_id', 'is', null);
  if (!rows?.length) return null;

  const { data: playerRows } = await supabase
    .from('players')
    .select('id, position')
    .in('id', rows.map(r => r.player_id));
  const positionMap = Object.fromEntries((playerRows ?? []).map(p => [p.id, p.position]));

  const points = {};
  const upserts = rows.map(r => {
    const position = positionMap[r.player_id] ?? 'MID';
    // Every point comes directly from a stat: there is no BPS bonus.
    const stats = { ...r, bps: 0, bonus: 0 };
    points[r.player_id] = scorePlayer(stats, position, POINTS, UNIVERSAL);
    return {
      id:             r.id,
      fixture_id:     r.fixture_id,
      player_id:      r.player_id,
      bps_score:      0,
      bonus_points:   0,
      fantasy_points: points[r.player_id],
      breakdown:      buildBreakdown(stats, position, POINTS, UNIVERSAL),
      updated_at:     new Date().toISOString(),
    };
  });

  const { error } = await supabase
    .from('player_match_stats')
    .upsert(upserts, { onConflict: 'fixture_id,player_id' });
  if (error) {
    console.error('player_match_stats scoring upsert:', JSON.stringify(error));
    await logError('error', 'player_match_stats upsert failed', { fixture_id, error });
  }
  return points;
}

/**
 * Without numbers from the feed (made-up or manual matches): added up from the goals, cards and
 * substitutions in match_events. Returns { player id: points }, or null when there are no events.
 */
export async function pointsFromEvents(fixture_id, { POINTS, UNIVERSAL }) {
  const { data: events } = await supabase
    .from('match_events')
    .select('player_id, type, minute, team')
    .eq('fixture_id', fixture_id);
  if (!events?.length) return null;

  const statsMap     = {};
  const goalsPerTeam = {};

  for (const ev of events) {
    if (!ev.player_id) continue;
    if (!statsMap[ev.player_id]) {
      statsMap[ev.player_id] = {
        minutes_played: 0,   // an event alone does not mean 90 minutes
        goals: 0, assists: 0, own_goals: 0,
        yellow_cards: 0, red_cards: 0,
        penalty_saved: 0, penalty_missed: 0,
      };
    }
    const s = statsMap[ev.player_id];

    switch (ev.type) {
      case 'goal':           s.goals++;          goalsPerTeam[ev.team] = (goalsPerTeam[ev.team] || 0) + 1; break;
      case 'assist':         s.assists++;        break;
      case 'own_goal':       s.own_goals++;      goalsPerTeam[ev.team] = (goalsPerTeam[ev.team] || 0) + 1; break;
      case 'yellow':         s.yellow_cards++;   break;
      case 'red':            s.red_cards++;      break;
      case 'penalty_saved':  s.penalty_saved++;  break;
      case 'penalty_missed': s.penalty_missed++; break;
      case 'sub_off':
      case 'sub':            s.minutes_played = parseInt(ev.minute) || s.minutes_played; break;
    }
  }

  const { data: playerRows } = await supabase
    .from('players')
    .select('id, position, club')
    .in('id', Object.keys(statsMap));
  const playerMap    = Object.fromEntries((playerRows ?? []).map(p => [p.id, p]));
  const clubsInMatch = [...new Set((playerRows ?? []).map(p => p.club))];

  const points = {};
  const upserts = Object.entries(statsMap).map(([player_id, stats]) => {
    const { club, position } = playerMap[player_id] ?? {};
    // Goals conceded = goals by all other clubs in the match, for the whole match. The feed counts only
    // while the player was on the pitch, but events alone do not say who started, so no guessing here.
    stats.goals_conceded = clubsInMatch
      .filter(c => c !== club)
      .reduce((sum, c) => sum + (goalsPerTeam[c] || 0), 0);
    stats.clean_sheet = stats.goals_conceded === 0; // scorePlayer checks the minutes
    points[player_id] = scorePlayer(stats, position || 'MID', POINTS, UNIVERSAL);
    return {
      fixture_id,
      player_id,
      ...stats,
      bps_score:      0,
      bonus_points:   0,
      fantasy_points: points[player_id],
      breakdown:      buildBreakdown(stats, position || 'MID', POINTS, UNIVERSAL),
      updated_at:     new Date().toISOString(),
    };
  });

  await supabase
    .from('player_match_stats')
    .upsert(upserts, { onConflict: 'fixture_id,player_id' });
  return points;
}
