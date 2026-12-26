import { Icon } from '../UiIcons';
import { POSITIONS } from '../../lib/marketRules';

const BLACK = 'Archivo Black, sans-serif';

/** The top of the market: how full my team is, transfers and money left, and Fill. */
export default function MarketTop({ team, squadSize, limits, transfers, money, pending, locked, filling, fillMsg, onFill, onRules }) {
  const empty = Math.max(0, squadSize - team.ids.size);
  return (
    <>
      <div className="px-5 pt-3.5 pb-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="fz-label" style={{ color: locked ? 'var(--neg)' : 'var(--mute)' }}>
            {locked ? 'Window closed' : 'Transfer window'}
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <div className="text-[18px] lg:text-[24px] font-black leading-tight tracking-tight" style={{ fontFamily: BLACK, color: 'var(--text)' }}>
              Player Market
            </div>
            <button
              onClick={onRules}
              title="Scoring & game rules"
              style={{
                width: 20, height: 20, borderRadius: '50%', border: '1px solid var(--rule)', background: 'var(--elev)', color: 'var(--mute)',
                fontSize: 'var(--fs-micro)', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}
            >?</button>
          </div>
        </div>

        <div className="flex items-center gap-3 lg:gap-5 flex-wrap lg:flex-nowrap">
          <Figure label="Squad" value={team.ids.size} unit={`/${squadSize}`} color={empty === 0 ? 'var(--pos)' : 'var(--text)'} />
          {transfers && (
            <Figure
              label={`Transfers${transfers.estimate ? ' (est.)' : ''}`}
              value={transfers.unlimited ? '∞' : transfers.left}
              unit=" free"
              color={transfers.unlimited ? 'var(--pos)' : transfers.left === 0 ? 'var(--neg)' : transfers.left === 1 ? 'var(--gold)' : 'var(--text)'}
              title={transfers.unlimited ? 'Unlimited transfers — build your squad freely' : `${transfers.left} free transfer${transfers.left !== 1 ? 's' : ''} remaining this round`}
              note={transfers.points > 0 && `-${transfers.points}pt cost`}
            />
          )}
          <Figure
            tour="market-budget"
            label={`Budget${pending ? ' (est.)' : ''}`}
            value={`€${money.toFixed(1)}`}
            unit="M"
            color={money < 5 ? 'var(--neg)' : 'var(--accent)'}
            note={empty > 0 && `${empty} empty`}
          />
          <button
            className="hit-44"
            onClick={onFill}
            disabled={filling}
            title={locked ? 'Transfer window closed' : empty === 0 ? 'Squad is full' : `Fill ${empty} empty slot${empty > 1 ? 's' : ''}`}
            style={{
              padding: '6px 10px', minHeight: 'var(--tap)', borderRadius: 'var(--radius)', flexShrink: 0, whiteSpace: 'nowrap',
              fontFamily: BLACK, fontSize: 'var(--fs-micro)', cursor: filling ? 'wait' : 'pointer',
              background: locked ? 'rgba(185,28,28,0.06)' : 'var(--accent-soft)',
              border: locked ? '1px solid rgba(185,28,28,0.25)' : '1px solid rgba(26,111,168,0.25)',
              color: filling ? 'var(--mute)' : locked ? 'var(--danger)' : 'var(--accent)',
            }}
          >
            {filling ? 'Filling…' : locked ? <><Icon name="lock" /> Window closed</> : <><Icon name="bolt" /> Fill</>}
          </button>
        </div>
      </div>

      {fillMsg && <div style={{ padding: '0 20px 8px', color: 'var(--mute)', fontSize: 'var(--fs-label)' }}>{fillMsg}</div>}

      <div className="flex gap-1.5 px-5 pb-2.5">
        {POSITIONS.map(pos => <PositionBar key={pos} pos={pos} count={team.byPosition[pos]} max={limits[pos]} />)}
      </div>
    </>
  );
}

function Figure({ label, value, unit, color, title, note, tour }) {
  return (
    <div className="text-right" data-tour={tour}>
      <div className="fz-label" style={{ color: 'var(--mute)', fontSize: 'var(--fs-micro)' }}>{label}</div>
      <div className="text-[16px] lg:text-[20px] font-black tabular-nums leading-tight" style={{ fontFamily: BLACK, color }} title={title}>
        {value}
        <span className="text-[11px] lg:text-[12px] font-normal" style={{ color: 'var(--mute)' }}>{unit}</span>
      </div>
      {note && <div className="text-[11px] font-black mt-0.5" style={{ color: 'var(--gold-text)', fontFamily: BLACK }}>{note}</div>}
    </div>
  );
}

/** Red is empty, gold is started, green is full. */
function PositionBar({ pos, count, max }) {
  const [color, background] = count === 0 ? ['var(--neg)', 'rgba(240,58,58,0.10)']
    : count >= max ? ['var(--positive)', 'rgba(24,201,107,0.10)']
    : ['var(--gold)', 'rgba(240,180,0,0.08)'];
  const text = { color, fontFamily: BLACK };
  return (
    <div className="flex-1 rounded-sm overflow-hidden" style={{ background, border: `1px solid ${color}30` }} title={`${pos}: ${count}/${max}`}>
      <div className="h-[3px] transition-all duration-300" style={{ width: `${(count / max) * 100}%`, background: color }} />
      <div className="px-1.5 py-1 flex items-center justify-between">
        <span className="text-[11px] font-black uppercase" style={text}>{pos}</span>
        <span className="text-[11px] font-black tabular-nums" style={text}>{count}/{max}</span>
      </div>
    </div>
  );
}
