// Wishlist Draft orchestration — between-matchday allocation for draft-mode
// leagues (migrations 252-255, 294).
//
// Since migration 294 the draft no longer runs the instant the previous round
// ends. A wishlist_draft_windows row is created per round with a mode
// (manual / auto / disabled), and run-wishlist-draft — the scheduler — claims
// the row (status scheduled → running, with a run_token) when it is due, then
// calls runClaimedWishlistDraft() below.
//
// The allocation is computed here from a snapshot and committed atomically by
// the commit_wishlist_draft RPC, which re-checks that snapshot under row
// locks. If anything moved in between (a free-market buy, a trade), the RPC
// answers STALE and we recompute from fresh state — so a wishlisted player
// who was bought in the meantime is simply "taken, on to the next one".

import { computeAllocation, type AllocationPlan } from './wishlistPlan.ts';
import { logError } from './log.ts';

const FN = 'wishlistDraft';
const MAX_COMMIT_ATTEMPTS = 3;

export interface ClaimedWishlistWindow {
  id: string;
  league_id: string;
  round_number: number;
  snake_order_seed: number;
  run_token: string;
  run_trigger: string | null;   // 'manual' | 'auto' | 'deadline'
}

export interface WishlistDraftResult {
  leagueId: string;
  roundNumber: number;
  ok: boolean;
  reason?: string;
  participantCount?: number;
  contestedPlayers?: number;
  attempts?: number;
}

// Claims a due window. Exactly one caller can flip scheduled → running —
// Postgres row locking serialises concurrent UPDATEs and the loser's WHERE no
// longer matches. Returns null if someone else got there first.
export async function claimWishlistDraft(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  windowId: string,
  trigger: string,
): Promise<ClaimedWishlistWindow | null> {
  const { data } = await supabase
    .from('wishlist_draft_windows')
    .update({
      status:      'running',
      started_at:  new Date().toISOString(),
      run_token:   crypto.randomUUID(),
      run_trigger: trigger,
    })
    .eq('id', windowId)
    .eq('status', 'scheduled')
    .is('processed_at', null)
    .select('id, league_id, round_number, snake_order_seed, run_token, run_trigger')
    .maybeSingle();
  return data ?? null;
}

// Hands a claimed window back to the scheduler (its next tick retries).
// deno-lint-ignore no-explicit-any
async function releaseClaim(supabase: any, win: ClaimedWishlistWindow) {
  await supabase
    .from('wishlist_draft_windows')
    .update({ status: 'scheduled', run_token: null, started_at: null })
    .eq('id', win.id)
    .eq('run_token', win.run_token);
}

export async function runClaimedWishlistDraft(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  win: ClaimedWishlistWindow,
): Promise<WishlistDraftResult> {
  const leagueId = win.league_id;
  const roundNumber = win.round_number;
  const base = { leagueId, roundNumber };

  try {
    const { data: leagueRow } = await supabase
      .from('leagues')
      .select('squad_size, position_limits, min_formation, tournament_id, budget_total, format, league_mode')
      .eq('id', leagueId)
      .maybeSingle();
    if (!leagueRow) {
      await releaseClaim(supabase, win);
      return { ...base, ok: false, reason: 'league not found' };
    }

    for (let attempt = 1; attempt <= MAX_COMMIT_ATTEMPTS; attempt++) {
      // Submissions can't change while the row is 'running'
      // (submit_wishlist_draft refuses), but re-reading keeps every attempt a
      // pure function of current DB state.
      const { data: submissions } = await supabase
        .from('wishlist_draft_submissions')
        .select('user_id, target_ids, drop_ids, carried_over_from')
        .eq('league_id', leagueId)
        .eq('round_number', roundNumber)
        .eq('status', 'pending');
      // deno-lint-ignore no-explicit-any
      const subs = (submissions ?? []).filter((s: any) => (s.target_ids?.length ?? 0) > 0 || (s.drop_ids?.length ?? 0) > 0);

      const plan = subs.length
        ? await computeAllocation(supabase, leagueId, roundNumber, leagueRow, subs, win.snake_order_seed)
        : null;

      const { data: commit, error } = await supabase.rpc('commit_wishlist_draft', {
        p_league_id:         leagueId,
        p_round:             roundNumber,
        p_run_token:         win.run_token,
        p_allocations:       plan?.allocations ?? [],
        p_participant_count: plan?.allocations.length ?? 0,
      });
      if (error) throw new Error(`commit_wishlist_draft: ${error.message}`);

      if (commit?.ok) {
        if (plan) await writeGazetteEntry(supabase, leagueId, roundNumber, win.run_trigger, subs, plan, attempt);
        await notifyDraftDone(supabase, leagueId, roundNumber, plan?.allocations.length ?? 0);
        return {
          ...base, ok: true, attempts: attempt,
          participantCount: plan?.allocations.length ?? 0,
          contestedPlayers: plan?.contestedPlayers ?? 0,
        };
      }

      if (commit?.code === 'NOT_RUNNING') {
        // Our claim was reset (stale-run recovery) or another runner finished.
        return { ...base, ok: false, reason: 'claim lost' };
      }
      if (commit?.code !== 'STALE') throw new Error(`commit_wishlist_draft refused: ${JSON.stringify(commit)}`);
      // STALE → something moved between snapshot and commit; recompute.
    }

    await logError(FN, 'warning', 'wishlist draft kept going stale — released for next tick', { leagueId, roundNumber });
    await releaseClaim(supabase, win);
    return { ...base, ok: false, reason: 'stale after retries' };
  } catch (err) {
    await logError(FN, 'critical', 'wishlist draft allocation failed', {
      leagueId, roundNumber, error: err instanceof Error ? err.message : String(err),
    });
    // Safe to retry: nothing is written unless commit_wishlist_draft
    // succeeds, and that RPC is all-or-nothing.
    await releaseClaim(supabase, win);
    return { ...base, ok: false, reason: 'allocation error' };
  }
}

