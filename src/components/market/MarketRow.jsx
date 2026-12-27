import { IconWarning } from '../UiIcons';
import PositionChip from '../PositionChip';
import StatusDot from '../StatusDot';
import ClubCrest from '../ClubCrest';
import FormStrip from '../FormStrip';
import PlayerStatsPanel from '../PlayerStatsPanel';

const WHY = {
  taken: 'Another manager has this player', out: 'This club has been knocked out', club: 'You have the most players allowed from this club',
  money: 'Insufficient budget', full: 'Squad is full — sell a player first',
};

/**
 * One player. `owned`: in my team as saved. `pending`: 'buy', 'sell' or undefined. `why`: why I
 * cannot sign him (see whyNot), null when I can. `owners`: other managers who have him.
 * `match`: his match this round, `rounds` his points in the last ones.
 */
export default function MarketRow({
  player: p, owned, pending, why, owners, locked, knockedOut, tooExpensive, isDraft, isCaptain, isJoker, intel, match, rounds,
  open, detail, onToggle, onBuy, onSell, onUndo, onStats,
}) {
  const taken = why === 'taken';
  const red   = !owned && (taken || knockedOut);
  return (
    <div data-testid="market-row">
      <div
        className="flex items-center px-4 py-2.5 gap-3 transition-all duration-150"
        style={{
          borderBottom: open ? 'none' : '1px solid var(--rule)',
          background: owned ? 'rgba(26,111,168,0.05)' : red ? 'rgba(239,68,68,0.02)' : 'transparent',
          borderLeft: `2px solid ${owned ? 'var(--accent)' : red ? 'rgba(239,68,68,0.3)' : 'transparent'}`,
          opacity: red ? 0.65 : 1,
        }}
      >
        <PositionChip pos={p.position} />
        <ClubCrest name={p.club} />
        <div className="flex-1 min-w-0 flex items-center gap-2">
          <StatusDot status={intel.status} />
          <div className="min-w-0">
            <div
              role="button" tabIndex={0} aria-expanded={open}
              onClick={onToggle}
              onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onToggle(); } }}
              className="flex items-center flex-wrap gap-1.5 cursor-pointer"
            >
              <span data-testid="market-row-name" className="fk-display truncate" style={{ fontSize: 'var(--fs-body)', color: open ? 'var(--accent)' : 'var(--paper)', letterSpacing: '-0.01em' }}>
                {p.name.toUpperCase()}
              </span>
              {intel.status !== 'fit' && (
                <span title={`${intel.reason ?? intel.status} — check the STATUS tab on My Squad`} style={{ fontSize: 'var(--fs-micro)', flexShrink: 0, cursor: 'help' }}><IconWarning size={12} /></span>
              )}
              {isCaptain && (
                <div style={{ width: 14, height: 14, borderRadius: '50%', background: 'var(--gold)', color: '#0A0A0A', fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 900 }}>C</div>
              )}
              <span aria-hidden="true" style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)', lineHeight: 1, flexShrink: 0 }}>{open ? '▲' : '▼'}</span>
              {owned && <Tag color="var(--accent)">{isDraft ? 'Owned · you' : 'OWNED'}</Tag>}
              {taken ? <Tag color="var(--danger)">{['TAKEN', owners.map(o => o.managerName).join(', ')].filter(Boolean).join(' · ')}</Tag>
                : owners.map(o => <Tag key={o.userId} color="var(--gold-text)" border="var(--gold)">{`OWNED · ${o.managerName}`}</Tag>)}
              {isJoker && <Tag color="var(--pos-gk)">JOKER</Tag>}
              {knockedOut && <Tag color="var(--danger)">ELIMINATED</Tag>}
            </div>
            <div className="fk-mono mt-0.5" style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{p.club}</div>
            {match && <div className="fk-mono mt-0.5" style={{ fontSize: 'var(--fs-micro)', color: match.color }}>{match.label}</div>}
            <FormStrip rounds={rounds} />
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-3">
          <div className="fk-display tabular-nums text-right" style={{ fontSize: 'var(--fs-body-lg)', color: tooExpensive && !owned ? 'var(--danger)' : 'var(--paper)', letterSpacing: '-0.02em' }}>
            €{p.price}
            <span className="fk-mono" style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)', fontWeight: 400 }}>M</span>
          </div>
          {locked ? <Box look="off" style={{ opacity: 0.6 }}>LOCKED</Box>
            : pending ? <Box look="pending" onClick={onUndo} title="Remove from basket">{pending === 'sell' ? 'SELLING' : 'BUYING'}</Box>
            : owned ? <Box look="sell" onClick={onSell}>SELL</Box>
            : why === 'club' ? <Box look="club" style={{ opacity: 0.85 }}>Club full</Box>
            : <Box look={why ? 'off' : 'buy'} onClick={onBuy} disabled={!!why} title={why === 'position' ? `${p.position} slots full` : WHY[why] ?? 'Add to basket'}>BUY</Box>}
        </div>
      </div>
      {open && (
        <PlayerStatsPanel
          detail={detail}
          position={p.position}
          isOwned={owned}
          canBuy={!why && !pending}
          saving={!!pending}
          isLocked={locked}
          onAction={action => (action === 'buy' ? onBuy() : onSell())}
          onViewStats={onStats}
        />
      )}
    </div>
  );
}

function Tag({ color, border = color, children }) {
  return <span className="fk-mono shrink-0" style={{ fontSize: 'var(--fs-micro)', fontWeight: 800, color, border: `1px solid ${border}`, padding: '2px 6px' }}>{children}</span>;
}

const LOOK = {
  off:     { border: '1px solid var(--rule)',          color: 'var(--mute)',      background: 'transparent' },
  club:    { border: '1px solid rgba(240,58,58,0.4)',  color: 'var(--danger)',    background: 'transparent' },
  pending: { border: '1px solid var(--gold)',          color: 'var(--gold-text)', background: 'rgba(240,180,0,0.08)' },
  sell:    { border: '1px solid var(--danger)',        color: 'var(--danger)',    background: 'transparent' },
  buy:     { border: '1px solid var(--accent)',        color: 'var(--accent)',    background: 'transparent' },
};

/** The box at the end of the row: a button when there is something to do, else a word. */
function Box({ look, onClick, disabled, title, style, children }) {
  const box = { minWidth: 56, padding: '10px 10px', minHeight: 44, fontSize: 'var(--fs-micro)', fontWeight: 800, ...LOOK[look], ...style };
  if (!onClick) return <div className="fk-mono" style={{ ...box, textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{children}</div>;
  return (
    <button onClick={onClick} disabled={disabled} title={title} className="fk-mono transition-all active:scale-95" style={{ ...box, cursor: disabled ? 'not-allowed' : 'pointer' }}>
      {children}
    </button>
  );
}
