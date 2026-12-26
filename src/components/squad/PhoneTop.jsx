// Above the pitch on a phone: Pitch / List, how many players and how much money, who needs
// attention. In Chips and Player status there is only a way back.
import { LINEUP_STATUS } from '../../lib/intelligence';
import MarketButton from './MarketButton';

export default function PhoneTop({ tab, onTab, size, budgetLeft, budgetLow, pendingCount, onOpenMarket, atRisk }) {
  const onSquad = tab === 'pitch' || tab === 'squad';
  return (
    <>
    {onSquad ? (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 16px', borderBottom: '1px solid var(--rule)', background: 'var(--card)' }}>
        <div role="tablist" aria-label="Squad view" style={{ display: 'inline-flex', gap: 2, padding: 3, background: 'var(--elev)', border: '1px solid var(--rule)', borderRadius: 999 }}>
          {[{ id: 'pitch', label: 'Pitch' }, { id: 'squad', label: 'List' }].map(t => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => onTab(t.id)}
              style={{
                padding: '6px 12px', minHeight: 32, borderRadius: 999, border: 'none', cursor: 'pointer',
                fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)',
                background: tab === t.id ? 'var(--card)' : 'transparent',
                color: tab === t.id ? 'var(--text)' : 'var(--mute)',
                boxShadow: tab === t.id ? '0 1px 2px rgba(0,0,0,0.10)' : 'none',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="text-right">
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Squad</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 1, justifyContent: 'flex-end' }}>
              <span style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-body-lg)', color: 'var(--text)', lineHeight: 1 }}>{size}</span>
              <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>/15</span>
            </div>
          </div>
          <div className="text-right" data-tour="squad-budget">
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Budget</div>
            <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-body-lg)', color: budgetLow ? 'var(--danger)' : 'var(--accent)', lineHeight: 1 }}>
              €{budgetLeft}M
            </div>
          </div>
          {/* Owner 2026-11-21: buying happens in the market, so it sits next to the pitch (Sell left the player card) */}
          <MarketButton compact testId="squad-market-btn" pendingCount={pendingCount} onClick={onOpenMarket} />
        </div>
      </div>
    ) : (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', borderBottom: '1px solid var(--rule)', background: 'var(--card)' }}>
        <button
          onClick={() => onTab('pitch')}
          className="hit-44"
          style={{ background: 'none', border: 'none', padding: '6px 4px', cursor: 'pointer', fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--accent)' }}
        >
          ‹ Back to pitch
        </button>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
          {tab === 'chips' ? 'Chips' : 'Player status'}
        </div>
      </div>
    )}
    {atRisk.length > 0 && onSquad && (() => {
      const counts = {};
      atRisk.forEach(p => {
        const label = (LINEUP_STATUS[p.intel?.status]?.label ?? p.intel?.status ?? 'unknown').toLowerCase();
        counts[label] = (counts[label] || 0) + 1;
      });
      const breakdown = Object.entries(counts).map(([label, n]) => `${n} ${label}`).join(', ');
      const severe = atRisk.some(p => (p.intel?.risk ?? 0) >= 3);
      return (
        <button
          data-testid="needs-attention"
          onClick={() => onTab('status')}
          style={{
            width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', minHeight: 44,
            background: severe ? 'rgba(240,58,58,0.08)' : 'rgba(240,180,0,0.08)',
            border: 'none', borderBottom: '1px solid var(--rule)', cursor: 'pointer', textAlign: 'left',
          }}
        >
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: severe ? 'var(--danger)' : 'var(--gold)', flexShrink: 0 }} />
          <span style={{ flex: 1, fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>
            <span style={{ fontFamily: 'Archivo Black, sans-serif', color: severe ? 'var(--danger)' : 'var(--gold-text)' }}>
              {atRisk.length} need{atRisk.length === 1 ? 's' : ''} attention
            </span>
            {`: ${breakdown}`}
          </span>
          <span aria-hidden="true" style={{ color: 'var(--mute)', fontSize: 'var(--fs-body)' }}>›</span>
        </button>
      );
    })()}
    </>
  );
}
