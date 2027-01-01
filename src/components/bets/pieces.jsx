// The small parts of the Bets screen's lists: buttons, headings, faces, tags, the time left, the score.
import Card from '../ui/Card';
import { MemberAvatar } from './parts';
import { timeUntil } from '../../lib/betText';

export function Btn({ kind = 'ghost', onClick, disabled, children, small }) {
  const styles = {
    primary: { background: 'var(--accent)', color: 'var(--on-accent)', border: '1px solid var(--accent)' },
    gold:    { background: 'var(--gold)', color: 'var(--on-accent)', border: '1px solid var(--gold)' },
    ghost:   { background: 'transparent', color: 'var(--text)', border: '1px solid var(--rule)' },
    danger:  { background: 'transparent', color: 'var(--neg)', border: '1px solid var(--neg)' },
    purple:  { background: 'transparent', color: 'var(--purple)', border: '1px solid var(--purple)' },
    link:    { background: 'transparent', color: 'var(--accent)', border: '1px solid transparent' },
  }[kind];
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      style={{
        ...styles, minHeight: small ? 36 : 'var(--tap)', padding: small ? '0 10px' : '0 14px',
        borderRadius: 'var(--radius)', fontSize: 'var(--fs-label)', fontWeight: 700,
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1, whiteSpace: 'nowrap',
      }}>{children}</button>
  );
}

/** A ready-made bet. */
export function Chip({ onClick, children }) {
  return (
    <button type="button" onClick={onClick} className="hit-44"
      style={{ minHeight: 32, padding: '0 11px', borderRadius: 100, border: '1px solid var(--rule)', background: 'var(--elev)', color: 'var(--text2)', fontSize: 'var(--fs-micro)', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
      {children}
    </button>
  );
}

export function SectionHead({ title, count, tone }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 9px' }}>
      {tone === 'live' && <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--neg)' }} />}
      <h2 style={{ margin: 0, fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--text)' }}>{title}</h2>
      {count > 0 && (
        <span className="num" style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, padding: '1px 8px', borderRadius: 100, background: 'var(--gbg)', color: 'var(--gold-text)' }}>{count}</span>
      )}
    </div>
  );
}

export function Empty({ children }) {
  return (
    <Card padded={false} style={{ padding: '14px 16px', fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
      {children}
    </Card>
  );
}

function nameIndex(name) {
  let h = 0;
  for (const ch of name ?? '?') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

export function Faces({ names }) {
  return (
    <div style={{ display: 'flex', flexShrink: 0 }}>
      {names.slice(0, 2).map((n, i) => (
        <div key={i} style={{ marginLeft: i ? -8 : 0, borderRadius: '50%', boxShadow: '0 0 0 2px var(--card)' }}>
          <MemberAvatar username={n} index={nameIndex(n)} size={30} />
        </div>
      ))}
    </div>
  );
}

export function Tag({ tone, children }) {
  const t = {
    won:      { background: 'var(--pbg)', color: 'var(--pos)' },
    lost:     { background: 'var(--nbg)', color: 'var(--neg)' },
    returned: { background: 'var(--elev)', color: 'var(--mute)' },
    disputed: { background: 'rgba(140,73,201,.10)', color: 'var(--purple)' },
  }[tone] ?? { background: 'var(--elev)', color: 'var(--mute)' };
  return <span style={{ ...t, fontSize: 'var(--fs-micro)', fontWeight: 700, padding: '2px 8px', borderRadius: 100, whiteSpace: 'nowrap' }}>{children}</span>;
}

export function DeadlineBar({ from, to }) {
  if (!to) return null;
  const start = new Date(from ?? Date.now()).getTime();
  const end = new Date(to).getTime();
  const left = Math.max(0, Math.min(1, (end - Date.now()) / Math.max(1, end - start)));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, height: 4, borderRadius: 2, background: 'var(--elev)', overflow: 'hidden' }}>
        <div style={{ width: `${left * 100}%`, height: '100%', background: left < 0.2 ? 'var(--neg)' : 'var(--gold)' }} />
      </div>
      <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)', whiteSpace: 'nowrap' }}>{timeUntil(to)}</span>
    </div>
  );
}

export function ScoreLine({ totals, myName = 'You', theirName }) {
  if (!totals) return null;
  const diff = (totals.mine ?? 0) - (totals.theirs ?? 0);
  const total = Math.max(1, (totals.mine ?? 0) + (totals.theirs ?? 0));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 'var(--fs-label)' }}>
        <span style={{ color: diff >= 0 ? 'var(--pos)' : 'var(--text)', fontWeight: 700 }}>{myName} <span className="num">{totals.mine ?? 0}</span></span>
        <span style={{ color: 'var(--mute)' }}>vs</span>
        <span style={{ color: diff < 0 ? 'var(--neg)' : 'var(--text)', fontWeight: 700 }}><span className="num">{totals.theirs ?? 0}</span> {theirName}</span>
        <span style={{ marginLeft: 'auto', fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{totals.final ? 'final' : 'live'}</span>
      </div>
      <div style={{ display: 'flex', height: 4, borderRadius: 2, overflow: 'hidden', background: 'var(--elev)' }}>
        <div style={{ width: `${((totals.mine ?? 0) / total) * 100}%`, background: 'var(--pos)' }} />
        <div style={{ flex: 1, background: 'var(--rule)' }} />
      </div>
    </div>
  );
}
