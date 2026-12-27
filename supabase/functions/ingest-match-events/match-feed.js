// What the feed says about one match, as rows for our tables. Only reads what it is given.

// 2.5.c: parse added-time minutes e.g. "45+2" → 47, "90+3" → 93
export function parseMinute(s) {
  if (s == null) return 0;
  const str = String(s);
  const plusIdx = str.indexOf('+');
  if (plusIdx === -1) return parseInt(str) || 0;
  const base  = parseInt(str.slice(0, plusIdx))  || 0;
  const extra = parseInt(str.slice(plusIdx + 1)) || 0;
  return base + extra;
}

// Derive match duration from period events. Returns 90 for normal time, 120 for
// ET. Shootout periods are excluded — their minutes don't reflect field time.
// Capped at 120 to guard against stray data.
export function getMatchDurationMinutes(periodsData) {
  if (!periodsData?.periods) return 90;
  let maxMin = 90;
  for (const period of periodsData.periods) {
    const pName = String(period.name ?? '').toLowerCase();
    const pType = String(period.type ?? period.period_type ?? '').toLowerCase();
    if (pName.includes('penalt') || pType.includes('penalt')) continue; // shootout — skip
    for (const ev of period.events ?? []) {
      const min = parseMinute(ev.match_minute ?? '');
      if (min > maxMin) maxMin = min;
    }
  }
  return Math.min(120, maxMin);
}

// ── Build a flat player stats map from E10 player_statistics ─────────────────
// E10 shape: { player_statistics: { goals: [{player_id, team_id, value, rank}…], … } }
// Returns: { [forza_player_id]: { goals, assists, minutes_played, … } }
export function flattenPlayerStats(raw) {
  const map = {};
  if (!raw?.player_statistics) return map;

  for (const [stat, entries] of Object.entries(raw.player_statistics)) {
    for (const entry of entries) {
      const pid = String(entry.player_id);
      if (!map[pid]) map[pid] = { forza_player_id: pid, forza_team_id: String(entry.team_id) };
      map[pid][stat] = entry.value;
    }
  }
  return map;
}

