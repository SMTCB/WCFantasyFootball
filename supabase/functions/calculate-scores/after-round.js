// What follows once a round is settled: a message to who lost their captain, the league news, a copy
// of everything, and the duels with their trophies.
import { supabase, logError } from './db.js';

/**
 * All of it before the function answers: it can be stopped after that, and a settled round is never
 * looked at again. One of these failing does not stop the others.
 */
export async function afterRound({ fixture_id, matchday_id, squads, totals, captainsMoved }) {
  const tasks = {
    'captain notices': tellCaptainsMoved(captainsMoved),
    'league news': writeGazetteEntries(fixture_id, matchday_id, totals, squads),
    'round backup': writeRoundBackup(matchday_id, squads, totals),
    'duels': resolveH2HMatchday(matchday_id, squads, totals),
  };
  const results = await Promise.allSettled(Object.values(tasks));
  for (const [i, result] of results.entries()) {
    if (result.status === 'rejected') {
      await logError('error', `after settling a round: ${Object.keys(tasks)[i]} failed`, { roundMatchdayId: matchday_id, error: String(result.reason?.message ?? result.reason) });
    }
  }
}

// Tells each manager whose captain did not play where the double went. Sent once, when the round is settled.
async function tellCaptainsMoved(moved) {
  if (!moved.length) return;
  const { error } = await supabase.from('league_notifications').insert(moved.map(({ squad, effectiveCaptainId }) => ({
    league_id:         squad.league_id,
    user_id:           squad.user_id,
    notification_type: 'captain_moved',
    title:             'Your captain did not play',
    description:       effectiveCaptainId
      ? 'The double went to the best scorer in your team this round.'
      : 'Nobody in your team scored points this round, so nobody counts double.',
  })));
  if (error) throw error;
}

// ── Round backup ──────────────────────────────────────────────────────────────
// Writes a single row to round_backups the first time roundComplete fires for a
// given matchday. Contains everything needed to restore XI, bench, points, and
// leaderboard for all managers across all leagues in case of a scoring disaster.
// Non-fatal — a failure here must never block the scoring pipeline.
async function writeRoundBackup(roundMatchdayId, squads, fantasyPointsUpserts) {
  // Idempotent: skip if a backup already exists for this round
  const { data: existing } = await supabase
    .from('round_backups')
    .select('id')
    .eq('matchday_id', roundMatchdayId)
    .maybeSingle();
  if (existing?.id) return;

  // Fetch usernames so the backup is human-readable without extra joins
  const userIds = [...new Set(squads.map(s => s.user_id))];
  const { data: users } = await supabase
    .from('users').select('id, username').in('id', userIds);
  const usernameMap = Object.fromEntries((users ?? []).map(u => [u.id, u.username ?? 'unknown']));

  // Squad snapshot: XI, bench (players − starting_xi), budget, transfer counters
  const squadsSnapshot = squads.map(s => ({
    squad_id:              s.id,
    user_id:               s.user_id,
    username:              usernameMap[s.user_id] ?? 'unknown',
    league_id:             s.league_id,
    matchday_id:           s.matchday_id,
    players:               s.players              ?? [],
    starting_xi:           s.starting_xi          ?? [],
    captain_id:            s.captain_id           ?? null,
    budget_remaining:      s.budget_remaining      ?? null,
    round_transfers:       s.round_transfers       ?? {},
    penalty_transfers:     s.penalty_transfers     ?? {},
    initial_build_complete: s.initial_build_complete ?? false,
  }));

  // Fantasy points snapshot: the totals + full breakdown just written to DB
  const fpSnapshot = fantasyPointsUpserts.map(fp => ({
    squad_id:         fp.squad_id,
    matchday_id:      fp.matchday_id,
    total:            fp.total,
    points_breakdown: fp.points_breakdown ?? null,
  }));

  // League members snapshot: leaderboard totals and ranks at roundComplete
  const leagueIds = [...new Set(squads.map(s => s.league_id))];
  const { data: lmRows } = await supabase
    .from('league_members')
    .select('league_id, user_id, total_points, rank')
    .in('league_id', leagueIds);

  await supabase.from('round_backups').insert({
    matchday_id:             roundMatchdayId,
    squads_snapshot:         squadsSnapshot,
    fantasy_points_snapshot: fpSnapshot,
    league_members_snapshot: lmRows ?? [],
  });

}

