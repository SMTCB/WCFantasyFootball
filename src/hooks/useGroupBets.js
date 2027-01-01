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
    circleId: cid, question, answerMode, targetMode, targetUserIds, options, stakeCoins, endsAt,
  }) {
    const { data, error: err } = await supabase.rpc('create_p2p_bet', {
      p_circle_id: cid,
      p_question: question,
      p_answer_mode: answerMode,
      p_allow_multiple_answers: false,
      p_target_mode: targetMode,
      p_target_user_ids: targetUserIds ?? null,
      p_options: options ?? null,
      p_stake_coins: stakeCoins,
      p_starts_at: null, // at once
      p_ends_at: endsAt,
    });
    if (err) throw new Error(err.message);
    await fetchBets();
    return data;
  }

  // A bet from one sentence (lib/oneTapBet), or a change to mine while no friend is in it.
  const asSent = bet => ({
    p_question: bet.question, p_my_answer: bet.myAnswer, p_options: bet.options, p_typed: bet.typed,
    p_stake_coins: bet.coins, p_target_user_ids: bet.people, p_ends_at: bet.endsAt,
  });
  async function putBet(cid, bet) {
    const { data, error: err } = await supabase.rpc('put_p2p_bet', { p_circle_id: cid, ...asSent(bet) });
    if (err) throw new Error(err.message);
    await fetchBets(true);
    return data;
  }

  // Who scores most in the next round of a league. Who makes it is in it.
  async function putRoundBet(cid, { leagueId, coins }) {
    const { data, error: err } = await supabase.rpc('put_round_p2p_bet', { p_circle_id: cid, p_league_id: leagueId, p_stake_coins: coins });
    if (err) throw new Error(err.message);
    await fetchBets(true);
    return data;
  }

  async function changeBet(betId, bet) {
    const { error: err } = await supabase.rpc('change_p2p_bet', { p_bet_id: betId, ...asSent(bet) });
    if (err) throw new Error(err.message);
    await fetchBets(true);
  }

  // My answer, which also puts me in the bet.
  async function answerBet(betId, { optionId = null, text = null }) {
    const { error: err } = await supabase.rpc('answer_p2p_bet', { p_bet_id: betId, p_option_id: optionId, p_answer_text: text });
    if (err) throw new Error(err.message);
    await fetchBets(true);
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

  async function confirmOutcome(betId) {
    const { data, error: err } = await supabase.rpc('confirm_p2p_bet', { p_bet_id: betId });
    if (err) throw new Error(err.message);
    await fetchBets();
    return data;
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

  const fetchParticipants = betId => supabase.rpc('p2p_bet_people', { p_bet_id: betId });

  /** Who had it right in a settled bet, and what they typed. */
  async function fetchRight(betId) {
    const [people, marks] = await Promise.all([fetchParticipants(betId),
      supabase.from('p2p_bet_participants').select('user_id, answer_text, is_winner').eq('bet_id', betId).eq('is_winner', true)]);
    if (people.error || marks.error) throw new Error('not read');
    const mark = new Map((marks.data ?? []).map(m => [m.user_id, m]));
    return (people.data ?? []).filter(p => mark.has(p.user_id)).map(p => ({ name: p.username, typed: mark.get(p.user_id).answer_text }));
  }

  // While a bet is open this gives my own answer only.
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
    putBet,
    putRoundBet,
    changeBet,
    answerBet,
    joinBet,
    declineBet,
    submitAnswer,
    closeBet,
    cancelBet,
    declareOutcome,
    confirmOutcome,
    disputeOutcome,
    arbitrateOutcome,
    fetchParticipants,
    fetchRight,
    fetchAnswers,
  };
}
