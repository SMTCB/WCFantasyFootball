import { useState } from 'react';
import { MONO, DISPLAY } from '../HubConstants';
import TradingHelp from './TradingHelp';

// `counters`: [label, number, colour] of what is going on.
export default function TradingHeader({ name, counters }) {
  const [showHelp, setShowHelp] = useState(false);
  return (
    <>
      {showHelp && <TradingHelp onClose={() => setShowHelp(false)} />}
      <div style={{ borderBottom: '1px solid var(--rule)', background: 'var(--card)', flexShrink: 0 }}>
        <div style={{ padding: 'clamp(12px,2vw,20px) clamp(14px,3vw,28px)', borderBottom: '1px solid var(--rule)' }}>
          <div style={{ fontFamily: MONO, fontSize: 'clamp(9px,1.8vw,10px)', color: 'var(--gold-text)', }}>
            TRADING FLOOR · {name.toUpperCase()}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
            <div style={{ fontFamily: DISPLAY, fontSize: 'clamp(18px,4vw,24px)' }}>
              Auctions, bids and trade proposals in one place.
            </div>
            <button
              onClick={() => setShowHelp(true)}
              title="How auctions & trades work"
              style={{
                flexShrink: 0, width: 20, height: 20, borderRadius: '50%',
                border: '1px solid var(--rule)',
                background: 'var(--elev)',
                color: 'var(--mute)',
                fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 700,
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                alignSelf: 'center',
              }}
            >?</button>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr' }}>
          {counters.map(([label, count, tone], i) => (
            <div key={label} style={{ padding: 'clamp(8px,2vw,14px) clamp(10px,2.5vw,20px)', borderRight: i < counters.length - 1 ? '1px solid var(--rule)' : 'none' }}>
              <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', }}>{label}</div>
              <div style={{ fontFamily: DISPLAY, fontSize: 'clamp(20px,4vw,28px)', color: tone, marginTop: 4, letterSpacing: '-0.02em' }}>{count}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