async function writeGazetteEntries(fixture_id, roundMatchdayId, fantasyPointsUpserts, squads) {
  // Fetch fixture details for the headline
  const { data: fix } = await supabase
    .from('fixtures')
    .select('home_team, away_team, home_score, away_score')
    .eq('id', fixture_id)
    .single();

  // Fetch usernames for all users involved
  const userIds = [...new Set(squads.map(s => s.user_id))];
  const { data: users } = await supabase
    .from('users')
    .select('id, username')
    .in('id', userIds);
  const usernameMap = Object.fromEntries((users || []).map(u => [u.id, u.username || 'Unknown']));

  // Build squad_id → GW total map
  const gwMap = Object.fromEntries(fantasyPointsUpserts.map(fp => [fp.squad_id, fp.total ?? 0]));

  const roundNum = String(roundMatchdayId).replace(/^.*-r/, '');
  const medals = ['🥇', '🥈', '🥉'];

  // Group squads by league and write one entry per league
  const leagueMap = {};
  for (const s of squads) {
    if (!leagueMap[s.league_id]) leagueMap[s.league_id] = [];
    leagueMap[s.league_id].push(s);
  }

  for (const [leagueId, leagueSquads] of Object.entries(leagueMap)) {
    const ranked = leagueSquads
      .map(s => ({ username: usernameMap[s.user_id], pts: gwMap[s.id] ?? 0 }))
      .sort((a, b) => b.pts - a.pts);

    const fixtureLabel = fix
      ? `${fix.home_team} ${fix.home_score ?? '?'}–${fix.away_score ?? '?'} ${fix.away_team}`
      : `Round ${roundNum}`;

    const topName = ranked[0]?.username ?? '—';
    const topPts  = ranked[0]?.pts ?? 0;

    const headline = `GW ${roundNum} — Matchday complete — ${topName} leads with ${topPts} pts`;
    const bullets  = ranked.map((r, i) =>
      `${medals[i] ?? `${i + 1}.`} ${r.username}  ${r.pts} pts this GW`
    );

    // Delete any existing score entry for this matchday+league, then reinsert
    // (safe to re-run: latest fixture in round always wins)
    await supabase.from('gazette_entries')
      .delete()
      .eq('league_id', leagueId)
      .eq('entry_type', 'activity')
      .filter('full_data->>matchday_id', 'eq', roundMatchdayId);

    await supabase.from('gazette_entries').insert({
      league_id:    leagueId,
      entry_type:   'activity',
      headline,
      bullets,
      full_data:    { matchday_id: roundMatchdayId, fixture_id, scores: ranked },
      published_at: new Date().toISOString(),
    });
  }
}

// ─── H2H resolution ────────────────────────────────────────────────────────────
// Called after rollupSquads when roundComplete=true.
// For each H2H-enabled league: looks up unresolved pairings for the matchday,
// fetches each manager's fantasy_points.total, computes 5/2/0 (or configured values),
// writes back to h2h_schedule, and appends a gazette entry.

async function resolveH2HMatchday(roundMatchdayId, squads, fantasyPointsUpserts) {
  // Group squads by league
  const leagueMap = {};
  for (const s of squads) {
    if (!leagueMap[s.league_id]) leagueMap[s.league_id] = [];
    leagueMap[s.league_id].push(s);
  }

  for (const [leagueId, leagueSquads] of Object.entries(leagueMap)) {
    // Check h2h_enabled for this league
    const { data: league } = await supabase
      .from('leagues')
      .select('name, h2h_enabled, circle_id, tournament_id')
      .eq('id', leagueId)
      .single();

    if (!league?.h2h_enabled) continue;

    // leagues.tournament_id is the Forza forza_id (text) — resolve the
    // tournaments table's internal uuid PK + sport_id for trophy emission.
    const { data: tournament } = await supabase
      .from('tournaments')
      .select('id, sport_id')
      .eq('forza_id', league.tournament_id)
      .maybeSingle();

    // Load H2H scoring config (defaults: 5/2/0)
    const { data: cfgRows } = await supabase
      .from('league_config')
      .select('config_key, config_value')
      .eq('league_id', leagueId)
      .in('config_key', ['h2h_win_pts', 'h2h_draw_pts', 'h2h_loss_pts']);

    const cfg = Object.fromEntries((cfgRows || []).map(r => [r.config_key, Number(r.config_value)]));
    const winPts  = cfg.h2h_win_pts  ?? 5;
    const drawPts = cfg.h2h_draw_pts ?? 2;
    const lossPts = cfg.h2h_loss_pts ?? 0;

    // Find unresolved pairings for this matchday
    const { data: pairings } = await supabase
      .from('h2h_schedule')
      .select('id, home_user_id, away_user_id, is_bye, bye_user_id')
      .eq('league_id', leagueId)
      .eq('matchday_id', roundMatchdayId)
      .is('resolved_at', null);

    if (!pairings?.length) continue;

    // Build user_id → fantasy points map from the upserts array (already computed this run)
    const squadUserMap = Object.fromEntries(leagueSquads.map(s => [s.id, s.user_id]));
    const scoreMap = {};
    for (const fp of fantasyPointsUpserts) {
      const uid = squadUserMap[fp.squad_id];
      if (uid) scoreMap[uid] = fp.total ?? 0;
    }

    const now = new Date().toISOString();
    const gazetteLines = [];

    for (const p of pairings) {
      if (p.is_bye) {
        await supabase.from('h2h_schedule').update({
          home_h2h_pts: winPts,
          away_h2h_pts: null,
          home_score:   null,
          away_score:   null,
          resolved_at:  now,
        }).eq('id', p.id);
        gazetteLines.push({ type: 'bye', userId: p.bye_user_id, pts: winPts });
      } else {
        const homeScore = scoreMap[p.home_user_id] ?? 0;
        const awayScore = scoreMap[p.away_user_id] ?? 0;
        let homeH2h, awayH2h;
        if (homeScore > awayScore)      { homeH2h = winPts;  awayH2h = lossPts; }
        else if (homeScore < awayScore) { homeH2h = lossPts; awayH2h = winPts;  }
        else                            { homeH2h = drawPts; awayH2h = drawPts; }

        await supabase.from('h2h_schedule').update({
          home_score:   homeScore,
          away_score:   awayScore,
          home_h2h_pts: homeH2h,
          away_h2h_pts: awayH2h,
          resolved_at:  now,
        }).eq('id', p.id);
        gazetteLines.push({ type: 'match', homeUid: p.home_user_id, awayUid: p.away_user_id, homeScore, awayScore, homeH2h, awayH2h });
      }
    }

    if (gazetteLines.length) {
      await writeH2HGazette(leagueId, roundMatchdayId, gazetteLines, leagueSquads, winPts, league, tournament);
    }
  }
}

