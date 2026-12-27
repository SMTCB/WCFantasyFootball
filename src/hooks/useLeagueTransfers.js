import { supabase } from '../lib/supabase';
import { draftReports, mostWanted, movesByRound, namedIn } from '../lib/leagueTransfers';
import { rows, useLoaded } from './useLoaded';

const byId = list => Object.fromEntries(list.map(row => [row.id, row]));
const playersOf = async ids => byId(ids.length ? await rows(supabase.from('players').select('id, name, position, club').in('id', ids)) : []);
const inLeague = (table, columns, leagueId) => supabase.from(table).select(columns).eq('league_id', leagueId);
const REPORTS = ['draft_report', 'wishlist_draft_report'];

async function loadTransfers(leagueId) {
  const [events, windows, [league], reports] = await Promise.all([
    rows(supabase.rpc('get_league_market_events', { p_league_id: leagueId })),
    rows(inLeague('transfer_windows', 'round_number, closes_at', leagueId)),
    rows(supabase.from('leagues').select('format, league_mode').eq('id', leagueId)),
    rows(inLeague('gazette_entries', 'id', leagueId).in('entry_type', REPORTS).limit(1)),
  ]);
  const drafts = league?.format === 'noduplicate' || league?.league_mode === 'draft';
  // In a draft league most wishes never become a purchase, so there the lists count. Only lists the draft has used:
  // the others are private until then, and my own alone would mislead.
  const [lists, wishes] = !drafts ? [[], []] : await Promise.all([
    rows(inLeague('draft_submissions', 'player_ids', leagueId).eq('status', 'processed')),
    rows(inLeague('wishlist_draft_submissions', 'target_ids', leagueId).eq('status', 'processed')),
  ]);
  const rounds = movesByRound(events);
  const bought = rounds.flatMap(r => r.managers.flatMap(m => m.ins));
  const wanted = mostWanted(drafts ? [...lists.flatMap(l => l.player_ids ?? []), ...wishes.flatMap(w => w.target_ids ?? [])] : bought);
  const sold = rounds.flatMap(r => r.managers.flatMap(m => m.outs));
  return {
    rounds, wanted, hasReport: reports.length > 0,
    closes: Object.fromEntries(windows.map(w => [w.round_number, w.closes_at])),
    players: await playersOf([...new Set([...bought, ...sold, ...wanted.map(w => w.id)])]),
  };
}

async function loadReports(leagueId) {
  const [entries, lists] = await Promise.all([
    rows(inLeague('gazette_entries', '*', leagueId).in('entry_type', REPORTS)),
    rows(inLeague('draft_submissions', 'user_id, player_ids', leagueId).eq('status', 'processed')),
  ]);
  const reports = draftReports(entries);
  const named = namedIn(reports, lists);
  const [players, users] = await Promise.all([
    playersOf(named.players),
    named.users.length ? rows(supabase.from('users').select('id, username').in('id', named.users)) : [],
  ]);
  return { ...reports, lists, players, users: byId(users) };
}

export const useLeagueTransfers = leagueId => useLoaded(leagueId && `league transfers ${leagueId}`, () => loadTransfers(leagueId));
export const useDraftReports = leagueId => useLoaded(leagueId && `draft reports ${leagueId}`, () => loadReports(leagueId));
