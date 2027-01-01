// Puts every bet in one of the four lists of the Bets screen: waiting on me, live, waiting for a
// result, settled. An entry's actions say what they do by name (`does`); useBetActions carries it out.
import { gwLabel, roundKey, timeUntil } from './betText';
import { hasEnding } from './resultCard';

const NONE = () => false;

const day = ms => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const settledAt = x => new Date(x.resolved_at ?? x.updated_at ?? x.created_at).getTime();
const TAKE = { label: 'Take it', kind: 'gold' };
const PASS = { label: 'Pass', kind: 'ghost' };
const PASS_GROUP = { ...PASS, does: 'passGroup' };
const CANCEL_GROUP = { label: 'Cancel', kind: 'danger', does: 'cancelGroup' };
/** What the maker of an open bet can do with it: change it until a friend is in, close it after that. */
const creatorActions = it => [
  { label: 'Share link', kind: 'ghost', does: 'share' },
  it.can_change ? { label: 'Change bet', kind: 'ghost', does: 'change' } : { label: 'Close', kind: 'ghost', does: 'close' },
  CANCEL_GROUP,
];
const DISPUTED = { tone: 'disputed', label: 'Disputed' };

/** `bets` comes from useAllBets, `totals` from useChallengeLiveTotals. `oneTap` says which Clubhouses answer with one tap,
 *  `points` what everybody has in the rounds being played (useRoundPoints). */
