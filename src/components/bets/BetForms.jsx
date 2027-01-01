import ConfirmModal from '../ConfirmModal';
import ShareResult from '../ShareResult';
import { ArbitrationModal, DeclareResultModal } from './DuelResultModals';
import { ArbitrateOutcomeModal, DeclareOutcomeModal } from './BetOutcomeModal';
import { CreateChallengeModal } from './CreateChallengeModal';
import { CreateGroupBetModal } from './CreateGroupBetModal';
import OneTapSheet from './OneTapSheet';
import { SubmitAnswerModal } from './SubmitAnswerModal';

// The form that is open on the Bets screen, if any. `actions` comes from useBetActions.
export default function BetForms({ actions, duels, groups, userId, wallet, clubName, oneTap }) {
  const { form, closeForm: onClose, submit } = actions;
  if (!form) return null;
  const { name, item } = form;
  const reads = { fetchParticipants: groups.fetchParticipants, fetchAnswers: groups.fetchAnswers };
  const fresh = { onClose, wallet, circleId: item.circleId, circleName: clubName(item.circleId), currentUserId: userId, members: item.members };
  const sheet = { onClose, circleId: item.circleId, people: item.members, userId, balance: wallet?.balance };
  const sure = work => { onClose(); work(item); };

  switch (name) {
    case 'duel':
      return <CreateChallengeModal {...fresh} onCreate={args => submit(() => duels.createChallenge(args))} footballLeagues={item.leagues}
        forcedBetType={item.betType} initialOpponentId={item.opponentId} initialStakeCoins={item.stakeCoins} initialQuestion={item.question} />;
    case 'group':
      if (oneTap(item.circleId)) {
        return <OneTapSheet {...sheet} onPut={bet => submit(() => groups.putBet(item.circleId, bet), 'On the table.')}
          bet={item.question && { question: item.question, options: item.options, typed: item.answerMode === 'freeform_text', coins: item.stakeCoins, people: item.targetIds?.length ? item.targetIds : null }} />;
      }
      return <CreateGroupBetModal {...fresh} onCreate={args => submit(() => groups.createBet(args))}
        initialTargetMode={item.targetMode ?? 'whole_clubhouse'} initialTargetIds={item.targetIds}
        initialQuestion={item.question} initialAnswerMode={item.answerMode} initialStakeCoins={item.stakeCoins} />;
    case 'change': {
      const b = item.bet;
      return <OneTapSheet {...sheet} title="Change your bet" label="Save" put={b.my_answer ? b.stake_coins : 0} onPut={bet => submit(() => groups.changeBet(b.id, bet), 'Changed.')}
        bet={{ question: b.question, options: b.options?.map(o => o.label), typed: !b.options, mine: b.my_answer, coins: b.stake_coins, people: item.targetIds.length ? item.targetIds : null, endsAt: b.ends_at }} />;
    }
    case 'declare':
      return <DeclareResultModal challenge={item} userId={userId} onClose={onClose}
        onSubmit={winnerId => submit(() => duels.declareResult(item.id, winnerId), 'Result declared — waiting for them to confirm.')} />;
    case 'decide':
      return <ArbitrationModal challenge={item} onClose={onClose}
        onSubmit={winnerId => submit(() => duels.arbitrateResult(item.id, winnerId), winnerId ? 'Decided — coins settled.' : 'Called off — both stakes returned.')} />;
    case 'answer':
      return <SubmitAnswerModal bet={item} userId={userId} fetchAnswers={groups.fetchAnswers} onClose={onClose}
        onSubmit={(id, payload) => submit(() => (oneTap(item.circle_id)
          ? groups.answerBet(id, { optionId: payload.optionIds?.[0], text: payload.answerText }) : groups.submitAnswer(id, payload)), 'Answer in.')} />;
    case 'declareGroup':
      return <DeclareOutcomeModal bet={item} {...reads} onClose={onClose}
        onSubmit={(id, payload) => submit(() => groups.declareOutcome(id, payload), 'Result declared — it pays when everyone agrees, or in 24 hours.')} />;
    case 'decideGroup':
      return <ArbitrateOutcomeModal bet={item} {...reads} onClose={onClose}
        onSubmit={(id, payload) => submit(() => groups.arbitrateOutcome(id, payload), 'Decided — coins settled.')} />;
    case 'cancelGroup':
      return <ConfirmModal title="Cancel this bet?" body="Everyone who joined gets their coins back." confirmLabel="Cancel bet" cancelLabel="Keep it" danger
        onConfirm={() => sure(actions.cancelGroup)} onCancel={onClose} />;
    case 'disputeGroup':
      return <ConfirmModal title="Dispute this result?" body="The Clubhouse owner makes the final call, unless they are in the bet themselves. If nobody decides within 7 days, everyone gets their coins back."
        confirmLabel="Dispute" cancelLabel="Never mind" danger onConfirm={() => sure(actions.disputeGroup)} onCancel={onClose} />;
    case 'result':
      return <ShareResult card={item.card} title={item.title} onClose={onClose} />;
    default:
      return null;
  }
}
