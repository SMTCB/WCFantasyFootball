// The round total of one team, and everything the screens need to explain it. No database here:
// everything it needs is handed in, so it can be tested directly.
import { applyAutoSubs, isValidFormation, pickValidStarters, resolveEffectiveCaptain, scoreSquadTotal } from './scoring-logic.js';

/** The given eleven, or a valid one from these players: one goalkeeper and somebody in every position. */
const validXI = (xi, players, positions) => (isValidFormation(xi, positions) ? xi : pickValidStarters(players || [], positions));

/**
 * What extra transfers cost. A number costs that for each. A list costs its first entry for the first
 * one, its second for the second, and its last for all others.
 */
export function transferPenalty(count, cost) {
  const costs = Array.isArray(cost) ? cost : [cost];
  let points = 0;
  for (let i = 0; i < count; i++) points += costs[Math.min(i, costs.length - 1)];
  return points;
}

/**
 * squad       the team as it is now
 * snapshot    the team as the database kept it at kick-off, or when it left the round
 * before      what the last look at this round stored (points_breakdown)
 * roundPoints, minutes, positions   by player id; minutes only when the round is settled
 * settled     every match is over and the numbers no longer change: substitutions, transfer costs and
 *             the final line-up are only for this moment
 * Returns { total, breakdown, warnings, captainMoved, effectiveCaptainId }.
 */
export function teamTotal({
  squad, snapshot, before, matchday_id, fixture_id, settled,
  matchPoints, roundPoints, minutes, positions,
  isTripleCaptain, isMaxCap, jokerPid, transferCost,
}) {
  const warnings = [];
  const currentXI = validXI(
    squad.starting_xi?.length > 0 ? squad.starting_xi : (squad.players || []).slice(0, 11), squad.players, positions);

  // Once the team is in a later round, the row shows the team after new transfers. Then what counts is,
  // in this order: the database's copy, what the last look at this round stored, the team as it is now.
  const movedOn = squad.matchday_id !== matchday_id;
  const captainId = (movedOn && snapshot?.captain_id) || squad.captain_id;
  let baseXI = currentXI;
  if (movedOn && snapshot?.starting_xi?.length) {
    baseXI = validXI(snapshot.starting_xi, snapshot.players || squad.players, positions);
  } else if (movedOn && before.live_xi?.length) {
    baseXI = validXI(before.live_xi, before.live_players || squad.players, positions);
  }
  let allPlayers = squad.players || [];
  if (movedOn && snapshot?.players?.length) allPlayers = snapshot.players;
  else if (movedOn && before.live_players?.length) allPlayers = before.live_players;

  // A starter who did not play is replaced only when the round is settled: before that, their match may
  // still be to come. The bench comes on in the order of the players list.
  let pitchPlayers = baseXI;
  if (settled) {
    pitchPlayers = applyAutoSubs(baseXI, allPlayers.filter(pid => !baseXI.includes(pid)), minutes, positions);
    // An invalid eleven must never be stored for good.
    if (!isValidFormation(pitchPlayers, positions)) {
      const corrected = pickValidStarters(allPlayers, positions);
      warnings.push(['warning', 'effective_xi failed formation validation — corrected before freeze', {
        fixture_id, squad_id: squad.id, matchday_id, original: pitchPlayers, corrected,
      }]);
      pitchPlayers = corrected;
    }
  }

  const { effectiveCaptainId, moved: captainMoved } = resolveEffectiveCaptain({
    captainId, pitchPlayers, roundPoints, isMaxCap,
  });
  if (captainMoved) {
    warnings.push(['warning', 'Captain not in XI; bonus moved to highest positive starter (if any)', {
      fixture_id, squad_id: squad.id, captain_id: captainId, effective_captain_id: effectiveCaptainId,
    }]);
  }

  const { total: played, nanPlayers } = scoreSquadTotal({
    pitchPlayers, roundPoints, effectiveCaptainId, isTripleCaptain, jokerPid,
  });
  for (const pid of nanPlayers) warnings.push(['error', 'NaN in points lookup', { fixture_id, player_id: pid }]);

  // Only when settled, so it is taken off once. The total can go below zero: that is intended.
  const penalty = settled ? transferPenalty((squad.penalty_transfers ?? {})[matchday_id] ?? 0, transferCost) : 0;
  const total = Math.round(played) - penalty;

  const breakdown = {
    ...before,
    // Two decimals, not whole numbers: rounding each match on its own would no longer add up to the total.
    fixtures: {
      ...(before.fixtures ?? {}),
      [fixture_id]: Math.round(pitchPlayers.reduce((sum, pid) => sum + (matchPoints[pid] ?? 0), 0) * 100) / 100,
    },
    player_count: pitchPlayers.length,
  };
  // The team of this round, renewed until it moves on. A team that left before the first look has only the one it has now.
  if (!movedOn || !before.live_xi?.length) {
    if (movedOn) console.warn(`[calculate-scores] squad ${squad.id} has no live_xi snapshot for round ${matchday_id} (squad is at ${squad.matchday_id}) — scoring with current XI as approximation`);
    breakdown.live_xi      = currentXI;
    breakdown.live_players = squad.players || [];
  }
  if (penalty > 0) breakdown.transfer_penalty_deduction = penalty;

  // Written on every look: the chip columns of the squad may already hold the chip for the next round.
  breakdown.is_triple_captain = isTripleCaptain;
  breakdown.is_max_cap = isMaxCap;
  if (jokerPid) breakdown.joker_player_id = jokerPid;
  else delete breakdown.joker_player_id;

  // The recap shows who really scored, and why that differs from what the manager chose.
  if (settled) {
    breakdown.base_xi = baseXI;
    breakdown.base_captain_id = captainId;
    breakdown.effective_xi = pitchPlayers;
    breakdown.bench_players = allPlayers.filter(pid => !pitchPlayers.includes(pid));
    breakdown.effective_captain_id = effectiveCaptainId;
    const autoSubs = baseXI.flatMap((out, i) => (pitchPlayers[i] !== out ? [{ out, in: pitchPlayers[i] }] : []));
    if (autoSubs.length) breakdown.auto_subs = autoSubs;
    else delete breakdown.auto_subs;
    if (effectiveCaptainId !== captainId) breakdown.captain_reassigned = true;
    else delete breakdown.captain_reassigned;
  }

  return { total, breakdown, warnings, captainMoved, effectiveCaptainId };
}
