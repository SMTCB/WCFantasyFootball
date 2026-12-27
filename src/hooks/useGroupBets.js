import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveUpdates } from './useLiveUpdates';

// circleId may be one clubhouse id or an array of them (the Bets screen reads every clubhouse).
export function useGroupBets(userId, circleId = null) {
  const [bets, setBets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const circleKey = Array.isArray(circleId) ? circleId.join(',') : (circleId ?? '');
  const isList = Array.isArray(circleId);

  const fetchBets = useCallback(async (quiet) => {
    if (!userId) { setLoading(false); return; }
    if (quiet !== true) setLoading(true);
    const ids = isList ? (circleKey ? circleKey.split(',') : []) : [circleKey || null];
    const results = await Promise.all(ids.map(id => supabase.rpc('get_clubhouse_bets', { p_circle_id: id })));
    setError(results.find(r => r.error)?.error.message ?? null);
    // A clubhouse that could not be read keeps what was there.
    setBets(prev => results.flatMap((r, i) => (r.error ? prev.filter(b => b.circle_id === ids[i]) : r.data ?? [])));
    setLoading(false);
  }, [userId, circleKey, isList]);

  useEffect(() => { fetchBets(); }, [fetchBets]);

  useLiveUpdates(userId && `p2p_bets:${userId}`, [{ table: 'p2p_bets' }, { table: 'p2p_bet_participants' }], fetchBets);

  const openInvited = bets.filter(b => b.can_take);
  const myOpenJoined = bets.filter(
    b => b.status === 'open' && b.is_participant,
  );
  const closedAwaitingDeclare = bets.filter(
    b => b.status === 'closed' && b.creator_id === userId,
  );
  const closedAwaitingResolution = bets.filter(
    b => b.status === 'closed' && b.creator_id !== userId,
  );
  const disputed = bets.filter(b => b.status === 'disputed');
  const history = bets.filter(
    b => b.status === 'resolved' || b.status === 'cancelled',
  );

  async function createBet({
    circleId: cid, question, answerMode, allowMultipleAnswers, targetMode,
    targetUserIds, options, stakeCoins, startsAt, endsAt,
  }) {
    const { data, error: err } = await supabase.rpc('create_p2p_bet', {
      p_circle_id: cid,
      p_question: question,
      p_answer_mode: answerMode,
      p_allow_multiple_answers: allowMultipleAnswers,
      p_target_mode: targetMode,
      p_target_user_ids: targetUserIds ?? null,
      p_options: options ?? null,
      p_stake_coins: stakeCoins,
      p_starts_at: startsAt,
      p_ends_at: endsAt ?? null,
    });
    if (err) throw new Error(err.message);
    await fetchBets();
    return data;
  }

  async function joinBet(betId) {
    const { error: err } = await supabase.rpc('join_p2p_bet', { p_bet_id: betId });
    if (err) throw new Error(err.message);
    await fetchBets();
  }

  async function declineBet(betId) {
    const { error: err } = await supabase.rpc('decline_p2p_bet', { p_bet_id: betId });
    if (err) throw new Error(err.message);
    await fetchBets();
  }

  async function submitAnswer(betId, { answerText = null, optionIds = null } = {}) {
    const { error: err } = await supabase.rpc('submit_bet_answer', {
      p_bet_id: betId,
      p_answer_text: answerText,
      p_option_ids: optionIds,
    });
    if (err) throw new Error(err.message);
    await fetchBets();
  }

  async function closeBet(betId) {
    const { error: err } = await supabase.rpc('close_p2p_bet', { p_bet_id: betId });
    if (err) throw new Error(err.message);
    await fetchBets();
  }

  async function cancelBet(betId) {
    const { error: err } = await supabase.rpc('cancel_p2p_bet', { p_bet_id: betId });
    if (err) throw new Error(err.message);
    await fetchBets();
  }

  async function declareOutcome(betId, { winningOptionIds = null, winningUserIds = null } = {}) {
    const { error: err } = await supabase.rpc('declare_bet_outcome', {
      p_bet_id: betId,
      p_winning_option_ids: winningOptionIds,
      p_winning_user_ids: winningUserIds,
    });
    if (err) throw new Error(err.message);
    await fetchBets();
  }

  async function disputeOutcome(betId) {
    const { error: err } = await supabase.rpc('dispute_bet_outcome', { p_bet_id: betId });
    if (err) throw new Error(err.message);
    await fetchBets();
  }

  async function arbitrateOutcome(betId, { winningOptionIds = null, winningUserIds = null } = {}) {
    const { error: err } = await supabase.rpc('arbitrate_bet_outcome', {
      p_bet_id: betId,
      p_winning_option_ids: winningOptionIds,
      p_winning_user_ids: winningUserIds,
    });
    if (err) throw new Error(err.message);
    await fetchBets();
  }

  // On-demand detail reads — get_clubhouse_bets doesn't return per-participant
  // answer data. A future get_bet_detail(p_bet_id) RPC could replace these direct
  // table reads; not implemented here (UI-only pass, RLS already scopes the rows).
  async function fetchParticipants(betId) {
    const { data, error: err } = await supabase.from('p2p_bet_participants').select('user_id').match({ bet_id: betId, status: 'joined' });
    if (err || !data?.length) return { data, error: err };
    const { data: people } = await supabase.from('users').select('id, username').in('id', data.map(p => p.user_id));
    return { data: data.map(p => ({ ...p, username: people?.find(u => u.id === p.user_id)?.username })), error: null };
  }

  async function fetchAnswers(betId) {
    // A typed answer is kept with the person, picked options in a table of their own.
    const { data, error: err } = await supabase.from('p2p_bet_participants')
      .select('user_id, answer_text, p2p_bet_participant_answers(option_id)').eq('bet_id', betId);
    return { data: data?.map(({ p2p_bet_participant_answers: picked, ...a }) => ({ ...a, option_ids: (picked ?? []).map(o => o.option_id) })), error: err };
  }

  return {
    bets,
    openInvited,
    myOpenJoined,
    closedAwaitingDeclare,
    closedAwaitingResolution,
    disputed,
    history,
    loading,
    error,
    refetch: fetchBets,
    createBet,
    joinBet,
    declineBet,
    submitAnswer,
    closeBet,
    cancelBet,
    declareOutcome,
    disputeOutcome,
    arbitrateOutcome,
    fetchParticipants,
    fetchAnswers,
  };
}
