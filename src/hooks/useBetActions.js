import { useCallback, useState } from 'react';
import { supabase } from '../lib/supabase';
import { track } from '../lib/analytics';
import { betError, betMessage, stakeWords } from '../lib/betText';
import { betCard } from '../lib/resultCard';
import { readClubhousePeople } from './useClubhousePeople';
import { useToast } from './useToast';

const DISPUTED = 'Disputed. If the Clubhouse owner is not in this bet, they decide. Otherwise the coins come back in 7 days.';

// What the buttons of the Bets screen do. Some act at once, the others open a form first (`form`, drawn by BetForms).
export function useBetActions({ duels, groups, userId, refetchWallet, clubName }) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null); // { name, item }

  // `done` is what to say afterwards, or makes that from what the work gave back.
  const run = async (work, done) => {
    setBusy(true);
    try {
      const gave = await work();
      show(typeof done === 'function' ? done(gave) : done, 'success');
      refetchWallet();
      return true;
    } catch (e) {
      show(betError(e.message), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  // The forms for a new bet need the people of the Clubhouse; a duel over a round also its leagues.
  const openNew = useCallback(async (name, seed) => {
    try {
      const [members, comp] = await Promise.all([
        readClubhousePeople(seed.circleId),
        seed.betType === 'gw_total' ? supabase.rpc('get_clubhouse_competitions', { p_circle_id: seed.circleId }) : {},
      ]);
      if (comp.error || comp.data?.error) throw new Error('leagues not read');
      setForm({ name, item: { ...seed, members, leagues: comp.data?.football ?? [] } });
    } catch {
      show('Could not open the form. Please try again.', 'error');
    }
  }, [show]);

  // Who a bet is for, when that is not the whole Clubhouse. Null = could not be read.
  const peopleOf = async it => {
    if (it.target_mode !== 'selected_users') return [];
    const { data, error } = await supabase.from('p2p_bet_targets').select('user_id').eq('bet_id', it.id);
    return error ? null : data.map(t => t.user_id);
  };

  const change = async it => {
    const targetIds = await peopleOf(it);
    if (!targetIds) return show('Could not open the bet', 'error');
    return openNew('change', { circleId: it.circle_id, bet: it, targetIds });
  };

  const rematch = async it => {
    if (it.kind === 'challenge') {
      return openNew('duel', { betType: it.bet_type, circleId: it.circle_id, stakeCoins: it.stake_coins, question: it.question ?? '',
        opponentId: it.challenger_id === userId ? it.opponent_id : it.challenger_id });
    }
    const targetIds = await peopleOf(it);
    if (!targetIds) return show('Could not open the old bet', 'error');
    return openNew('group', { circleId: it.circle_id, question: it.question, answerMode: it.answer_mode, stakeCoins: it.stake_coins, targetMode: it.target_mode, targetIds, options: it.options?.map(o => o.label) });
  };

  // The invite link of a bet: whoever opens it can take the bet and joins the clubhouse with it.
  const share = async it => {
    const url = `${window.location.origin}/bet/${it.id}`;
    const text = betMessage(it);
    const how = navigator.share ? 'menu' : 'copied';
    try {
      if (navigator.share) await navigator.share({ title: it.question, text, url });
      else { await navigator.clipboard.writeText(`${text}\n${url}`); show('Bet and link copied.', 'success'); }
      track('bet_link_shared', { how });
    } catch { /* share sheet dismissed */ }
  };

  // How a settled bet ended, as a picture to send to a chat.
  const ending = async it => {
    const right = it.kind === 'bet' && !it.matchday_id ? await groups.fetchRight(it.id) : [];
    return { name: 'result', item: { card: betCard(it, { clubhouse: clubName(it.circle_id) ?? 'Clubhouse', right }) } };
  };
  const shareResult = async it => {
    try { setForm(await ending(it)); } catch { show('Could not make the picture. Please try again.', 'error'); }
  };
  // The moment a bet pays is the moment to tell the group. Asked once, and never in the way: no picture, no question.
  const tellTheGroup = async it => {
    try {
      const form = await ending(it);
      setForm({ ...form, item: { ...form.item, title: 'It is settled. Tell the group?' } });
    } catch { /* it is paid, and can be shared from the settled bets */ }
  };

  /** For forms that show a refusal themselves: throws it. */
  const submit = async (work, done) => {
    await work();
    if (done) show(done, 'success');
    refetchWallet();
  };

  const ask = name => item => setForm({ name, item });
  const ACTIONS = {
    accept:       it => run(() => duels.acceptChallenge(it.id), 'Bet taken — your coins are on the table.'),
    decline:      it => run(() => duels.declineChallenge(it.id), 'Passed.'),
    claim:        it => run(() => duels.claimChallenge(it.id), 'Yours — now accept it to put your coins down.'),
    cancel:       it => run(() => duels.cancelChallenge(it.id), 'Cancelled — coins returned.'),
    confirm:      async it => {
      const sure = await run(() => duels.confirmResult(it.id), 'Confirmed — coins settled.');
      if (sure && it.proposed_winner_id) await tellTheGroup({ ...it, winner_id: it.proposed_winner_id });
    },
    dispute:      it => run(() => duels.disputeResult(it.id), DISPUTED),
    declare:      ask('declare'),
    decide:       ask('decide'),
    join:         it => run(() => groups.joinBet(it.id), it.matchday_id ? `You are in: ${stakeWords(it.stake_coins)}.` : 'Joined — your coins are on the table.'),
    tap:          (it, optionId) => run(() => groups.answerBet(it.id, { optionId }), it.is_participant ? 'Answer changed.' : `You are in: ${stakeWords(it.stake_coins)}.`),
    passGroup:    it => run(() => groups.declineBet(it.id), 'Passed.'),
    close:        it => run(() => groups.closeBet(it.id), 'Betting closed — now declare the result.'),
    confirmGroup: async it => {
      let paid;
      await run(() => groups.confirmOutcome(it.id), gave => { paid = gave.paid; return paid ? 'Everyone agrees — coins settled.' : 'Thanks. It pays as soon as everyone agrees.'; });
      if (paid) await tellTheGroup(it);
    },
    answer:       ask('answer'),
    declareGroup: ask('declareGroup'),
    decideGroup:  ask('decideGroup'),
    cancelGroup:  ask('cancelGroup'),
    disputeGroup: ask('disputeGroup'),
    share,
    shareResult,
    change,
    rematch,
  };

  return {
    busy, form, openNew,
    closeForm: useCallback(() => setForm(null), []),
    act: (does, item, chosen) => ACTIONS[does](item, chosen),
    /** A new duel from the composer. True when it was sent. */
    put: ({ circleId, opponentId, stakeCoins, question }) => run(
      () => duels.createChallenge({ circleId, betType: 'freeform', opponentId, stakeCoins, question }),
      opponentId ? 'Bet sent.' : 'Bet opened to the whole clubhouse.',
    ),
    cancelGroup:  it => run(() => groups.cancelBet(it.id), 'Cancelled — coins returned.'),
    disputeGroup: it => run(() => groups.disputeOutcome(it.id), DISPUTED),
    submit,
    putOnTable: (circleId, bet) => submit(() => groups.putBet(circleId, bet), 'On the table.'),
    putRound: (circleId, bet) => submit(() => groups.putRoundBet(circleId, bet), `You are in: ${stakeWords(bet.coins)}.`),
  };
}
