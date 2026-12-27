import { BODY } from './settingsStyles';

export function SectionLabel({ children }) {
  return <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 10, marginTop: 20 }}>{children}</div>;
}

/** What came of a change: green when it is done, red when not. */
export function Said({ ok = false, text }) {
  if (!text) return null;
  return <div role="status" style={{ ...BODY, fontSize: 'var(--fs-label)', color: ok ? 'var(--positive)' : 'var(--danger)', marginTop: 8 }}>{text}</div>;
}

/** The dashed button that loads a list on request. */
export function LoadButton({ loading, onClick, children }) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      style={{ width: '100%', padding: 12, border: '1px dashed var(--rule)', borderRadius: 8, background: 'transparent', color: loading ? 'var(--mute)' : 'var(--accent)', ...BODY, fontSize: 'var(--fs-label)', cursor: 'pointer' }}
    >
      {loading ? 'LOADING…' : children}
    </button>
  );
}
