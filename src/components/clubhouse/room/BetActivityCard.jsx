import { Icon, IconCheckCircle } from '../../UiIcons';
import { stakeWords } from '../../../lib/betText';

const BODY = { fontFamily: 'Archivo, sans-serif' };

// Bet activity card: system message for bet/challenge create + resolve
export default function BetActivityCard({ msg, actionable, onTake, onPass, busy, onOpen, takeLabel }) {
  const ref = msg.betRef ?? {};
  const isResolved = ref.event === 'resolved';

  return (
    <div style={{ margin: '4px 0', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--rule)' }}>
    <button
      onClick={() => onOpen?.(ref)}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
        padding: '9px 12px', borderRadius: 8, cursor: 'pointer',
        background: 'transparent', border: 'none',
      }}
    >
      <span style={{ flexShrink: 0, display: 'flex', color: isResolved ? 'var(--positive)' : 'var(--accent)' }}>
        {isResolved ? <IconCheckCircle size={18} /> : <Icon name="swords" size={18} />}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', ...BODY, fontSize: 'var(--fs-body)', color: 'var(--paper)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {ref.question ?? msg.content}
        </span>
        {ref.stake_coins != null && (
          <span style={{ ...BODY, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>
            {stakeWords(ref.stake_coins)} · {isResolved ? 'resolved' : ref.event === 'taken' ? `${msg.username} took it` : 'new bet'}
          </span>
        )}
      </span>
      <span style={{ ...BODY, fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--accent)', flexShrink: 0 }}>VIEW</span>
    </button>
    {actionable && (
      <div style={{ display: 'flex', gap: 8, padding: '0 12px 10px' }}>
        <button
          onClick={onTake} disabled={busy}
          style={{ flex: 1, minHeight: 'var(--tap)', background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 6, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}
        >{takeLabel ?? `Take it · ${stakeWords(ref.stake_coins)}`}</button>
        <button
          onClick={onPass} disabled={busy}
          style={{ minHeight: 'var(--tap)', padding: '0 16px', background: 'transparent', color: 'var(--mute)', border: '1px solid var(--rule)', borderRadius: 6, ...BODY, fontSize: 'var(--fs-label)', cursor: 'pointer' }}
        >Pass</button>
      </div>
    )}
    </div>
  );
}
