import { stakeWords } from '../../../lib/betText';

const BODY = { fontFamily: 'Archivo, sans-serif' };

// The bets that wait for my answer, above the message box.
export default function OpenBets({ bets, busy, onTake }) {
  if (!bets.length) return null;
  return (
    <div style={{ padding: '8px 16px', borderTop: '1px solid var(--rule)', background: 'var(--card)', flexShrink: 0 }}>
      <div style={{ ...BODY, fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '0.1em', color: 'var(--mute)', marginBottom: 6 }}>
        OPEN BETS · {bets.length}
      </div>
      {bets.slice(0, 3).map(b => (
          <div key={`${b.kind}-${b.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
            <span style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.question}</span>
            <span style={{ ...BODY, fontSize: 'var(--fs-micro)', color: 'var(--mute)', flexShrink: 0 }}>{stakeWords(b.stake)}</span>
            <button
              disabled={busy}
              onClick={() => onTake(b)}
              style={{ minHeight: 'var(--tap)', padding: '0 12px', background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 6, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer' }}
            >{b.byAnswer ? 'Answer' : 'Take'}</button>
          </div>
        ))}
    </div>
  );
}
