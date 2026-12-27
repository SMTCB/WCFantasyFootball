import { HEAD } from './look';
import { Ci, StreakPill } from './parts';

const signed = n => `${n > 0 ? '+' : ''}${n.toLocaleString()}`;

// What waits on me, how I stand, and the Clubhouse to look at. `ready` is false while bets are read or when they could not be.
export default function BetsHeader({ circles, waiting, inPlay, record, streak, wallet, ready, openIn, filter, onFilter, onWallet, isMobile }) {
  const coins = n => (wallet ? (n ?? 0).toLocaleString() : '—');
  const facts = [
    ...(ready ? [['In play', inPlay]] : []),
    ['On the table', coins(wallet?.escrow)],
    ...(ready ? [['Duels, last 30 days', signed(record.net)]] : []),
    ...(ready && record.played ? [['Duels won', `${record.won} of ${record.played}`]] : []),
  ];
  return (
    <header style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Bets · {circles.length} {circles.length === 1 ? 'clubhouse' : 'clubhouses'}</div>
        {isMobile && (
          <button type="button" className="hit-44" onClick={onWallet} aria-label="Your coins"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 32, padding: '0 10px', borderRadius: 100, border: '1px solid var(--rule)', background: 'var(--card)', cursor: 'pointer' }}>
            <Ci size="sm" /><span className="num" style={{ fontWeight: 700, fontSize: 'var(--fs-label)', color: 'var(--gold-text)' }}>{coins(wallet?.balance)}</span>
          </button>
        )}
      </div>
      <h1 style={{ ...HEAD, margin: '4px 0 10px', fontSize: isMobile ? 'var(--fs-heading)' : 'var(--fs-title)', color: 'var(--paper)', lineHeight: 1.1 }}>
        {waiting > 0
          ? <><span style={{ color: 'var(--gold-text)' }}>{waiting} {waiting === 1 ? 'bet' : 'bets'}</span> {waiting === 1 ? 'is' : 'are'} waiting on you.</>
          : ready ? 'Nothing is waiting on you.' : 'Your bets'}
      </h1>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {facts.map(([label, value]) => (
          <span key={label} style={{ display: 'inline-flex', gap: 6, alignItems: 'baseline', padding: '5px 11px', borderRadius: 100, background: 'var(--card)', border: '1px solid var(--rule)', fontSize: 'var(--fs-label)' }}>
            <span style={{ color: 'var(--mute)' }}>{label}</span>
            <span className="num" style={{ fontWeight: 700, color: 'var(--text)' }}>{value}</span>
          </span>
        ))}
        <StreakPill streak={streak} />
      </div>
      {circles.length > 1 && (
        <div role="tablist" aria-label="Clubhouse" style={{ display: 'flex', gap: 6, marginTop: 12, overflowX: 'auto', paddingBottom: 2 }}>
          {[{ id: 'all', name: 'All' }, ...circles].map(c => {
            const on = filter === c.id;
            const n = c.id === 'all' ? 0 : openIn(c.id);
            return (
              <button key={c.id} role="tab" aria-selected={on} type="button" onClick={() => onFilter(c.id)}
                style={{ flexShrink: 0, minHeight: 34, padding: '0 12px', borderRadius: 100, cursor: 'pointer', fontSize: 'var(--fs-label)', fontWeight: 600,
                  border: `1px solid ${on ? 'var(--paper)' : 'var(--rule)'}`, background: on ? 'var(--paper)' : 'var(--card)', color: on ? 'var(--bg)' : 'var(--text)' }}>
                {c.name}{n > 0 && <span className="num" style={{ marginLeft: 6, opacity: 0.7 }}> {n}</span>}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
