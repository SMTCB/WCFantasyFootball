import { PRICE_CEILING } from '../../lib/marketFilters';

const BLACK = 'Archivo Black, sans-serif';
const percent = price => `${(price / PRICE_CEILING) * 100}%`;

/** One slider with two handles, and the "Only players I can sign" switch. */
export default function PriceFilter({ min, max, signable, onChange }) {
  const narrowed = min > 0 || max < PRICE_CEILING;
  return (
    <div className="px-5 pb-3" data-testid="market-price-filter" style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontFamily: BLACK, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>Price</span>
        <span data-testid="market-price-value" style={{ display: 'inline-flex', alignItems: 'baseline', gap: 8, fontFamily: BLACK, fontSize: 'var(--fs-label)', color: narrowed ? 'var(--accent)' : 'var(--paper)' }}>
          €{min.toFixed(1)}M – €{max.toFixed(1)}M
          {narrowed && (
            <button
              type="button"
              onClick={() => onChange({ priceMin: 0, priceMax: PRICE_CEILING })}
              style={{ background: 'none', border: 'none', padding: 0, color: 'var(--mute)', cursor: 'pointer', fontFamily: BLACK, fontSize: 'var(--fs-micro)' }}
            >
              Reset
            </button>
          )}
        </span>
      </div>
      <div className="ffl-range" style={{ '--lo': percent(min), '--hi': percent(max) }}>
        <div className="ffl-range__track" aria-hidden="true"><div className="ffl-range__fill" /></div>
        <input
          type="range" aria-label="Minimum price"
          min={0} max={PRICE_CEILING} step={0.5} value={min}
          style={{ zIndex: min >= PRICE_CEILING - 1 ? 3 : 2 }} // both handles at the top: this one must stay reachable
          onChange={e => onChange({ priceMin: Math.min(Number(e.target.value), max) })}
        />
        <input
          type="range" aria-label="Maximum price"
          min={0} max={PRICE_CEILING} step={0.5} value={max}
          style={{ zIndex: 2 }}
          onChange={e => onChange({ priceMax: Math.max(Number(e.target.value), min) })}
        />
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={signable}
        data-testid="market-affordable-toggle"
        onClick={() => onChange({ signable: !signable })}
        className="hit-44"
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, padding: '6px 0', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}
      >
        <span aria-hidden="true" style={{ position: 'relative', width: 36, height: 20, flexShrink: 0, borderRadius: 999, background: signable ? 'var(--accent)' : 'var(--rule)', transition: 'background .15s' }}>
          <span style={{ position: 'absolute', top: 2, left: signable ? 18 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.25)', transition: 'left .15s' }} />
        </span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontFamily: BLACK, fontSize: 'var(--fs-label)', color: signable ? 'var(--accent)' : 'var(--paper)' }}>Only players I can sign</span>
          <span style={{ display: 'block', fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>Hides players over budget and from full clubs</span>
        </span>
      </button>
    </div>
  );
}
