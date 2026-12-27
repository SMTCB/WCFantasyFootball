import { mgrHue } from '../HubConstants';
import { HEAD, SMALL } from './look';

export function Part({ title, accent, note, children, right }) {
  return (
    <section style={{ padding: '16px 18px', borderBottom: '1px solid var(--rule)', display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span aria-hidden style={{ width: 4, height: 16, borderRadius: 2, background: accent, flexShrink: 0 }} />
        <h2 style={{ margin: 0, flex: 1, fontSize: 'var(--fs-body)', fontWeight: 700 }}>{title}</h2>
        {right}
      </div>
      {note && <p style={{ ...SMALL, margin: 0, lineHeight: 1.5 }}>{note}</p>}
      {children}
    </section>
  );
}

export function Later() {
  return <p style={{ ...SMALL, margin: 0, padding: '24px 0', textAlign: 'center' }}>There is something to see after the first round</p>;
}

// One manager: place, name and a number, with an optional bar and more below it.
export function ManagerRow({ place, manager, isMe, tag, value, unit, tone, bar, barColor, below, children }) {
  return (
    <div style={{ padding: '4px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {place && <span className="num" style={{ fontFamily: HEAD, minWidth: 22, textAlign: 'right', color: place === 1 ? 'var(--gold-text)' : 'var(--mute)' }}>{place}</span>}
        {tag(manager.username)}
        <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-label)', fontWeight: isMe ? 800 : 600, overflowWrap: 'anywhere' }}>{manager.username}</span>
        <span style={{ textAlign: 'right' }}>
          <span className="num" style={{ fontFamily: HEAD, color: tone ?? (place === 1 ? 'var(--gold-text)' : 'var(--paper)') }}>{value}</span>
          {unit && <span style={{ ...SMALL, marginLeft: 4 }}>{unit}</span>}
        </span>
      </div>
      {children}
      {bar !== undefined && (
        <div style={{ height: 6, marginTop: 5, background: 'var(--elev)', borderRadius: 3, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${Math.max(bar, 0) * 100}%`, background: barColor ?? mgrHue(manager.username), opacity: isMe ? 1 : 0.7 }} />
        </div>
      )}
      {below && <div style={{ ...SMALL, marginTop: 3 }}>{below}</div>}
    </div>
  );
}

export function Choice({ on, onClick, children, label }) {
  return (
    <button type="button" className="hit-44" aria-pressed={on} aria-label={label} onClick={onClick} style={{
      padding: '4px 10px', flexShrink: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--fs-micro)', borderRadius: 'var(--radius)',
      border: `1px solid var(--${on ? 'accent' : 'rule'})`, background: on ? 'var(--accent-soft)' : 'transparent', color: on ? 'var(--accent)' : 'var(--mute)',
    }}>{children}</button>
  );
}
