// The totals of every team in the round of a match, and settling the round for good.
import { supabase, logError, fetchAllRows } from './db.js';
import { scorePlayer, roundReadyToFreeze } from './scoring-logic.js';
import { teamTotal } from './team-total.js';
import { afterRound } from './after-round.js';

/**
 * "Written in stone": once a round is settled (effective_xi is stored), nothing changes it, however often
 * this function is called. And only one call may settle it: when several matches end within milliseconds,
 * each call reads and writes in several steps, and one could store a total without another's match (seen
 * 2026-09-11: stored 45, right was 63). The insert is atomic, so only the first call gets the claim.
 */
async function claimRound(matchday_id, fixture_id) {
  const { data: settled } = await supabase
    .from('fantasy_points')
    .select('squad_id')
    .eq('matchday_id', matchday_id)
    .not('points_breakdown->effective_xi', 'is', null)
    .limit(1);
  if (settled?.length) {
    await logError('warning', 'Rescore of settled round blocked — matchday is frozen', { fixture_id, roundMatchdayId: matchday_id });
    return false;
  }

  const { error } = await supabase
    .from('round_freeze_locks')
    .insert({ matchday_id, locked_by_fixture_id: fixture_id });
  if (!error) return true;
  if (error.code === '23505') {
    await logError('warning', 'Round freeze already claimed by a concurrent invocation — backing off', { fixture_id, roundMatchdayId: matchday_id });
  } else {
    console.error('round_freeze_locks insert error:', JSON.stringify(error));
    await logError('error', 'round_freeze_locks insert failed', { fixture_id, roundMatchdayId: matchday_id, error });
  }
  return false; // never settle without a confirmed claim
}

/** When settling stopped before anything was stored, so the next call can try again. */
async function releaseRound(matchday_id) {
  const { error } = await supabase
    .from('round_freeze_locks')
    .delete()
    .eq('matchday_id', matchday_id);
  if (error) {
    console.error('round_freeze_locks release failed:', JSON.stringify(error));
    await logError('error', 'round_freeze_locks release failed', { matchday_id, error });
  }
}

/** Points by player for the whole round: this match, and the other ones as stored. Null if they cannot be read. */
async function pointsOfRound(matchPoints, otherFixtureIds, { POINTS, UNIVERSAL }) {
  const points = { ...matchPoints };
  if (!otherFixtureIds.length) return points;
  const stats = await fetchAllRows(() => supabase
    .from('player_match_stats')
    .select('*, players(position)')
    .in('fixture_id', otherFixtureIds));
  if (!stats) return null;
  for (const r of stats) {
    if (r.player_id in points) continue;
    // The feed writes fantasy_points: 0 on every pass and that match's own run fills it a moment later,
    // so reading it here can catch the 0 (1593-r3: 6 of the 7 matches that ended together). Count again
    // from the numbers instead.
    if (r.forza_match_id) {
      points[r.player_id] = scorePlayer({ ...r, bps: 0, bonus: 0 }, r.players?.position ?? 'MID', POINTS, UNIVERSAL);
    } else if (r.fantasy_points != null) {
      points[r.player_id] = r.fantasy_points;
    }
  }
  return points;
}

/** Minutes by player in the round. Null if they cannot be read. */
async function minutesOfRound(fixtureIds) {
  const rows = await fetchAllRows(() => supabase
    .from('player_match_stats')
    .select('player_id, minutes_played')
    .in('fixture_id', fixtureIds));
  if (!rows) return null;
  const minutes = {};
  for (const r of rows) minutes[r.player_id] = Math.max(minutes[r.player_id] ?? 0, r.minutes_played ?? 0);
  return minutes;
}

/**
 * One team per manager and league. The table can hold several rows (one per round), and counting each
 * would add a manager up twice: the row of this round, or else the newest.
 */
async function teamsOf(tournament_id, matchday_id) {
  const { data } = await supabase
    .from('squads')
    .select('id, user_id, league_id, matchday_id, players, starting_xi, captain_id, created_at, penalty_transfers, budget_remaining, round_transfers, initial_build_complete, leagues!inner(tournament_id, archived)')
    .eq('leagues.tournament_id', tournament_id)
    .eq('leagues.archived', false)
    .order('created_at', { ascending: false });
  const teams = new Map();
  for (const s of data ?? []) {
    const existing = teams.get(managerKey(s));
    if (!existing || (s.matchday_id === matchday_id && existing.matchday_id !== matchday_id)) teams.set(managerKey(s), s);
  }
  return [...teams.values()];
}

const managerKey = r => `${r.league_id}:${r.user_id}`;

/**
 * The chips played for exactly this round. The columns on the team itself are never reset, so they
 * would count again every round.
 */
async function chipsOf(matchday_id, leagueIds) {
  const played = async chip_type => {
    const { data } = await supabase
      .from('chips_used')
      .select('user_id, league_id')
      .in('league_id', leagueIds)
      .eq('chip_type', chip_type)
      .eq('matchday_id', matchday_id);
    return new Set((data ?? []).map(managerKey));
  };
  const tripleCaptain = await played('triple_captain');
  const maxCap = await played('max_cap');
  const { data: jokers } = await supabase
    .from('daily_jokers')
    .select('user_id, league_id, player_id')
    .in('league_id', leagueIds)
    .eq('matchday_id', matchday_id);
  return { tripleCaptain, maxCap, joker: Object.fromEntries((jokers ?? []).map(r => [managerKey(r), r.player_id])) };
}

