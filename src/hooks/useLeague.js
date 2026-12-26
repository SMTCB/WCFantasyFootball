import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveUpdates } from './useLiveUpdates';

const need = ({ data, error }) => { if (error) throw error; return data; };

const loadMembers = id => supabase.from('league_members').select('rank, total_points, user_id, users(username)')
  .eq('league_id', id).order('total_points', { ascending: false }).then(need);

/** Who I am for the database: the stored sign-in, which demo mode does not know about. */
async function myUserId(fallback) {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.user?.id ?? fallback;
  } catch {
    return fallback;
  }
}

/** My squad in this league, if there is one. Players deleted since then do not count. */
async function loadMySquad(id, me) {
  const { data: squad } = await supabase.from('squads').select('id, budget_remaining, players')
    .eq('league_id', id).eq('user_id', me).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!squad) return null;
  let size = squad.players?.length ?? 0;
  if (size > 0) {
    const { count } = await supabase.from('players').select('id', { count: 'exact', head: true }).in('id', squad.players);
    size = count ?? size;
  }
  return { id: squad.id, budget: squad.budget_remaining, size };
}

/** Where the draft stands. Only leagues without duplicates have one. */
async function loadDraft(id, me, league) {
  const isDraft = league.format === 'noduplicate' || league.league_mode === 'draft';
  if (!isDraft) return { mine: false, done: false, open: false, deadline: null, listsSent: 0 };
  const deadline = league.draft_deadline ? new Date(league.draft_deadline) : null;
  const [mine, all, list, sent] = await Promise.all([
    supabase.from('draft_allocations').select('allocated_players').eq('league_id', id).eq('user_id', me).maybeSingle(),
    supabase.from('draft_allocations').select('id', { count: 'exact', head: true }).eq('league_id', id),
    deadline && supabase.from('draft_submissions').select('id').eq('league_id', id).eq('user_id', me).eq('phase', 'group').limit(1),
    deadline && supabase.rpc('who_sent_draft_lists', { p_league_id: id }),
  ]);
  return {
    mine: !!mine.data?.allocated_players, // the draft gave me players
    done: (all.count ?? 0) > 0,           // or somebody
    deadline,
    open: !!deadline && deadline > new Date() && !list.data?.length, // and my list is not in yet
    listsSent: (sent?.data ?? []).filter(s => s.kind === 'draft' && s.phase === 'group').length,
  };
}

const NOTHING = { league: null, members: [], membersLoading: true, mySquad: undefined, draft: null };

/**
 * One league as I see it. `status`: 'loading', 'ready', 'join' (I am not in it yet), 'gone' (removed,
 * or not for me) or 'failed'. `mySquad` and `draft` arrive after the league; mySquad is null when I have
 * no squad. Use one per league (key), nothing is kept from an earlier one.
 */
export function useLeague(leagueId, userId) {
  const [state, setState] = useState({ status: 'loading', ...NOTHING });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const run = ++latest.current;
    const set = more => { if (run === latest.current) setState(s => ({ ...s, ...more })); };
    try {
      const me = await myUserId(userId);
      const [league, member] = await Promise.all([
        supabase.from('leagues').select('*').eq('id', leagueId).maybeSingle().then(need),
        supabase.from('league_members').select('user_id').eq('league_id', leagueId).eq('user_id', me).maybeSingle().then(need),
      ]);
      if (!league) { set({ status: 'gone' }); return; }
      if (!member) { set({ status: 'join', league }); return; }
      set({ status: 'ready', league });
      const [members, mySquad, draft] = await Promise.all([loadMembers(leagueId), loadMySquad(leagueId, me), loadDraft(leagueId, me, league)]);
      set({ members: members ?? [], membersLoading: false, mySquad, draft });
    } catch (err) {
      console.error('[useLeague]', err);
      set({ status: 'failed' });
    }
  }, [leagueId, userId]);

  useEffect(() => {
    if (userId) reload();
    return () => { latest.current++; };
  }, [userId, reload]);

  // Points change, places change with them, and people join.
  useLiveUpdates(state.status === 'ready' && `league-members:${leagueId}`, [{ table: 'league_members', filter: `league_id=eq.${leagueId}` }], async () => {
    try {
      const members = await loadMembers(leagueId);
      setState(s => ({ ...s, members: members ?? s.members }));
    } catch (err) { console.warn('[useLeague] table not refreshed:', err.message); }
  });

  return { ...state, reload };
}

/** The number of the round being played, or before the first one the next: "7", or "—". */
export function useRoundNumber(tournamentId) {
  const [round, setRound] = useState('—');
  useEffect(() => {
    if (!tournamentId) return;
    let gone = false;
    (async () => {
      const now = new Date().toISOString();
      const deadlines = () => supabase.from('matchday_deadlines').select('matchday_id').eq('tournament_id', tournamentId);
      const first = async q => (await q.limit(1).maybeSingle()).data?.matchday_id;
      const id = await first(deadlines().lte('deadline_at', now).order('deadline_at', { ascending: false }))
        ?? await first(deadlines().gt('deadline_at', now).order('deadline_at', { ascending: true }));
      if (!gone) setRound(id ? String(id).replace(/^.*-r/, '') : '—');
    })();
    return () => { gone = true; };
  }, [tournamentId]);
  return round;
}
