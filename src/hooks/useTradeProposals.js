import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';

// What the database answers when a trade cannot go through.
const REASONS = {
  INSUFFICIENT_BUDGET: 'Not enough budget to offer that cash sweetener.',
  PROPOSER_INSUFFICIENT_BUDGET: 'The other manager no longer has the money they offered.',
  INSUFFICIENT_POINTS: 'Not enough points to offer as sweetener.',
  PROPOSER_PLAYER_NOT_IN_SQUAD: 'That player is no longer in your squad.',
  TARGET_PLAYER_NOT_IN_SQUAD: 'That player is no longer in the other squad.',
  PROPOSER_PLAYER_NO_LONGER_IN_SQUAD: "The offered player is no longer in the other manager's squad.",
  TARGET_PLAYER_NO_LONGER_IN_SQUAD: 'The requested player is no longer in your squad.',
  POSITION_MISMATCH: 'Both players must be the same position (e.g. MID ↔ MID).',
  ALREADY_IN_SQUAD: 'One of you already has the other player.',
  WINDOW_CLOSED: 'Transfer window is closed. Wait for it to reopen.',
  DRAFT_RUNNING: 'The draft is running. Try again when it is done.',
  PROPOSAL_EXPIRED: 'This offer has expired.',
  PROPOSAL_NOT_PENDING: 'This offer is no longer open.',
};
const refused = answer => new Error(REASONS[answer.error] ?? 'That did not work. Please try again.');

const TRADE_FIELDS = `
  id, league_id, status, cash_sweetener, points_sweetener,
  created_at, expires_at, resolved_at,
  proposer_squad_id, target_squad_id,
  proposer_player_id, target_player_id,
  proposer_player:players!trade_proposals_proposer_player_id_fkey(id, name, position),
  target_player:players!trade_proposals_target_player_id_fkey(id, name, position)
`;

export function useTradeProposals(leagueId, mySquadId) {
  const [incoming,       setIncoming]       = useState([]);
  const [outgoing,       setOutgoing]       = useState([]);
  const [leagueProposals, setLeagueProposals] = useState([]);
  const [history,        setHistory]        = useState([]);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState(null);
  const channelRef = useRef(null);

  const load = useCallback(async () => {
    if (!leagueId || !mySquadId) return;
    setLoading(true);
    setError(null);

    const cutoff14 = new Date(Date.now() - 14 * 24 * 3600_000).toISOString();
    const [{ data: active, error: err }, { data: past }] = await Promise.all([
      supabase
        .from('trade_proposals')
        .select(TRADE_FIELDS)
        .eq('league_id', leagueId)
        .in('status', ['pending'])
        .order('created_at', { ascending: false }),
      supabase
        .from('trade_proposals')
        .select(TRADE_FIELDS)
        .eq('league_id', leagueId)
        .in('status', ['accepted', 'rejected', 'cancelled'])
        .gte('created_at', cutoff14)
        .order('resolved_at', { ascending: false })
        .limit(30),
    ]);

    if (err) { setError(err.message); setLoading(false); return; }

    // Enrich with manager names — batch fetch squads → usernames
    const allProposals = [...(active || []), ...(past || [])];
    const squadIds = [...new Set(allProposals.flatMap(p => [p.proposer_squad_id, p.target_squad_id]).filter(Boolean))];
    let squadNameMap = {};
    if (squadIds.length > 0) {
      const { data: squadRows } = await supabase
        .from('squads').select('id, users(username)').in('id', squadIds);
      squadNameMap = Object.fromEntries((squadRows ?? []).map(s => [s.id, s.users?.username ?? 'Unknown']));
    }
    const enrich = rows => (rows ?? []).map(p => ({
      ...p,
      proposer_name: squadNameMap[p.proposer_squad_id] ?? 'Unknown',
      target_name:   squadNameMap[p.target_squad_id]   ?? 'Unknown',
    }));

    const enrichedActive = enrich(active);
    setIncoming(enrichedActive.filter(p => p.target_squad_id  === mySquadId));
    setOutgoing(enrichedActive.filter(p => p.proposer_squad_id === mySquadId));
    setLeagueProposals(enrichedActive);
    setHistory(enrich(past));
    setLoading(false);
  }, [leagueId, mySquadId]);

  // Subscribe to any INSERT or UPDATE on trade_proposals for this league
  useEffect(() => {
    if (!leagueId) return;

    channelRef.current = supabase
      .channel(`trade-proposals-${leagueId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'trade_proposals',
        filter: `league_id=eq.${leagueId}`,
      }, () => load())
      .subscribe();

    return () => {
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, [leagueId, load]);

  useEffect(() => { load(); }, [load]);

  const submitProposal = useCallback(async ({
    targetSquadId, myPlayerId, theirPlayerId, cashSweetener, pointsSweetener,
  }) => {
    const { data, error: err } = await supabase.rpc('submit_trade_proposal', {
      p_league_id:          leagueId,
      p_proposer_squad_id:  mySquadId,
      p_target_squad_id:    targetSquadId,
      p_proposer_player_id: myPlayerId,
      p_target_player_id:   theirPlayerId,
      p_cash_sweetener:     cashSweetener,
      p_points_sweetener:   pointsSweetener,
    });
    if (err) throw new Error(err.message);
    if (data && !data.ok) throw refused(data);
    await load();
  }, [leagueId, mySquadId, load]);

  const acceptProposal = useCallback(async (proposalId) => {
    const { data, error: err } = await supabase.rpc('accept_trade_proposal', {
      p_proposal_id: proposalId,
    });
    if (err) throw new Error(err.message);
    if (data && !data.ok) throw refused(data);
    await load();
  }, [load]);

  const rejectProposal = useCallback(async (proposalId) => {
    const { data, error: err } = await supabase.rpc('reject_trade_proposal', {
      p_proposal_id: proposalId,
    });
    if (err) throw new Error(err.message);
    if (data && !data.ok) throw refused(data);
    await load();
  }, [load]);

  const cancelProposal = useCallback(async (proposalId) => {
    const { data, error: err } = await supabase.rpc('cancel_trade_proposal', {
      p_proposal_id: proposalId,
    });
    if (err) throw new Error(err.message);
    if (data && !data.ok) throw refused(data);
    await load();
  }, [load]);

  return {
    incoming, outgoing, leagueProposals, history, loading, error,
    submitProposal, acceptProposal, rejectProposal, cancelProposal,
    reload: load,
  };
}
