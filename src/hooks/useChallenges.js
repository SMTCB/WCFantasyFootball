import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveUpdates } from './useLiveUpdates';

export function useChallenges(userId, circleId = null, { openCircleIds = null } = {}) {
  const [challenges, setChallenges] = useState([]);
  const [openChallenges, setOpenChallenges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [openError, setOpenError] = useState(null);

  const fetchChallenges = useCallback(async (quiet) => {
    if (!userId) { setLoading(false); return; }
    if (quiet !== true) setLoading(true);
    const { data, error: err } = await supabase.rpc('get_my_challenges', {
      p_circle_id: circleId ?? null,
    });
    setError(err?.message ?? null);
    if (!err) setChallenges(Array.isArray(data) ? data : []);
    setLoading(false);
  }, [userId, circleId]);

  // Open challenges are listed per clubhouse; openCircleIds lets the Bets screen ask for several.
  const openKey = (openCircleIds ?? (circleId ? [circleId] : [])).join(',');
  const fetchOpenChallenges = useCallback(async () => {
    if (!userId || !openKey) { setOpenChallenges([]); return; }
    const ids = openKey.split(',');
    const results = await Promise.all(ids.map(id => supabase.rpc('get_open_challenges', { p_circle_id: id })));
    setOpenError(results.find(r => r.error)?.error.message ?? null);
    // A clubhouse that could not be read keeps what was there.
    setOpenChallenges(prev => results.flatMap((r, i) => (r.error ? prev.filter(c => c.circle_id === ids[i]) : r.data ?? [])));
  }, [userId, openKey]);

  const refetch = useCallback(() => Promise.all([fetchChallenges(), fetchOpenChallenges()]), [fetchChallenges, fetchOpenChallenges]);

  useEffect(() => { fetchChallenges(); }, [fetchChallenges]);
  useEffect(() => { fetchOpenChallenges(); }, [fetchOpenChallenges]);

  useLiveUpdates(userId && `p2p_challenges:${userId}`, [{ table: 'p2p_challenges' }], (quiet) => { fetchChallenges(quiet); fetchOpenChallenges(); });

  const incoming = challenges.filter(
    c => c.opponent_id === userId && c.status === 'pending',
  );
  const outgoing = challenges.filter(
    c => c.challenger_id === userId && c.status === 'pending',
  );
  const active = challenges.filter(c => c.status === 'accepted');
  const disputed = challenges.filter(c => c.status === 'disputed');
  const history = challenges.filter(
    c => ['resolved', 'expired', 'declined', 'cancelled'].includes(c.status),
  );

  async function createChallenge({ circleId: cid, betType, opponentId, leagueId, matchdayId, stakeCoins, message, question }) {
    const { data, error: err } = await supabase.rpc('create_p2p_challenge', {
      p_circle_id:   cid,
      p_opponent_id: opponentId,
      p_bet_type:    betType,
      p_stake_coins: stakeCoins,
      p_message:     message ?? null,
      p_league_id:   leagueId ?? null,
      p_matchday_id: matchdayId ?? null,
      p_question:    question ?? null,
    });
    if (err) throw new Error(err.message);
    await fetchChallenges();
    return data;
  }

  async function claimChallenge(challengeId) {
    const { error: err } = await supabase.rpc('claim_p2p_challenge', { p_challenge_id: challengeId });
    if (err) throw new Error(err.message);
    await Promise.all([fetchChallenges(), fetchOpenChallenges()]);
  }

  async function acceptChallenge(challengeId) {
    const { error: err } = await supabase.rpc('accept_p2p_challenge', { p_challenge_id: challengeId });
    if (err) throw new Error(err.message);
    await fetchChallenges();
  }

  async function declineChallenge(challengeId) {
    const { error: err } = await supabase.rpc('decline_p2p_challenge', { p_challenge_id: challengeId });
    if (err) throw new Error(err.message);
    await fetchChallenges();
  }

  async function cancelChallenge(challengeId) {
    const { error: err } = await supabase.rpc('cancel_p2p_challenge', { p_challenge_id: challengeId });
    if (err) throw new Error(err.message);
    await fetchChallenges();
  }

  // Freeform lifecycle: declare -> confirm/dispute -> (if disputed) owner arbitrates.
  // winnerId of null means "push" (declare/confirm) or "void" (arbitrate) — refunds both stakes.
  async function declareResult(challengeId, winnerId) {
    const { error: err } = await supabase.rpc('declare_freeform_result', {
      p_challenge_id: challengeId,
      p_winner_id:    winnerId ?? null,
    });
    if (err) throw new Error(err.message);
    await fetchChallenges();
  }

  async function confirmResult(challengeId) {
    const { error: err } = await supabase.rpc('confirm_freeform_result', { p_challenge_id: challengeId });
    if (err) throw new Error(err.message);
    await fetchChallenges();
  }

  async function disputeResult(challengeId) {
    const { error: err } = await supabase.rpc('dispute_freeform_result', { p_challenge_id: challengeId });
    if (err) throw new Error(err.message);
    await fetchChallenges();
  }

  async function arbitrateResult(challengeId, winnerId) {
    const { error: err } = await supabase.rpc('arbitrate_freeform_result', {
      p_challenge_id: challengeId,
      p_winner_id:    winnerId ?? null,
    });
    if (err) throw new Error(err.message);
    await fetchChallenges();
  }

  return {
    challenges,
    openChallenges,
    incoming,
    outgoing,
    active,
    disputed,
    history,
    loading,
    error: error ?? openError,
    refetch,
    createChallenge,
    acceptChallenge,
    declineChallenge,
    cancelChallenge,
    claimChallenge,
    declareResult,
    confirmResult,
    disputeResult,
    arbitrateResult,
  };
}