// ── Extract event-feed rows from E9 periods ───────────────────────────────────
// Returns: {
//   redCards:                Set<forza_player_id>,
//   penaltyMissed:           Set<forza_player_id>,
//   penaltyMissedByTeamSide: { 'home'|'away': count },   ← used to credit opposing GK
//   penaltyScoredMap:        { [forza_player_id]: count },
//   activityEvents:          [],
//   concededEvents:          [{ team: forza_team_id, minute }],  // Scoring v3 Phase 3: one per in-match goal (incl. penalties/own goals), team = the side that conceded it
//   // Penalty shootout — routed here when period.name/type contains 'penalt':
//   shootoutScoredMap:       { [forza_player_id]: count },  // +1 pt each
//   shootoutMissed:          Set<forza_player_id>,          // -1 pt each
//   shootoutSavedByTeamSide: { 'home'|'away': count },     // opposing GK +0.5 pt each
//   hasShootout:             boolean,
// }
export function processPeriodsData(periodsData, homeTeamForzaId, awayTeamForzaId) {
  const result = {
    redCards:                new Set(),
    yellowCounts:            {},
    penaltyMissed:           new Set(),
    penaltyMissedByTeamSide: {},
    penaltyScoredMap:        {},
    goalsMap:                {},
    assistsMap:              {},
    activityEvents:          [],
    concededEvents:          [],
    // Shootout tracking
    shootoutScoredMap:       {},
    shootoutMissed:          new Set(),
    shootoutSavedByTeamSide: {},
    hasShootout:             false,
  };

  if (!periodsData?.periods) return result;

  for (const period of periodsData.periods) {
    // Detect penalty-shootout period by name or type field.
    // Forza uses various naming: "Penalty Shootout", "penalties", period.type="penalties", etc.
    // Numeric period.id=5 is also a common convention.
    const pName = String(period.name ?? '').toLowerCase();
    const pType = String(period.type ?? period.period_type ?? '').toLowerCase();
    const isShootout = pName.includes('penalt') || pType.includes('penalt') ||
                       (typeof period.id === 'number' && period.id === 5);

    if (isShootout) {
      result.hasShootout = true;
      console.log(`[ingest-match-events] Shootout period detected: name="${period.name}" type="${period.type}" id=${period.id}`);
    }

    for (const ev of period.events ?? []) {
      const playerForzaId = ev.player?.id ? String(ev.player.id) : null;

      if (isShootout) {
        // Forza emits shootout kicks as a single unified event type — not 'goal'/'missed_penalty'
        // like in-game penalties. Shape: { type: 'penalty_shootout_shot', player, scored, team_side }.
        if (ev.type === 'penalty_shootout_shot' && playerForzaId) {
          if (ev.scored === true) {
            result.shootoutScoredMap[playerForzaId] = (result.shootoutScoredMap[playerForzaId] ?? 0) + 1;
          } else if (ev.scored === false) {
            // Shootout miss — player gets -1 pt; opposing GK gets +0.5 pt.
            // Forza doesn't distinguish save vs off-target on this endpoint, so every miss
            // is credited to the opposing GK as a save (per product decision 2026-06-30).
            result.shootoutMissed.add(playerForzaId);
            if (ev.team_side) {
              result.shootoutSavedByTeamSide[ev.team_side] =
                (result.shootoutSavedByTeamSide[ev.team_side] ?? 0) + 1;
            }
          }
        }
        // Shootout events not pushed to activityEvents (not shown on Live screen)
        continue;
      }

      // ── Regular period event handling ─────────────────────────────────────────

      // Any red-flavoured detail counts (e.g. 'red', 'yellow_red'); a second yellow is a
      // dismissal too and is handled after the loop via yellowCounts.
      if (ev.type === 'card' && /red/i.test(String(ev.detail ?? '')) && playerForzaId) {
        if (!result.redCards.has(playerForzaId)) {
          result.activityEvents.push({
            type: 'red', player_forza_id: playerForzaId,
            team_side: ev.team_side, minute: String(ev.match_minute ?? '?'),
          });
        }
        result.redCards.add(playerForzaId);
      }

      if (ev.type === 'missed_penalty' || (ev.type === 'missed_goal' && ev.detail === 'penalty')) {
        if (playerForzaId) result.penaltyMissed.add(playerForzaId);
        if (ev.team_side) {
          result.penaltyMissedByTeamSide[ev.team_side] =
            (result.penaltyMissedByTeamSide[ev.team_side] ?? 0) + 1;
        }
        result.activityEvents.push({
          type: 'penalty_missed', player_forza_id: playerForzaId,
          team_side: ev.team_side, minute: String(ev.match_minute ?? '?'),
        });
      }

      if (ev.type === 'goal') {
        const isPenalty = ev.detail === 'penalty';
        const isOwnGoal = ev.detail === 'own_goal';

        if (isPenalty && playerForzaId) {
          result.penaltyScoredMap[playerForzaId] = (result.penaltyScoredMap[playerForzaId] ?? 0) + 1;
        }

        // Penalty conversions score via penalty_scored (flat +3), never also the
        // position's per-goal rate — see scorePlayer(). Excluding them here is what
        // prevents the double-count.
        if (!isOwnGoal && !isPenalty && playerForzaId) {
          result.goalsMap[playerForzaId] = (result.goalsMap[playerForzaId] ?? 0) + 1;
        }
        const assistForzaId = ev.assisting_player?.id ? String(ev.assisting_player.id) : null;
        if (!isOwnGoal && assistForzaId) {
          result.assistsMap[assistForzaId] = (result.assistsMap[assistForzaId] ?? 0) + 1;
        }

        // Scoring v3 Phase 3: which side conceded this goal, for on-pitch-interval
        // cross-referencing. A regular goal concedes against the opponent; an own
        // goal concedes against the scorer's own team_side (see own-goal convention
        // in docs/api/FORZA_API_KNOWLEDGE.md).
        const concedingTeamId = isOwnGoal
          ? (ev.team_side === 'home' ? homeTeamForzaId : ev.team_side === 'away' ? awayTeamForzaId : null)
          : (ev.team_side === 'home' ? awayTeamForzaId : ev.team_side === 'away' ? homeTeamForzaId : null);
        if (concedingTeamId) {
          result.concededEvents.push({ team: concedingTeamId, minute: parseMinute(ev.match_minute ?? '?') });
        }

        result.activityEvents.push({
          type: 'goal',
          player_forza_id: playerForzaId,
          assisting_forza_id: ev.assisting_player?.id ? String(ev.assisting_player.id) : null,
          is_penalty: isPenalty,
          team_side: ev.team_side,
          minute: String(ev.match_minute ?? '?'),
          score: ev.score,
        });
      }

      if (ev.type === 'card' && ev.detail === 'yellow') {
        if (playerForzaId) {
          result.yellowCounts[playerForzaId] = (result.yellowCounts[playerForzaId] ?? 0) + 1;
          // Second yellow = sent off: red -3 regardless of how Forza labels the event.
          if (result.yellowCounts[playerForzaId] >= 2 && !result.redCards.has(playerForzaId)) {
            result.redCards.add(playerForzaId);
            result.activityEvents.push({
              type: 'red', player_forza_id: playerForzaId,
              team_side: ev.team_side, minute: String(ev.match_minute ?? '?'),
            });
          }
        }
        result.activityEvents.push({
          type: 'yellow', player_forza_id: playerForzaId,
          team_side: ev.team_side, minute: String(ev.match_minute ?? '?'),
        });
      }

      if (ev.type === 'substitution') {
        result.activityEvents.push({
          type: 'sub',
          player_forza_id: ev.player_out?.id ? String(ev.player_out.id) : null,
          player_in_forza_id: ev.player_in?.id ? String(ev.player_in.id) : null,
          team_side: ev.team_side,
          minute: String(ev.match_minute ?? '?'),
        });
      }
    }
  }

  return result;
}