// Awards a round_win trophy to the pairing's winner (byes count as a win;
// draws are skipped — there's no winner to award). Non-fatal — award_trophy()
// itself already swallows errors, this try/catch guards the RPC call/network
// layer so a trophy failure never blocks gazette writes.
async function awardRoundWinTrophy(leagueId, winnerUid, league, tournament, roundMatchdayId, reason) {
  if (!league?.circle_id || !tournament?.id || !tournament?.sport_id) return;
  try {
    await supabase.rpc('award_trophy', {
      p_circle_id:     league.circle_id,
      p_league_id:     leagueId,
      p_user_id:       winnerUid,
      p_sport_id:      tournament.sport_id,
      p_tournament_id: tournament.id,
      p_trophy_type:   'round_win',
      p_tier:          null,
      p_meta: {
        round_key:   roundMatchdayId,
        matchday_id: roundMatchdayId,
        label:       'Matchday Win',
        reason,
        league_name: league.name,
        sport_type:  'football',
      },
    });
  } catch (e) {
    console.warn('[calculate-scores] award_trophy (round_win) failed (non-critical):', e.message);
  }
}

async function writeH2HGazette(leagueId, roundMatchdayId, gazetteLines, leagueSquads, winPts, league, tournament) {
  const userIds = [...new Set(leagueSquads.map(s => s.user_id))];
  const { data: users } = await supabase
    .from('users').select('id, username').in('id', userIds);
  const nameOf = (uid) => users?.find(u => u.id === uid)?.username ?? '?';

  const roundNum = String(roundMatchdayId).replace(/^.*-r/, '');
  const headline = `⚔️ Matchday ${roundNum} H2H Results`;

  const bullets = gazetteLines.map(line => {
    if (line.type === 'bye') {
      return `${nameOf(line.userId)} — BYE  +${line.pts}`;
    }
    const homeWon = line.homeH2h === winPts;
    const awayWon = line.awayH2h === winPts;
    const isDraw  = line.homeH2h === line.awayH2h;
    const verb = isDraw ? 'drew with' : (homeWon ? 'beat' : 'lost to');
    const winner = homeWon ? nameOf(line.homeUid) : nameOf(line.awayUid);
    const loser  = homeWon ? nameOf(line.awayUid) : nameOf(line.homeUid);
    const wScore = homeWon ? line.homeScore : line.awayScore;
    const lScore = homeWon ? line.awayScore : line.homeScore;
    if (isDraw) {
      return `${nameOf(line.homeUid)} ${wScore} pts drew ${nameOf(line.awayUid)} ${lScore} pts  +${line.homeH2h}`;
    }
    return `${winner} ${wScore} pts beat ${loser} ${lScore} pts  +${winPts}`;
  });

  for (const line of gazetteLines) {
    if (line.type === 'bye') {
      await awardRoundWinTrophy(leagueId, line.userId, league, tournament, roundMatchdayId, `Matchday ${roundNum} bye`);
      continue;
    }
    if (line.homeH2h === line.awayH2h) continue; // draw — no winner to award
    const homeWon = line.homeH2h === winPts;
    const winnerUid = homeWon ? line.homeUid : line.awayUid;
    const loserUid  = homeWon ? line.awayUid : line.homeUid;
    const wScore = homeWon ? line.homeScore : line.awayScore;
    const lScore = homeWon ? line.awayScore : line.homeScore;
    await awardRoundWinTrophy(leagueId, winnerUid, league, tournament, roundMatchdayId, `Beat ${nameOf(loserUid)} ${wScore}-${lScore} in Matchday ${roundNum}`);
  }

  // Idempotent: delete existing H2H gazette entry for this matchday, then reinsert
  await supabase.from('gazette_entries')
    .delete()
    .eq('league_id', leagueId)
    .eq('entry_type', 'activity')
    .filter('full_data->>h2h_matchday_id', 'eq', roundMatchdayId);

  await supabase.from('gazette_entries').insert({
    league_id:    leagueId,
    entry_type:   'activity',
    headline,
    bullets,
    full_data:    { h2h_matchday_id: roundMatchdayId, results: gazetteLines },
    published_at: new Date().toISOString(),
  });
}
