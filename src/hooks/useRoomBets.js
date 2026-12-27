import { useState } from 'react';
import { betError } from '../lib/betText';
import { useChallenges } from './useChallenges';
import { useGroupBets } from './useGroupBets';

// Bets in the Room: take or pass on a card, and the ones that wait for my answer (C-08).
export function useRoomBets(userId, circleId, setError) {
  const { incoming, acceptChallenge, declineChallenge, createChallenge } = useChallenges(userId, circleId);
  const { openInvited, joinBet, declineBet, createBet } = useGroupBets(userId, circleId);
  const [busy, setBusy] = useState(false);

  const waiting = [
    ...openInvited.map(b => ({ id: b.id, kind: 'bet', question: b.question, stake: b.stake_coins })),
    ...incoming.map(c => ({ id: c.id, kind: 'challenge', question: c.question ?? c.message, stake: c.stake_coins })),
  ];
  const run = async (answer, id) => {
    setBusy(true); setError('');
    try { await answer(id); } catch (err) { setError(betError(err.message)); }
    finally { setBusy(false); }
  };
  const take = b => run(b.kind === 'bet' ? joinBet : acceptChallenge, b.id);
  const pass = b => run(b.kind === 'bet' ? declineBet : declineChallenge, b.id);

  // A card is actionable only while the bet still waits for this person's answer.
  const actionFor = msg => {
    const ref = msg.betRef;
    if (msg.kind !== 'bet_activity' || ref?.event !== 'created') return null;
    const bet = waiting.find(b => b.id === ref.ref_id && (b.kind === 'bet') === (ref.ref_kind === 'bet'));
    return bet ? { actionable: true, busy, onTake: () => take(bet), onPass: () => pass(bet) } : null;
  };
  return { waiting, busy, take, actionFor, createChallenge, createBet };
}
