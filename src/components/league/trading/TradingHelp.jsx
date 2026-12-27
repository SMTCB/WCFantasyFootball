import { MONO } from '../HubConstants';
import { Icon } from '../../UiIcons';

export default function TradingHelp({ onClose }) {
  return (
    <div role="presentation" style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
         onClick={onClose}>
      <div role="presentation" style={{ background: 'var(--card)', border: '1px solid var(--rule)', maxWidth: 480, width: '100%', padding: 28, position: 'relative' }}
           onClick={e => e.stopPropagation()}>
        <button onClick={onClose} style={{ position: 'absolute', top: 14, right: 16, background: 'none', border: 'none', color: 'var(--mute)', fontSize: 'var(--fs-heading)', cursor: 'pointer' }}>✕</button>
        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--gold-text)', marginBottom: 16 }}>Trading floor · how it works</div>

        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--accent)', marginBottom: 8 }}><Icon name="gavel" /> AUCTIONS</div>
        <div style={{ fontFamily: "'Archivo', sans-serif", fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6, marginBottom: 16 }}>
          List any player from your squad for auction. A 48-hour bidding window opens — managers bid above the starting price in increments. When the deadline passes the highest bidder is notified. They must <strong style={{ color: 'var(--paper)' }}>Confirm purchase</strong> during the next open transfer window to complete the deal. Sellers can hit <strong style={{ color: 'var(--paper)' }}>Sell now</strong> at any point to close the auction immediately at the current bid.
        </div>
        <div style={{ height: 1, background: 'var(--rule)', margin: '0 0 16px' }} />

        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--accent)', marginBottom: 8 }}>⇄ TRADE PROPOSALS</div>
        <div style={{ fontFamily: "'Archivo', sans-serif", fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6, marginBottom: 16 }}>
          Click <strong style={{ color: 'var(--paper)' }}>Trade</strong> on any player in another manager's roster to propose a direct swap. Add a cash sweetener (±€10M budget shift) or a points penalty (you give up ranking points) to balance unequal values. The target manager receives your proposal and can accept or decline. Accepted trades execute immediately.
        </div>
        <div style={{ height: 1, background: 'var(--rule)', margin: '0 0 16px' }} />

        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--accent)', marginBottom: 8 }}><Icon name="chart" /> THE COUNTERS</div>
        <div style={{ fontFamily: "'Archivo', sans-serif", fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>
          <strong style={{ color: 'var(--paper)' }}>Auctions</strong> — all live auctions in the league.<br/>
          <strong style={{ color: 'var(--paper)' }}>My bids</strong> — auctions where you currently hold the highest bid.<br/>
          <strong style={{ color: 'var(--paper)' }}>Proposals</strong> — pending trade proposals sent or received by you.<br/>
          History (last 30 days) is shown below each section.
        </div>
      </div>
    </div>
  );
}