// deno-lint-ignore no-explicit-any
async function notifyDraftDone(supabase: any, leagueId: string, roundNumber: number, participants: number) {
  const { data: members } = await supabase
    .from('league_members')
    .select('user_id')
    .eq('league_id', leagueId);
  if (!members?.length) return;
  const { error } = await supabase.from('league_notifications').insert(
    members.map((m: { user_id: string }) => ({
      league_id:           leagueId,
      user_id:             m.user_id,
      notification_type:   'wishlist_draft_done',
      title:               `Round ${roundNumber} wishlist draft done — market open`,
      description:         participants
        ? `${participants} manager${participants === 1 ? '' : 's'} took part. See the Gazette for who got whom.`
        : 'No wishlists this round. The transfer market is now open.',
      related_entity_type: 'wishlist_draft',
    })),
  );
  if (error) await logError(FN, 'warning', 'wishlist draft notification insert failed', { leagueId, roundNumber, error: error.message });
}

function restoredCountFor(restored: Array<{ user_id: string }> | undefined, uid: string): number {
  return (restored ?? []).filter((r) => r.user_id === uid).length;
}

// deno-lint-ignore no-explicit-any
async function writeGazetteEntry(supabase: any, leagueId: string, roundNumber: number, trigger: string | null, submissions: any[], plan: AllocationPlan, attempts: number) {
  const { userState, order, pickLog, skipLog, safetyNetActions, restoredReleases } = plan;
  const bullets = order.map((uid, idx) => {
    const sub = submissions.find((s) => s.user_id === uid);
    const u = userState[uid];
    return {
      user_id:   uid,
      pick_slot: idx + 1,
      requested: sub?.target_ids?.length ?? 0,
      // Releases that actually stuck: unused ones were restored.
      released:  Math.max(0, (u.before?.length ?? 0) - (u.preCount ?? 0) - restoredCountFor(restoredReleases, uid)),
      gained:    u.allocated.length - u.preCount - restoredCountFor(restoredReleases, uid),
    };
  });

  // JSON.stringify-before-insert, matching run-reverse-standings-draft's
  // convention (not run-draft-lottery's raw-object insert, which the
  // read-side's defensive JSON.parse silently fails against). No created_at:
  // gazette_entries only has published_at (defaults to now()).
  const { error } = await supabase.from('gazette_entries').insert({
    league_id:  leagueId,
    entry_type: 'wishlist_draft_report',
    headline:   `Wishlist Draft resolved for round ${roundNumber}`,
    bullets:    JSON.stringify(bullets),
    full_data:  JSON.stringify({
      round_number: roundNumber,
      // 'manual' (commissioner pressed Run), 'auto' (scheduled time) or
      // 'deadline' (kickoff − 8h fallback).
      trigger,
      attempts,
      order,
      submissions: submissions.map((s) => ({
        user_id: s.user_id, target_ids: s.target_ids, drop_ids: s.drop_ids, carried_over_from: s.carried_over_from ?? null,
      })),
      // Per-pick audit trail (round/order_index/user_id/player_id/wishlist_rank),
      // same shape as run-draft-lottery's — lets a manager verify the pick
      // order actually rotated and no one manager always picked first.
      pick_log: pickLog ?? [],
      // Every wishlist entry that was NOT picked, and why. reason is
      // taken|unknown_player|position_full|budget|club_cap|formation_reserve|not_reached;
      // 'taken' entries carry detail owned (with owner_user_id) or
      // picked_this_round (with picked_by).
      skip_log: skipLog ?? [],
      // Formation safety-net actions (rare): only present if a manager's own
      // wishlist left them short of the minimum formation floor even after
      // the in-loop reservation guard, and a last-resort swap was made from
      // the full player pool to fix it.
      formation_safety_net: safetyNetActions ?? [],
      // Releases put back because no target replaced them.
      restored_releases: restoredReleases ?? [],
    }),
  });
  if (error) {
    await logError(FN, 'critical', 'wishlist draft gazette insert failed', { leagueId, roundNumber, error: error.message });
  }
}
