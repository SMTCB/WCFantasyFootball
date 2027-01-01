// Small building blocks of the bets screens: the drawer, coins, avatars, rows to pick from.
import BottomSheet from '../shared/BottomSheet';
import { Icon } from '../UiIcons';
import { MONO, HEAD, MEMBER_COLORS } from './look';

// Every bet drawer (declare, arbitrate, create, answer, outcome, pick a kind) uses the
// shared sheet so backdrop, focus, Escape and safe-area handling live in one place (S16, M0-BOTTOMSHEET).
export function BetSheet({ onClose, maxWidth = 480, padBottom = 18, children }) {
  return (
    <BottomSheet onClose={onClose} maxWidth={maxWidth} maxHeight="90vh" contentStyle={{ width: '100%', padding: `6px 24px ${padBottom}px` }}>
      {children}
    </BottomSheet>
  );
}

// ── Coin icon ─────────────────────────────────────────────────────────────────
export function Ci({ size = 'md' }) {
  const dim = { xl: 26, lg: 20, md: 15, sm: 11 }[size] ?? 15;
  const fs  = { xl: 13, lg: 10, md: 7.5, sm: 5.5 }[size] ?? 7.5;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      borderRadius: '50%', background: 'var(--gold)',
      color: 'var(--on-accent)', ...HEAD, boxShadow: 'inset 0 -1px 0 rgba(0,0,0,.2)',
      flexShrink: 0, width: dim, height: dim, fontSize: fs, lineHeight: 1,
    }}>C</span>
  );
}

export function CoinAmt({ amount, size = 'md', color }) {
  const fs  = { xl: 34, lg: 20, md: 15, sm: 12 }[size] ?? 15;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: size === 'sm' ? 3 : 5 }}>
      <Ci size={size} />
      <span className="num" style={{ ...HEAD, color: color ?? 'var(--gold)', fontSize: fs, lineHeight: 1 }}>
        {typeof amount === 'number' ? amount.toLocaleString() : amount}
      </span>
    </span>
  );
}

/** What a bet is for, small: coins, or nothing but being right. */
export function Stake({ coins }) {
  return coins ? <CoinAmt amount={coins} size="sm" color="var(--gold-text)" /> : <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>just to be right</span>;
}

export function CheckDot({ selected }) {
  return (
    <span style={{
      width: 16, height: 16, borderRadius: 4, flexShrink: 0,
      border: `1.5px solid ${selected ? 'var(--gold)' : 'var(--rule)'}`,
      background: selected ? 'var(--gold)' : 'transparent',
      display: 'grid', placeItems: 'center', ...MONO, fontSize: 'var(--fs-micro)', color: 'var(--on-accent)', lineHeight: 1,
    }}>
      {selected && '✓'}
    </span>
  );
}

export function MemberAvatar({ username, index, size = 28 }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      background: MEMBER_COLORS[index % MEMBER_COLORS.length],
      display: 'grid', placeItems: 'center',
      ...HEAD, fontSize: size * 0.4, color: 'var(--on-accent)',
    }}>
      {(username?.[0] ?? '?').toUpperCase()}
    </div>
  );
}

export function RadioDot({ selected }) {
  return (
    <span style={{
      width: 16, height: 16, borderRadius: '50%', flexShrink: 0,
      border: `1.5px solid ${selected ? 'var(--gold)' : 'var(--rule)'}`,
      display: 'grid', placeItems: 'center',
    }}>
      {selected && <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--gold)' }} />}
    </span>
  );
}

export function PickerRow({ selected, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={!!selected}
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%',
        padding: '9px 11px', borderRadius: 'var(--radius)', cursor: 'pointer', textAlign: 'left',
        minHeight: 44, boxSizing: 'border-box', touchAction: 'manipulation',
        background: selected ? 'var(--gbg)' : 'var(--elev)',
        border: `1px solid ${selected ? 'var(--gold)' : 'var(--rule)'}`,
      }}
    >
      {children}
    </button>
  );
}

export function Chip({ selected, onClick, children }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '7px 13px', borderRadius: 100, cursor: 'pointer',
        background: selected ? 'var(--gold)' : 'var(--elev)',
        border: `1px solid ${selected ? 'var(--gold)' : 'var(--rule)'}`,
        color: selected ? 'var(--on-accent)' : 'var(--text)',
        fontSize: 'var(--fs-label)', fontWeight: 600, whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  );
}

// ── Win-streak pill — hidden at 0-1, same visual language as H2HSheet's StreakBadge
export function StreakPill({ streak }) {
  if (!streak || streak.type !== 'win' || streak.count < 2) return null;
  return (
    <span
      style={{
        fontSize: 'var(--fs-label)', fontWeight: 600, color: 'var(--gold-text)', background: 'rgba(184,114,14,.14)',
        border: '1px solid rgba(184,114,14,.4)', borderRadius: 4, padding: '3px 7px',
      }}
    ><Icon name="flame" /> {streak.count}-win streak</span>
  );
}

