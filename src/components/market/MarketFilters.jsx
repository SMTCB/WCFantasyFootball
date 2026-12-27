import { useState } from 'react';
import { POS_CONFIG, POS_FILTER_ORDER } from '../../lib/formations';
import { MARKET_SORTS, DEFAULT_MARKET_SORT } from '../../lib/marketSort';
import ClubPicker, { ClubButton } from './ClubPicker';
import PriceFilter from './PriceFilter';

const BLACK = 'Archivo Black, sans-serif';
const LINE  = { borderTop: '1px solid var(--rule)' };

/** Everything that narrows or orders the list. `has`: which filters make sense in this league now. */
export default function MarketFilters({ filters: f, change, clubs, has, team, limits }) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      {picking && <div role="presentation" style={{ position: 'fixed', inset: 0, zIndex: 55 }} onClick={() => setPicking(false)} />}
      <div className="px-5 py-2.5 border-t flex gap-2 items-center" style={{ borderColor: 'var(--rule)' }}>
        <input
          type="text"
          placeholder="Search player name…"
          value={f.search}
          onChange={e => change({ search: e.target.value })}
          className="flex-1 outline-none text-[13px]"
          style={{ padding: '8px 12px', background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: '4px', color: 'var(--paper)', fontFamily: 'Archivo, sans-serif', caretColor: 'var(--accent)' }}
        />
        <ClubButton picked={f.clubs} onClick={() => setPicking(v => !v)} />
      </div>
      {picking && <ClubPicker clubs={clubs} picked={f.clubs} onChange={next => change({ clubs: next })} onClose={() => setPicking(false)} />}
      <PriceFilter min={f.priceMin} max={f.priceMax} signable={f.signable} onChange={change} />
      <MoreFilters f={f} change={change} has={has} />
      <Order sort={f.sort} hasStats={has.stats} onPick={sort => change({ sort })} />
      <div className="flex" data-tour="market-filters" style={LINE}>
        {POS_FILTER_ORDER.map(pos => (
          <PositionTab key={pos} pos={pos} active={f.position === pos} count={team.byPosition[pos]} max={limits[pos]} onClick={() => change({ position: pos })} />
        ))}
      </div>
    </>
  );
}

function MoreFilters({ f, change, has }) {
  if (!has.knockedOut && !has.owners && !has.stats) return null;
  const pts = f.minPoints > 0;
  return (
    <div className="px-4 pb-2.5 flex flex-wrap items-center gap-2" style={LINE}>
      {has.knockedOut && <HideButton on={f.hideOut}   label="Hide Eliminated" onClick={() => change({ hideOut: !f.hideOut })} />}
      {has.owners     && <HideButton on={f.hideTaken} label="Hide Taken"      onClick={() => change({ hideTaken: !f.hideTaken })} />}
      {has.stats && (
        <label className="flex items-center gap-1.5">
          <span style={{ fontFamily: BLACK, fontSize: 'var(--fs-micro)', color: pts ? 'var(--accent)' : 'var(--mute)', flexShrink: 0 }}>Min pts</span>
          <input
            type="number"
            min={0} step={1}
            value={f.minPoints}
            onChange={e => change({ minPoints: Math.max(0, Number(e.target.value)) })}
            style={{
              width: 44, padding: '3px 6px', textAlign: 'center', borderRadius: 3, outline: 'none', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)',
              background: pts ? 'rgba(0,196,232,0.08)' : 'var(--elev)', border: `1px solid ${pts ? 'rgba(0,196,232,0.35)' : 'var(--rule)'}`, color: pts ? 'var(--accent)' : 'var(--paper)',
            }}
          />
        </label>
      )}
      {(f.hideOut || f.hideTaken || pts) && (
        <button
          onClick={() => change({ hideOut: false, hideTaken: false, minPoints: 0 })}
          style={{ background: 'none', border: 'none', color: 'var(--mute)', cursor: 'pointer', fontFamily: BLACK, fontSize: 'var(--fs-micro)' }}
        >
          Reset
        </button>
      )}
    </div>
  );
}

const pill = { padding: '4px 9px', borderRadius: 3, cursor: 'pointer', fontSize: 'var(--fs-micro)', fontWeight: 700, fontFamily: BLACK };

function HideButton({ on, label, onClick }) {
  return (
    <button
      className="hit-44"
      onClick={onClick}
      aria-pressed={on}
      style={{ ...pill, background: on ? 'rgba(239,68,68,0.15)' : 'var(--elev)', border: `1px solid ${on ? 'rgba(239,68,68,0.5)' : 'var(--rule)'}`, color: on ? 'var(--danger)' : 'var(--mute)' }}
    >
      {on ? '✕ ' : ''}{label}
    </button>
  );
}

/** The orders that need points appear once a round has been played. */
function Order({ sort, hasStats, onPick }) {
  const options = MARKET_SORTS.filter(s => hasStats || !s.needsStats);
  const current = options.some(s => s.id === sort) ? sort : DEFAULT_MARKET_SORT;
  return (
    <div role="radiogroup" aria-label="Sort players" data-testid="market-sort" className="px-4 py-2 flex items-center gap-2 overflow-x-auto" style={LINE}>
      <span style={{ fontFamily: BLACK, fontSize: 'var(--fs-micro)', color: 'var(--mute)', flexShrink: 0 }}>Sort</span>
      {options.map(({ id, label }) => {
        const active = id === current;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            className="hit-44"
            onClick={() => onPick(id)}
            style={{ ...pill, flexShrink: 0, background: active ? 'var(--accent-soft)' : 'var(--elev)', border: `1px solid ${active ? 'var(--accent)' : 'var(--rule)'}`, color: active ? 'var(--accent)' : 'var(--mute)' }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** The dot says how far that position is filled: red none, gold some, green full. */
function PositionTab({ pos, active, count, max, onClick }) {
  const color = POS_CONFIG[pos]?.color ?? 'var(--paper)';
  const dot = count === 0 ? 'var(--danger)' : count >= max ? 'var(--positive)' : 'var(--gold)';
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className="flex-1 min-w-0 py-2.5 transition-all duration-150 relative flex flex-col items-center gap-1"
      style={{ fontFamily: BLACK, fontSize: 'var(--fs-micro)', fontWeight: 800, color: active ? color : 'var(--mute)', background: active ? `${color}0F` : 'transparent' }}
    >
      {pos}
      {pos !== 'ALL' && <div style={{ width: 5, height: 5, borderRadius: '50%', background: dot, flexShrink: 0 }} />}
      {active && <div className="absolute bottom-0 left-0 right-0 h-[2px]" style={{ background: color }} />}
    </button>
  );
}
