import { useState, useEffect, useCallback } from 'react';
import { supabase, FUNCTIONS_BASE } from '../lib/supabase';
import { useAuth } from './useAuth';

// The function asks the database about 15 things in a row, so it runs next to it.
// Left alone it runs near the person, which from America meant 4 to 12 seconds.
const DATABASE_REGION = 'eu-central-1';

async function invokeTransfer(body) {
  if (!FUNCTIONS_BASE) return { ok: false, error: 'Supabase not configured' };
  let session = null;
  try {
    const { data } = await Promise.race([
      supabase.auth.getSession(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('session timeout')), 5000)),
    ]);
    session = data?.session ?? null;
  } catch { /* network/token-store failure — fall through to anon key */ }
  const token = session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY;
  // Without a timeout a stalled request leaves the buy button doing nothing forever.
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20000);
  let res;
  try {
    res = await fetch(`${FUNCTIONS_BASE}/process-transfer?forceFunctionRegion=${DATABASE_REGION}`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body:    JSON.stringify(body),
      signal:  stop.signal,
    });
  } catch {
    return { ok: false, unanswered: true, error: 'Network problem or timeout — please try again' };
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const refusal = await res.json().catch(() => null);
    return { ok: false, error: refusal?.error ?? 'Transfer failed', player_id: refusal?.player_id };
  }
  try {
    const payload = await res.json();
    return payload ?? { ok: false, error: 'Empty response from server' };
  } catch {
    return { ok: false, error: 'Invalid response from server' };
  }
}

/**
 * Manages transfer state for a specific league.
 * Provides takenMap (player_id → { userId, managerName }) and confirm for a whole basket.
 */
export function useTransfer(leagueId) {
  const { user } = useAuth();
  const [takenMap,        setTakenMap]        = useState({});
  const [takenMapLoading, setTakenMapLoading] = useState(false);
  const [takenMapError,   setTakenMapError]   = useState(null);

  // Build takenMap from all squads in this league
  const loadTakenMap = useCallback(async () => {
    if (!leagueId) return;
    setTakenMapLoading(true);
    try {
      // Fetch all squads in the league with their players
      const { data: squads, error } = await supabase
        .from('squads')
        .select('user_id, players')
        .eq('league_id', leagueId);
      if (error) throw error;

      if (!squads?.length) { setTakenMap({}); return; }

      // Collect all user_ids to resolve usernames
      const userIds = [...new Set(squads.map(s => s.user_id))];
      const { data: profiles } = await supabase
        .from('users')
        .select('id, username')
        .in('id', userIds);

      const usernameMap = Object.fromEntries((profiles ?? []).map(p => [p.id, p.username]));

      // Relaxation tiers allow the same player to be owned by multiple managers
      // at once, so each player_id maps to an array of owners (not a single one).
      const map = {};
      for (const squad of squads) {
        const managerName = squad.user_id === user?.id
          ? 'You'
          : (usernameMap[squad.user_id] ?? 'Unknown');
        for (const pid of (squad.players ?? [])) {
          if (!map[pid]) map[pid] = [];
          if (!map[pid].some(o => o.userId === squad.user_id)) {
            map[pid].push({ userId: squad.user_id, managerName });
          }
        }
      }
      setTakenMap(map);
    } catch (err) {
      console.error('useTransfer: loadTakenMap failed', err);
      setTakenMapError('Could not load squad data — some players may appear available.');
    } finally {
      setTakenMapLoading(false);
    }
  }, [leagueId, user]);

  useEffect(() => { loadTakenMap(); }, [loadTakenMap]);

  // Saves all pending changes, or none of them. Returns { ok, budget_remaining } or { ok: false, error, item }.
  const confirm = useCallback(async (basket) => {
    const idsOf = type => basket.filter(i => i.type === type).map(i => i.player.id);
    const sells = idsOf('sell'), buys = idsOf('buy');
    const res = await invokeTransfer({ action: 'basket', sells, buys, league_id: leagueId });
    if (!res.ok && res.unanswered) {
      // The connection dropped, but the server may have saved it. Look before saying it failed.
      const { data: rows } = await supabase.from('squads').select('players')
        .eq('user_id', user?.id).eq('league_id', leagueId).order('created_at', { ascending: false }).limit(1);
      const mine = rows?.[0]?.players;
      if (mine && buys.every(id => mine.includes(id)) && sells.every(id => !mine.includes(id))) res.ok = true;
    }
    loadTakenMap();
    if (res.ok) return { ok: true, budget_remaining: res.budget_remaining };
    return { ok: false, error: res.error ?? 'Transfer failed', item: basket.find(i => i.player.id === res.player_id) ?? null };
  }, [leagueId, user?.id, loadTakenMap]);

  const isTaken     = useCallback((playerId) => !!takenMap[playerId]?.length, [takenMap]);
  const takenBy     = useCallback((playerId) => takenMap[playerId]?.[0]?.managerName ?? null, [takenMap]);
  const takenByAll  = useCallback((playerId) => takenMap[playerId] ?? [], [takenMap]);
  const isOwnedBy   = useCallback((playerId) => (takenMap[playerId] ?? []).some(o => o.userId === user?.id), [takenMap, user]);

  return { takenMap, takenMapLoading, takenMapError, confirm, isTaken, takenBy, takenByAll, isOwnedBy, reload: loadTakenMap };
}
