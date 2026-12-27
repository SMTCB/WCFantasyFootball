import { timeAgo } from '../../../lib/roomStream';
import BetActivityCard from './BetActivityCard';
import { MemberActivityRow } from './NewsRows';
import ReactionBar from './ReactionBar';

const BODY = { fontFamily: 'Archivo, sans-serif' };

// Message bubble. Tap a message you can delete to reveal a Delete button
// (works on touch; the old hover-only delete did not).
export default function MessageBubble({ msg, prevMsg, canDelete, selected, onSelect, onDelete, deleting, betAction, onOpenBet, reactions, pickerOpen, onTogglePicker, onReact, onOpenPaper }) {
  const showMeta = !prevMsg || prevMsg.kind === 'activity' || prevMsg.userId !== msg.userId;

  const bar = <ReactionBar reactions={reactions} open={pickerOpen} onToggleOpen={onTogglePicker} onReact={onReact} />;
  if (msg.kind === 'bet_activity') return <><BetActivityCard msg={msg} onOpen={onOpenBet} {...(betAction ?? {})} />{bar}</>;
  if (msg.kind === 'member_activity') return <><MemberActivityRow msg={msg} onOpenPaper={onOpenPaper} />{bar}</>;

  return (
    <div style={{ padding: showMeta ? '8px 0 2px' : '1px 0' }}>
      {showMeta && (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 2 }}>
          <span style={{ ...BODY, fontSize: 'var(--fs-micro)', fontWeight: 700, color: msg.isOwn ? 'var(--accent)' : 'var(--paper)' }}>
            {msg.username}
          </span>
          <span style={{ ...BODY, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{timeAgo(msg.createdAt)}</span>
        </div>
      )}
      <div
        role={canDelete ? 'button' : undefined}
        tabIndex={canDelete ? 0 : undefined}
        onClick={canDelete ? onSelect : undefined}
        onKeyDown={canDelete ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } } : undefined}
        style={{ cursor: canDelete ? 'pointer' : 'default', borderRadius: 6, background: selected ? 'var(--accent-soft)' : 'transparent', padding: selected ? '2px 6px' : 0 }}
      >
        <p style={{ margin: 0, ...BODY, fontSize: 'var(--fs-body)', color: 'var(--paper)', lineHeight: 1.45, wordBreak: 'break-word' }}>
          {msg.content}
        </p>
      </div>
      {bar}
      {selected && canDelete && (
        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button
            onClick={onDelete}
            disabled={deleting}
            style={{ minHeight: 'var(--tap)', padding: '0 14px', background: 'var(--danger)', color: 'var(--on-accent)', border: 'none', borderRadius: 6, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer' }}
          >
            {deleting ? 'Deleting…' : 'Delete message'}
          </button>
          <button
            onClick={onSelect}
            style={{ minHeight: 'var(--tap)', padding: '0 14px', background: 'transparent', color: 'var(--mute)', border: '1px solid var(--rule)', borderRadius: 6, ...BODY, fontSize: 'var(--fs-label)', cursor: 'pointer' }}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
