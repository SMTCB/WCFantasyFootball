import { useCallback, useState } from 'react';
import { supabase } from '../lib/supabase';
import { betError } from '../lib/betText';
import { readClubhousePeople } from './useClubhousePeople';
import { useToast } from './useToast';

const DISPUTED = 'Disputed. If the Clubhouse owner is not in this bet, they decide. Otherwise the coins come back in 7 days.';

// What the buttons of the Bets screen do. Some act at once, the others open a form first (`form`, drawn by BetForms).
export function useBetActions({ duels, groups, userId, refetchWallet }) {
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

  const rematch = async it => {
    if (it.kind === 'challenge') {
      return openNew('duel', { betType: it.bet_type, circleId: it.circle_id, stakeCoins: it.stake_coins, question: it.question ?? '',
        opponentId: it.challenger_id === userId ? it.opponent_id : it.challenger_id });
    }
    let targetIds = [];
    if (it.target_mode === 'selected_users') {
      const { data, error } = await supabase.from('p2p_bet_targets').select('user_id').eq('bet_id', it.id);
      if (error) return show('Could not open the old bet', 'error');
      targetIds = data.map(t => t.user_id);
    }
    return openNew('group', { circleId: it.circle_id, question: it.question, answerMode: it.answer_mode, stakeCoins: it.stake_coins, targetMode: it.target_mode, targetIds });
  };

  // The invite link of a bet: whoever opens it can take the bet and joins the clubhouse with it.
  const share = async it => {
    const url = `${window.location.origin}/bet/${it.id}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Take my bet', url });
      else { await navigator.clipboard.writeText(url); show('Link copied.', 'success'); }
    } catch { /* share sheet dismissed */ }
  };

  const ask = name => item => setForm({ name, item });
  const ACTIONS = {
    accept:       it => run(() => duels.acceptChallenge(it.id), 'Bet taken — your coins are on the table.'),
    decline:      it => run(() => duels.declineChallenge(it.id), 'Passed.'),
    claim:        it => run(() => duels.claimChallenge(it.id), 'Yours — now accept it to put your coins down.'),
    cancel:       it => run(() => duels.cancelChallenge(it.id), 'Cancelled — coins returned.'),
    confirm:      it => run(() => duels.confirmResult(it.id), 'Confirmed — coins settled.'),
    dispute:      it => run(() => duels.disputeResult(it.id), DISPUTED),
    declare:      ask('declare'),
    decide:       ask('decide'),
    join:         it => run(() => groups.joinBet(it.id), 'Joined — your coins are on the table.'),
    passGroup:    it => run(() => groups.declineBet(it.id), 'Passed.'),
    close:        it => run(() => groups.closeBet(it.id), 'Betting closed — now declare the result.'),
    confirmGroup: it => run(() => groups.confirmOutcome(it.id), gave => (gave.paid ? 'Everyone agrees — coins settled.' : 'Thanks. It pays as soon as everyone agrees.')),
    answer:       ask('answer'),
    declareGroup: ask('declareGroup'),
    decideGroup:  ask('decideGroup'),
    cancelGroup:  ask('cancelGroup'),
    disputeGroup: ask('disputeGroup'),
    share,
    rematch,
  };

  return {
    busy, form, openNew,
    closeForm: useCallback(() => setForm(null), []),
    act: (does, item) => ACTIONS[does](item),
    /** A new duel from the composer. True when it was sent. */
    put: ({ circleId, opponentId, stakeCoins, question }) => run(
      () => duels.createChallenge({ circleId, betType: 'freeform', opponentId, stakeCoins, question }),
      opponentId ? 'Bet sent.' : 'Bet opened to the whole clubhouse.',
    ),
    cancelGroup:  it => run(() => groups.cancelBet(it.id), 'Cancelled — coins returned.'),
    disputeGroup: it => run(() => groups.disputeOutcome(it.id), DISPUTED),
    /** For forms that show a refusal themselves: throws it. */
    submit: async (work, done) => {
      await work();
      if (done) show(done, 'success');
      refetchWallet();
    },
  };
}