/** Works out and stores everybody's total for the round of this match. Returns how many teams were written. */
export async function updateRound(fixture_id, matchPoints, tournament_id, rules) {
  const { data: fix } = await supabase
    .from('fixtures').select('round_number').eq('id', fixture_id).single();
  if (!fix?.round_number || !tournament_id) {
    await logError('warning', 'rollup skipped — fixture has no round_number (friendly/unassigned match, not a scoring error)', { fixture_id, tournament_id });
    return 0;
  }
  const matchday_id = `${tournament_id}-r${fix.round_number}`;

  const { data: fixtures } = await supabase
    .from('fixtures')
    .select('id, status, kickoff_at, forza_match_id')
    .eq('round_number', fix.round_number)
    .eq('tournament_id', tournament_id);
  const fixtureIds = (fixtures ?? []).map(f => f.id);

  // Until the round can be settled every look is a provisional one; a timed job (migration 326) asks
  // for the last one. The claim comes before any other reading, so nothing read can be out of date.
  const settled = roundReadyToFreeze(fixtures);
  if (settled && !await claimRound(matchday_id, fixture_id)) return 0;
  const giveUp = async () => {
    if (settled) await releaseRound(matchday_id);
    return 0;
  };

  const roundPoints = await pointsOfRound(matchPoints, fixtureIds.filter(id => id !== fixture_id), rules);
  if (!roundPoints) return giveUp();

  const squads = await teamsOf(tournament_id, matchday_id);
  if (!squads.length) return giveUp(); // a league may still be created for this round

  const leagueIds = [...new Set(squads.map(s => s.league_id))];
  const chips = await chipsOf(matchday_id, leagueIds);
  const { data: costRows } = await supabase
    .from('league_config')
    .select('league_id, config_value')
    .in('league_id', leagueIds)
    .eq('config_key', 'transfer_penalty');
  const transferCosts = Object.fromEntries((costRows ?? []).map(r => [r.league_id, r.config_value]));

  const { data: storedRows } = await supabase
    .from('fantasy_points')
    .select('squad_id, points_breakdown')
    .in('squad_id', squads.map(s => s.id))
    .eq('matchday_id', matchday_id);
  const storedBreakdowns = Object.fromEntries((storedRows ?? []).map(fp => [fp.squad_id, fp.points_breakdown ?? {}]));

  // The teams as they were at kick-off, renewed when a team leaves the round (migration 333).
  const { data: snapshotRows } = await supabase
    .from('squad_matchday_snapshots')
    .select('league_id, user_id, starting_xi, players, captain_id')
    .eq('matchday_id', matchday_id);
  const snapshots = Object.fromEntries((snapshotRows ?? []).map(r => [managerKey(r), r]));

  const minutes = settled ? await minutesOfRound(fixtureIds) : {};
  if (!minutes) return giveUp();

  const playerIds = [...new Set([
    ...squads.flatMap(s => s.players || []),
    ...Object.values(snapshots).flatMap(r => r.players || []),
    ...Object.values(storedBreakdowns).flatMap(bd => bd.live_players || []),
  ])];
  const positions = {};
  if (playerIds.length) {
    const { data } = await supabase
      .from('players').select('id, position').in('id', playerIds);
    for (const p of data ?? []) positions[p.id] = (p.position || 'MID').toUpperCase();
  }

  const captainsMoved = [];
  const totals = squads.map(squad => {
    const key = managerKey(squad);
    const { total, breakdown, warnings, captainMoved, effectiveCaptainId } = teamTotal({
      squad, snapshot: snapshots[key], before: storedBreakdowns[squad.id] ?? {}, matchday_id, fixture_id, settled,
      matchPoints, roundPoints, minutes, positions,
      isTripleCaptain: chips.tripleCaptain.has(key), isMaxCap: chips.maxCap.has(key), jokerPid: chips.joker[key] ?? null,
      transferCost: transferCosts[squad.league_id] ?? 4, // the same default the market shows
    });
    for (const warning of warnings) logError(...warning); // not waited for
    if (captainMoved) captainsMoved.push({ squad, effectiveCaptainId });
    return { squad_id: squad.id, matchday_id, total, points_breakdown: breakdown };
  });

  const { error } = await supabase
    .from('fantasy_points')
    .upsert(totals, { onConflict: 'squad_id,matchday_id' });
  if (error) {
    console.error('fantasy_points upsert error:', JSON.stringify(error));
    await logError('critical', 'fantasy_points upsert failed — scores not saved', { fixture_id, error });
    return giveUp();
  }

  for (const { league_id, user_id } of squads) {
    const { error: aggErr } = await supabase
      .rpc('aggregate_league_member_points', { p_league_id: league_id, p_user_id: user_id });
    if (aggErr) {
      console.error(`aggregate_league_member_points failed for ${user_id} in ${league_id}:`, JSON.stringify(aggErr));
      await logError('error', 'aggregate_league_member_points failed', { league_id, user_id, error: aggErr });
    }
  }

  if (settled) await afterRound({ fixture_id, matchday_id, squads, totals, captainsMoved });
  return squads.length;
}
