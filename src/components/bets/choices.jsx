// The pills of the one-sentence form: one of a few, with a label above or beside them.
export function Choice({ on, onClick, children }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      style={{
        minHeight: 'var(--tap)', padding: '0 14px', borderRadius: 100, cursor: 'pointer', fontSize: 'var(--fs-label)', fontWeight: 600,
        background: on ? 'var(--gold)' : 'var(--elev)', color: on ? 'var(--on-accent)' : 'var(--text)', border: `1px solid ${on ? 'var(--gold)' : 'var(--rule)'}`,
      }}>{children}</button>
  );
}

export function Group({ label, inline, children }) {
  return (
    <div role="group" aria-label={label} style={inline && { display: 'flex', alignItems: 'center', gap: '6px 10px', flexWrap: 'wrap' }}>
      <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: inline ? 0 : 6 }}>{label}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{children}</div>
    </div>
  );
}
