import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './useAuth';
import { useAutoSave } from './useAutoSave';
import { stillTrue } from '../lib/draftList';
import { normalizeIntelligence } from '../lib/intelligence';

const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const PLAYER = 'id, name, position, club, price, forza_team_id';

/**
 * This round's wishlist draft of a league. Null when it has none: another kind of league, or no round
 * has been played. `phase` is one of
 *   pre_draft      : still to run, the market is closed (trades are allowed)
 *   running        : lists are locked for a minute
 *   free_market    : no draft this round, lists are kept for later
 *   awaiting_round : the last one has run, this list is for the next round
 */
async function readRound(leagueId) {
  const s = must(await supabase.rpc('get_wishlist_draft_status', { p_league_id: leagueId }).single());
  return !s?.available ? null : {
    number: s.round_number, phase: s.phase, mode: s.mode, scheduledAt: s.scheduled_at, hardDeadlineAt: s.hard_deadline_at,
    carriedOverFrom: s.carried_over_from, maxTargets: s.max_targets ?? 10, maxDrops: s.max_drops ?? 5,
  };
}

const readMine = async (leagueId, userId, number) => must(await supabase
  .from('wishlist_draft_submissions').select('target_ids, drop_ids, status')
  .eq('league_id', leagueId).eq('user_id', userId).eq('round_number', number).maybeSingle());

/** For the banner: the round, and whether I sent a list. Null while loading, or when there is nothing to say. */
export function useWishlistRound(leagueId) {
  const { user } = useAuth();
  const userId = user?.id;
  const [read, setRead] = useState(null);
  useEffect(() => {
    if (!leagueId || !userId) return undefined;
    let alive = true;
    readRound(leagueId)
      .then(async round => round && { ...round, leagueId, sent: (await readMine(leagueId, userId, round.number))?.status === 'pending' })
      .then(round => alive && setRead(round), err => console.error('useWishlistRound: could not load', err));
    return () => { alive = false; };
  }, [leagueId, userId]);
  return read?.leagueId === leagueId ? read : null;
}

/** Everything the wishlist page needs. Throws when any of it cannot be read: a list that looks empty would be saved over the real one. */
async function readWishlist(leagueId, userId) {
  const round = await readRound(leagueId);
  if (!round) return { round };
  const [league, squads, mine] = await Promise.all([
    supabase.from('leagues').select('tournament_id').eq('id', leagueId).single().then(must),
    supabase.from('squads').select('user_id, players, created_at').eq('league_id', leagueId).order('created_at', { ascending: false }).then(must),
    readMine(leagueId, userId, round.number),
  ]);
  const newest = new Map();
  for (const s of squads) if (!newest.has(s.user_id)) newest.set(s.user_id, s.players ?? []);
  const squadIds = newest.get(userId) ?? [];
  newest.delete(userId);

  const [squad, pool, statuses, people] = await Promise.all([
    squadIds.length ? supabase.from('players').select(PLAYER).in('id', squadIds).then(must) : [],
    // Players without a price are youth and reserves; the market hides them too.
    supabase.from('players').select(PLAYER).eq('tournament_id', league.tournament_id).eq('is_active', true).not('price', 'is', null).gt('price', 0).then(must),
    supabase.from('player_status').select('*'),
    newest.size ? supabase.from('users').select('id, username').in('id', [...newest.keys()]) : { data: [] },
  ]);
  const statusOf = new Map((statuses.data ?? []).map(s => [s.player_id, s]));
  const nameOf = new Map((people.data ?? []).map(p => [p.id, p.username]));
  const owners = {};
  for (const [id, players] of newest) for (const p of players) (owners[p] ??= []).push(nameOf.get(id) ?? 'another manager');

  const players = pool.map(p => ({ ...p, intel: normalizeIntelligence(statusOf.get(p.id)) }));
  const byId = new Map(players.map(p => [p.id, p]));
  return {
    round, squad, players, owners, processed: mine?.status === 'processed',
    list: { targets: (mine?.target_ids ?? []).map(id => byId.get(id)).filter(Boolean), drops: mine?.drop_ids ?? [] },
  };
}

/** My wishlist for this round: `list` is { targets, drops }, `edit` changes it and it saves itself. */
export function useWishlistDraft(leagueId) {
  const { user } = useAuth();
  const userId = user?.id;
  const [read, setRead] = useState({ status: 'loading' });
  const number = read.round?.number;

  const auto = useAutoSave(useCallback(async ({ targets, drops }) => {
    const { data, error } = await supabase.rpc('submit_wishlist_draft', {
      p_league_id: leagueId, p_round_number: number, p_target_ids: targets.map(p => p.id), p_drop_ids: drops,
    });
    return error ? { ok: false, error: error.message } : data ?? { ok: false };
  }, [leagueId, number]));
  const { start, change, failed } = auto;

  const load = useCallback(async () => {
    if (!leagueId || !userId) return;
    try {
      const next = await readWishlist(leagueId, userId);
      const squadIds = new Set((next.squad ?? []).map(p => p.id));
      setRead({ status: 'ready', ...next });
      if (next.list) start(stillTrue(next.list, squadIds));
    } catch (err) {
      console.error('useWishlistDraft: could not load', err);
      setRead({ status: 'failed' });
    }
  }, [leagueId, userId, start]);
  useEffect(() => { load(); }, [load]);

  // The draft has started, or my team changed: show how things are now, and keep what I was making.
  const refresh = useCallback(async () => {
    try {
      const next = await readWishlist(leagueId, userId);
      setRead({ status: 'ready', ...next });
      if (next.squad) change(list => stillTrue(list, new Set(next.squad.map(p => p.id))));
    } catch (err) { console.error('useWishlistDraft: could not refresh', err); }
  }, [leagueId, userId, change]);
  useEffect(() => { if (failed?.code) refresh(); }, [failed, refresh]);

  const retry = () => { setRead({ status: 'loading' }); load(); };
  const squadIds = useMemo(() => new Set((read.squad ?? []).map(p => p.id)), [read.squad]);
  return { ...read, squadIds, ...auto, list: auto.value, edit: change, retry };
}