// ── Scoring v3 Phase 3: on-pitch intervals for goals-conceded cross-referencing ─
// For each player, [start, end] = the match minutes they were actually on the
// pitch. end = matchDurationMinutes unless the player was substituted off — with
// one exception: a red-carded player's interval is NOT shortened by a card, since
// the team plays a man down (and stays exposed to conceded goals) for whatever's
// left of the match regardless of when the dismissal happened. A player who never
// appears in lineups/subs has no interval (didn't play).
export function buildOnPitchIntervals(lineupsData, subEvents, redCards, matchDurationMinutes) {
  const intervals = {}; // forza_player_id -> { start, end }

  if (lineupsData?.lineups) {
    for (const side of ['home', 'away']) {
      const lineup = lineupsData.lineups[side];
      if (!lineup) continue;
      for (const p of (lineup.pitch_players ?? [])) {
        if (!p.player_id) continue;
        intervals[String(p.player_id)] = { start: 0, end: matchDurationMinutes };
      }
    }
  }

  for (const ev of subEvents) {
    if (ev.type !== 'sub') continue;
    const minInt = parseMinute(ev.minute);
    if (minInt <= 0) continue;
    if (ev.player_forza_id && intervals[ev.player_forza_id]) {
      intervals[ev.player_forza_id].end = minInt; // subbed off — on the pitch only until here
    }
    if (ev.player_in_forza_id) {
      intervals[ev.player_in_forza_id] = { start: minInt, end: matchDurationMinutes };
    }
  }

  // Red-card exception: dismissal doesn't shorten pitch-time exposure for conceded goals.
  for (const fpid of redCards) {
    if (intervals[fpid]) intervals[fpid].end = matchDurationMinutes;
  }

  return intervals;
}
