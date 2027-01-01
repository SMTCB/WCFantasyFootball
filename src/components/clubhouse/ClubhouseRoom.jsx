import { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { lazyPage } from '../../lib/lazyPage';
import { useClubhouseContext } from '../../context/ClubhouseContext';
import { useAuth } from '../../hooks/useAuth';
import { useClubhouseChat } from '../../hooks/useClubhouseChat';
import { useRoomBets } from '../../hooks/useRoomBets';
import { useRoomChannel } from '../../hooks/useRoomChannel';
import { useRoomHeight } from '../../hooks/useRoomHeight';
import { useRoomReactions } from '../../hooks/useRoomReactions';
import { useWallet } from '../../hooks/useWallet';
import { roomStream } from '../../lib/roomStream';
import { scrollInside } from '../../lib/scrollInside';
import BetThread from '../BetThread';
import { LoadingRows } from '../Skeleton';
import { IconClose } from '../UiIcons';
import ErrorState from '../ui/ErrorState';
import MessageBubble from './room/MessageBubble';
import { ActivityRow } from './room/NewsRows';
import OpenBets from './room/OpenBets';
import RoomComposer from './room/RoomComposer';

// The create-a-bet sheet lives in the shared bet kit; load it only when someone taps the dice.
const SubmitAnswerModal = lazyPage(() => import('../bets/SubmitAnswerModal').then(m => ({ default: m.SubmitAnswerModal })));
const NewBetModal = lazyPage(() => import('../bets/NewBetModal').then(m => ({ default: m.NewBetModal })));

const BODY = { fontFamily: 'Archivo, sans-serif' };

// The Room: one stream of chat, bets and activity.
// layout 'rail' = desktop side panel on Home; 'full' = the whole Room view.
export default function ClubhouseRoom({ circleId, members, activeCircle, feed = [], onEnterLeague, onOpenPaper, layout = 'full', anchorRef = null, onExpand, focusMessageId = null, onFocusDone }) {
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [pickerId, setPickerId] = useState(null);
  const [flashId, setFlashId] = useState(null);
  const [showBet, setShowBet] = useState(false);
  const [threadRef, setThreadRef] = useState(null);

  const isRail = layout === 'rail';
  const isOwner = activeCircle?.role === 'owner';
  const { user } = useAuth();
  const { wallet } = useWallet(user?.id);
  const { competitions } = useClubhouseContext();
  const bets = useRoomBets(user?.id, circleId, setError);

  const channel = useRoomChannel(circleId);
  const { channelId } = channel;
  const { messages, loading: reading, failed: unread, retry, sendMessage, deleteMessage } = useClubhouseChat(channelId);
  const { byMessage: reactionsByMessage, toggle: toggleReaction } = useRoomReactions(channelId, user?.id);
  const { pinned, stream } = useMemo(() => roomStream(messages, feed, members), [messages, feed, members]);
  const allItems = useMemo(() => [...pinned, ...stream], [pinned, stream]);
  const loading = channel.loading || reading;
  const failed = !loading && (channel.failed || unread);
  const empty = !loading && !failed && allItems.length === 0;

  const scrollEndRef = useRef(null);
  const heldId = useRef(focusMessageId); // the item a notice opened, until the manager moves or writes
  const { rootRef, fillH, userMoved } = useRoomHeight(!isRail, anchorRef, () => { heldId.current = null; });

  // Stand on the item a notice opened, otherwise on the newest. A jump, not a glide: Safari
  // drops a glide when the Room is resized meanwhile, and stayed on the oldest messages.
  const stand = () => {
    const item = heldId.current && document.getElementById(`msg-${heldId.current}`);
    scrollInside(item || scrollEndRef.current, { block: item ? 'center' : 'end', behavior: 'auto' });
  };
  useEffect(() => { stand(); }, [stream.length]);
  // The Room gets its final height after it opens
  useEffect(() => { if (!userMoved.current) stand(); }, [fillH]);

  // The item a notice opened lights up briefly.
  useEffect(() => {
    if (!focusMessageId || messages.length === 0) return;
    if (allItems.some(i => i.id === focusMessageId)) setFlashId(focusMessageId);
    onFocusDone?.();
  }, [focusMessageId, messages.length, allItems, onFocusDone]);

  useEffect(() => {
    if (!flashId) return;
    const t = setTimeout(() => setFlashId(null), 2500);
    return () => clearTimeout(t);
  }, [flashId]);

  async function react(messageId, emoji) {
    setError('');
    try { await toggleReaction(messageId, emoji); setPickerId(null); }
    catch { setError('Could not add that reaction. Try again.'); }
  }

  async function handleSend(text) {
    setError('');
    heldId.current = null;
    try { await sendMessage(text); return true; }
    catch (err) {
      console.error('send failed', err);
      setError('Message not sent. Check your connection and tap Send to try again.');
      return false;
    }
  }

  async function handleDelete(id) {
    setDeletingId(id);
    setError('');
    try {
      await deleteMessage(id);
      setSelectedId(null);
    } catch (err) {
      console.error('delete failed', err);
      setError('Could not delete that message. Try again.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div
      ref={rootRef}
      className={isRail ? undefined : 'room-full'}
      style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', ...(isRail ? { height: '100%' } : fillH ? { height: fillH } : {}) }}
    >
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--rule)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--paper)' }}>The Room</div>
        {onExpand && (
          <button className="hit-44" onClick={onExpand}
            style={{ background: 'transparent', border: 'none', color: 'var(--accent)', ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', padding: '2px 4px' }}>
            Open
          </button>
        )}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 16px', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {loading && <LoadingRows rows={3} />}
        {failed && <ErrorState title="Could not load the Room" onRetry={channel.failed ? channel.retry : retry} />}
        {empty && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', ...BODY, fontSize: 'var(--fs-body)', color: 'var(--mute)', textAlign: 'center', padding: '32px 0' }}>
            Nothing here yet. Say hello to start the Room.
          </div>
        )}
        {[...pinned.map(item => ({ item, prev: null })), ...stream.map((item, i) => ({ item, prev: stream[i - 1] ?? null }))].map(({ item, prev }) => item.kind === 'activity' ? (
          <ActivityRow key={`a-${item.id}`} entry={item} onEnter={onEnterLeague} />
        ) : (
          <div key={item.id} id={`msg-${item.id}`} style={{ borderRadius: 8, background: flashId === item.id ? 'var(--accent-soft)' : 'transparent', transition: 'background 0.6s' }}>
          <MessageBubble
            msg={item}
            prevMsg={prev}
            canDelete={item.kind !== 'bet_activity' && (isOwner || item.isOwn)}
            selected={selectedId === item.id}
            onSelect={() => setSelectedId(selectedId === item.id ? null : item.id)}
            onDelete={() => handleDelete(item.id)}
            deleting={deletingId === item.id}
            betAction={bets.actionFor(item)}
            onOpenBet={setThreadRef}
            reactions={reactionsByMessage.get(item.id)}
            pickerOpen={pickerId === item.id}
            onTogglePicker={() => setPickerId(pickerId === item.id ? null : item.id)}
            onReact={(emoji) => react(item.id, emoji)}
            onOpenPaper={onOpenPaper}
          />
          </div>
        ))}
        <div ref={scrollEndRef} />
      </div>

      <OpenBets bets={bets.waiting} busy={bets.busy} onTake={bets.take} />

      {error && (
        <div role="alert" style={{ padding: '8px 16px', background: 'var(--card)', borderTop: '1px solid var(--rule)', ...BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span>{error}</span>
          <button className="hit-44" onClick={() => setError('')} aria-label="Dismiss"
            style={{ background: 'transparent', border: 'none', color: 'var(--mute)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
            <IconClose size={14} />
          </button>
        </div>
      )}

      <RoomComposer ready={!!channelId} onSend={handleSend} onBet={() => setShowBet(true)} />
      {threadRef && (
        <BetThread channelId={channelId} userId={user?.id} betRef={threadRef} onClose={() => setThreadRef(null)} />
      )}
      {bets.answering && (
        <Suspense fallback={null}>
          <SubmitAnswerModal bet={bets.answering} onClose={bets.stopAnswering} onSubmit={bets.answer} />
        </Suspense>
      )}
      {showBet && (
        <Suspense fallback={null}>
          <NewBetModal
            onClose={() => setShowBet(false)}
            onCreateChallenge={bets.createChallenge}
            onCreateBet={bets.createBet}
            onPutBet={bets.byAnswer ? bets.putBet : null}
            onPutRound={bets.putRound}
            wallet={wallet}
            circleId={circleId}
            circleName={activeCircle?.name}
            currentUserId={user?.id}
            members={members}
            footballLeagues={competitions?.football}
            betsEnabled={!!activeCircle?.p2p_betting_enabled}
          />
        </Suspense>
      )}
    </div>
  );
}
