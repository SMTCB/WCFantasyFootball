import { MONO } from '../HubConstants';

export function SectionHeader({ label, count, tone = 'var(--gold)' }) {
  return (
    <div style={{
      padding: '10px 16px 8px',
      borderBottom: '1px solid var(--rule)',
      display: 'flex', alignItems: 'center', gap: 10,
    }}>
      <span style={{ width: 3, alignSelf: 'stretch', background: tone, flexShrink: 0 }} />
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: tone }}>{label}</span>
      {count > 0 && (
        <span style={{
          fontFamily: MONO, fontSize: 'var(--fs-micro)', 
          background: 'transparent', color: tone,
          padding: '1px 7px', borderRadius: 2,
        }}>{count}</span>
      )}
    </div>
  );
}

export function Nothing({ children }) {
  return <div style={{ padding: 16, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{children}</div>;
}

// Opens and closes what is over.
export function HistoryButton({ open, onClick, children }) {
  return (
    <button onClick={onClick} aria-expanded={open} style={{ width: '100%', padding: '10px 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--rule)', fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span>{open ? '▾' : '▸'}</span>
      {children}
    </button>
  );
}