export function betLists(bets, { userId, myName = 'You', totals, clubName, isOwnerOf, oneTap = NONE, points = {} }) {
  const waiting = [];
  const live = [];
  const result = [];
  const settled = [];

  /** The best three of a round, and me: with the points as they are now, or as they were settled. */
  const standing = (b, now) => {
    const people = (b.people ?? []).map(p => ({ ...p, points: Number(now ? now.get(p.user_id) ?? 0 : p.points ?? NaN) })).sort((x, y) => y.points - x.points);
    if (people.some(p => Number.isNaN(p.points))) return '';
    return people.filter((p, i) => i < 3 || p.user_id === userId).map(p => `${p.user_id === userId ? 'you' : p.username ?? 'Someone'} ${p.points}`).join(' · ');
  };
  const other = c => (c.challenger_id === userId ? c.opponent_username : c.challenger_username) ?? 'Someone';
  const duel = c => {
    const sentence = c.bet_type === 'freeform' ? c.question : `Who scores more in ${gwLabel(c.matchday_id)}`;
    return {
      key: `c-${c.id}`, kind: 'challenge', item: c, circleId: c.circle_id, stake: c.stake_coins,
      sentence, other: other(c), faces: [other(c), myName],
      thread: { ref_kind: 'challenge', ref_id: c.id, question: sentence, stake_coins: c.stake_coins },
    };
  };
  const group = b => ({
    key: `b-${b.id}`, kind: 'bet', item: b, circleId: b.circle_id, stake: b.stake_coins,
    sentence: b.question, other: null, faces: [clubName(b.circle_id) ?? 'Clubhouse'],
    thread: { ref_kind: 'bet', ref_id: b.id, question: b.question, stake_coins: b.stake_coins },
  });

  for (const it of bets.incoming) {
    const offer = { note: it.message && `“${it.message}”`, from: it.created_at, deadline: it.expires_at };
    if (it.kind === 'challenge') {
      waiting.push({ ...duel(it), ...offer, lead: `${other(it)} bet you`, actions: [{ ...TAKE, does: 'accept' }, { ...PASS, does: 'decline' }] });
    } else if (it.kind === 'open_challenge') {
      waiting.push({ ...duel(it), ...offer, kind: 'open_challenge', faces: [it.challenger_username ?? '?'],
        lead: `${it.challenger_username ?? 'Someone'} opened it to anyone`, actions: [{ ...TAKE, does: 'claim' }] });
    } else if (it.matchday_id) {
      waiting.push({ ...group(it), from: it.created_at, deadline: it.ends_at, lead: `${it.participant_count || 'Nobody'} in so far · your own team plays`,
        actions: [{ label: "I'm in", kind: 'gold', does: 'join' }, PASS_GROUP] });
    } else if (oneTap(it.circle_id)) {
      const mine = it.creator_id === userId;
      const answers = it.options?.map(o => ({ label: o.label, kind: 'gold', does: 'tap', chosen: o.id })) ?? [{ label: 'Answer', kind: 'gold', does: 'answer' }];
      waiting.push({ ...group(it), from: it.created_at, deadline: it.ends_at,
        lead: mine ? 'Your bet. What do you say?' : `${it.participant_count || 'Nobody'} in so far`,
        actions: [...answers, ...(mine ? creatorActions(it) : [PASS_GROUP])] });
    } else {
      waiting.push({ ...group(it), lead: `${it.participant_count ?? 0} in · whole clubhouse`, from: it.created_at, deadline: it.ends_at,
        actions: [{ label: 'Join', kind: 'gold', does: 'join' }, PASS_GROUP] });
    }
  }

  for (const it of bets.live) {
    if (it.matchday_id && it.kind === 'bet') {
      live.push({ ...group(it), sub: ['you are in', `${it.participant_count ?? 0} in`, timeUntil(it.ends_at)].join(' · '),
        actions: it.creator_id === userId ? [CANCEL_GROUP] : [] });
    } else if (it.kind === 'bet' && oneTap(it.circle_id)) {
      live.push({ ...group(it), sub: [it.my_answer ? `you said ${it.my_answer}` : 'no answer from you yet', `${it.participant_count ?? 0} in`, it.ends_at && timeUntil(it.ends_at)].filter(Boolean).join(' · '),
        actions: [{ label: it.my_answer ? 'Change answer' : 'Answer', kind: 'ghost', does: 'answer' }, ...(it.creator_id === userId ? creatorActions(it) : [])] });
    } else if (it.kind === 'bet') {
      live.push({ ...group(it), sub: `${it.participant_count ?? 0} in${it.ends_at ? ` · ${timeUntil(it.ends_at)}` : ''}`,
        actions: [
          { label: 'Answer', kind: 'ghost', does: 'answer' },
          ...(it.creator_id === userId ? [
            { label: 'Share link', kind: 'ghost', does: 'share' },
            { label: 'Close', kind: 'ghost', does: 'close' },
            { label: 'Cancel', kind: 'danger', does: 'cancelGroup' },
          ] : []),
        ] });
    } else if (it.status === 'disputed') {
      result.push({ ...duel(it), sub: `vs ${other(it)}`, tag: DISPUTED });
    } else if (it.bet_type === 'gw_total') {
      live.push({ ...duel(it), sub: `vs ${other(it)} · ${gwLabel(it.matchday_id)}`, totals: totals.get(it.id) ?? null });
    } else if (!it.proposed_by) {
      live.push({ ...duel(it), sub: `vs ${other(it)}`, actions: [{ label: 'Declare result', kind: 'ghost', does: 'declare' }] });
    } else if (it.proposed_by === userId) {
      result.push({ ...duel(it), sub: `waiting for ${other(it)} to confirm` });
    } else {
      const said = it.proposed_winner_id == null ? 'a draw, stakes back'
        : it.proposed_winner_id === userId ? 'you won' : `${it.proposed_winner_username ?? other(it)} won`;
      waiting.push({ ...duel(it), lead: `${other(it)} says ${said}`, from: it.proposed_at, deadline: it.dispute_deadline,
        actions: [{ label: 'Confirm', kind: 'gold', does: 'confirm' }, { label: 'Dispute', kind: 'danger', does: 'dispute' }] });
    }
  }

  for (const it of bets.sent) {
    result.push({ ...duel(it), sub: it.opponent_id ? `waiting for ${other(it)} to take it` : 'open to anyone',
      actions: [{ label: 'Cancel', kind: 'ghost', does: 'cancel' }] });
  }
  for (const it of bets.awaitingOutcome) {
    if (it.matchday_id) { // the round is being played, and the app settles it
      live.push({ ...group(it), sub: standing(it, points[roundKey(it)]) || 'the round is being played' });
      continue;
    }
    const mine = it.creator_id === userId;
    const said = `The result: ${it.declared ?? 'nobody'}${it.answer_mode === 'multiple_choice' ? '' : ' had it right'}`;
    const object = { label: 'Dispute', kind: 'danger', does: 'disputeGroup' };
    // Everyone in it but the person who gave the result is asked whether it is right.
    if (it.declared_at && !mine && it.is_participant && !it.i_confirmed) {
      waiting.push({ ...group(it), lead: said, from: it.declared_at, deadline: it.objection_deadline,
        actions: [{ label: "That's right", kind: 'gold', does: 'confirmGroup' }, object] });
      continue;
    }
    const declare = (label, kind) => ({ label, kind, does: 'declareGroup' });
    const actions = mine ? [it.declared_at ? declare('Correct it', 'ghost') : declare('Declare result', 'gold')] : it.i_confirmed ? [object] : [];
    result.push({ ...group(it), actions,
      sub: it.declared_at ? `${said} · waiting for the others` : mine ? 'betting closed' : 'the creator declares the result' });
  }
  for (const it of bets.disputedBets) {
    const decides = isOwnerOf(it.circle_id) && !it.is_participant; // nobody decides about their own coins
    (decides ? waiting : result).push({ ...group(it), lead: 'Disputed — you decide', tag: decides ? null : DISPUTED,
      sub: it.dispute_deadline ? `coins back if nobody decides · ${timeUntil(it.dispute_deadline)}` : 'disputed',
      actions: decides ? [{ label: 'Decide', kind: 'purple', does: 'decideGroup' }] : [] });
  }
  for (const it of bets.ownerArbitration) {
    waiting.push({ ...duel(it), faces: [it.challenger_username ?? '?', it.opponent_username ?? '?'],
      lead: `${it.challenger_username} and ${it.opponent_username} disagree — you decide`,
      actions: [{ label: 'Decide', kind: 'purple', does: 'decide' }] });
  }

  for (const it of [...bets.history].sort((a, b) => settledAt(b) - settledAt(a))) {
    const again = { label: 'Rematch', kind: 'ghost', does: 'rematch' };
    const ending = hasEnding(it) ? [{ label: 'Share', kind: 'ghost', does: 'shareResult' }] : [];
    if (it.kind === 'bet' && it.matchday_id) {
      settled.push({ ...group(it), actions: ending, sub: [it.declared_at && standing(it), day(settledAt(it))].filter(Boolean).join(' · '),
        tag: it.i_was_right ? { tone: 'won', label: 'You scored most' } : { tone: 'returned', label: it.declared_at ? 'Settled' : it.stake_coins ? 'Returned' : 'Cancelled' } });
      continue;
    }
    if (it.kind === 'bet') {
      settled.push({ ...group(it), actions: [again, ...ending], sub: day(settledAt(it)), tag: oneTap(it.circle_id) && it.i_was_right ? { tone: 'won', label: 'You were right' } : { tone: 'returned', label: it.status === 'cancelled' ? (it.stake_coins ? 'Returned' : 'Cancelled') : 'Settled' } });
      continue;
    }
    const won = it.winner_id === userId;
    const lost = it.status === 'resolved' && !!it.winner_id && !won;
    settled.push({ ...duel(it), actions: it.opponent_id ? [again, ...ending] : [], sub: `vs ${other(it)} · ${day(settledAt(it))}`,
      tag: won ? { tone: 'won', label: 'Won' } : lost ? { tone: 'lost', label: 'Lost' } : { tone: 'returned', label: it.status === 'declined' ? 'Passed' : 'Returned' },
      amount: won ? it.stake_coins : lost ? -it.stake_coins : null,
      totals: it.bet_type === 'gw_total' ? totals.get(it.id) ?? null : null });
  }

  return { waiting, live, result, settled };
}

/** How my duels went: coins won or lost, and how many of the decided ones I won. */
export function duelRecord(history, userId) {
  const decided = history.filter(c => c.kind === 'challenge' && c.status === 'resolved' && c.winner_id);
  const won = decided.filter(c => c.winner_id === userId);
  return {
    played: decided.length,
    won: won.length,
    net: decided.reduce((sum, c) => sum + (c.winner_id === userId ? c.stake_coins : -c.stake_coins), 0),
  };
}
