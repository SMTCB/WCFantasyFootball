// What the League admin tab knows about drafts: who handed in a list, and where the wishlist draft stands.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../../lib/supabase';

// Draft submission tracker — shows which managers have submitted their pick list.
// Reads only user_id + submitted_at (NOT player_ids) so the blind draft stays blind.
// Shared across desktop LifecycleOps and the mobile DRAFT card below (same
// dual-call pattern as useFreeTransferWindow) so both surfaces show live status.
export function useDraftSubmissionTracker(leagueId, league) {
  const [draftSubmissions, setDraftSubmissions] = useState(null); // null = not yet loaded
  const [draftMembers,     setDraftMembers]     = useState([]);   // all league members

  useEffect(() => {
    if (!leagueId || !league || league.format !== 'noduplicate') return;
    let cancelled = false;
    (async () => {
      const [{ data: members }, { data: subs }] = await Promise.all([
        supabase
          .from('league_members')
          .select('user_id, users(username)')
          .eq('league_id', leagueId)
          .order('total_points', { ascending: false }),
        // Who sent a list, never what is on it: lists are private until the draft.
        supabase.rpc('who_sent_draft_lists', { p_league_id: leagueId }),
      ]);
      if (cancelled) return;
      setDraftMembers(members || []);
      // Build a Set of user_ids who have actually submitted (not just auto-saved a
      // draft-in-progress — draft_submissions rows exist from the 3s auto-save long
      // before the manager hits Submit, so submitted_at is the only true signal).
      const submittedSet = new Set((subs || []).filter(s => s.kind === 'draft' && s.submitted_at).map(s => s.user_id));
      setDraftSubmissions(submittedSet);
    })();
    return () => { cancelled = true; };
  // Re-run when the league or allocation status changes (e.g. after allocation runs)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagueId, league?.format, league?.cup_phase]);

  return { draftMembers, draftSubmissions };
}

// Wishlist Draft (migration 294) — per-round mode (manual | auto | disabled),
// league default, "Run draft now" and the per-round submission tracker.
// Talks to supabase directly: useWishlistDraft pulls in useAuth, which
// LeagueScreen imports directly (Rolldown TDZ rule).
export const isWishlistDraftLeague = (league) =>
  !league || league.format === 'noduplicate' || league.league_mode === 'draft';

export function useWishlistDraftAdmin(leagueId, league) {
  const [status, setStatus]       = useState(null); // get_wishlist_draft_status, null = n/a
  const [members, setMembers]     = useState([]);
  const [submitted, setSubmitted] = useState(null); // Set<user_id>, null = not loaded
  const [nextDraft, setNextDraft] = useState(null); // get_wishlist_next_draft (awaiting_round only)
  const enabled = !!leagueId && !!league && isWishlistDraftLeague(league);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const { data: st } = await supabase.rpc('get_wishlist_draft_status', { p_league_id: leagueId });
    if (!st?.available || !st?.round_number) {
      setStatus(null);
      setSubmitted(null);
      return;
    }
    setStatus(st);
    if (st.phase === 'awaiting_round') {
      const { data: nd } = await supabase.rpc('get_wishlist_next_draft', { p_league_id: leagueId });
      setNextDraft(nd?.available ? nd : null);
    } else {
      setNextDraft(null);
    }
    const [{ data: mem }, { data: subs }] = await Promise.all([
      supabase
        .from('league_members')
        .select('user_id, users(username)')
        .eq('league_id', leagueId)
        .order('total_points', { ascending: false }),
      supabase.rpc('who_sent_draft_lists', { p_league_id: leagueId }),
    ]);
    setMembers(mem || []);
    setSubmitted(new Set((subs || []).filter(s => s.kind === 'wishlist' && s.round_number === st.round_number).map(s => s.user_id)));
  }, [leagueId, enabled]);

  useEffect(() => { reload(); }, [reload]);

  return { wishlistStatus: status, wishlistMembers: members, wishlistSubmitted: submitted, wishlistNextDraft: nextDraft, reloadWishlist: reload };
}

export function wishlistCardStatus(st) {
  if (!st) return { label: 'N/A', tone: 'var(--mute)' };
  const r = `R${st.round_number}`;
  switch (st.phase) {
    case 'running':     return { label: `${r} · RUNNING`, tone: 'var(--gold)' };
    case 'free_market': return { label: `${r} · DISABLED`, tone: 'var(--mute)' };
    case 'pre_draft':
      return st.mode === 'auto'
        ? { label: `${r} · AUTO`, tone: 'var(--positive)' }
        : { label: `${r} · MANUAL`, tone: 'var(--accent)' };
    default:            return { label: `${r} · NEXT ROUND`, tone: 'var(--mute)' };
  }
}
