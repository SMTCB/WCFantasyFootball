import { useState } from 'react';
import { Icon } from '../../UiIcons';
import { buildBreakdownItems } from '../../../hooks/usePlayerFullStats';
import { HEAD, POSITION_COLOR, signed, SMALL } from './look';

const COLUMNS = { display: 'grid', gridTemplateColumns: '34px 1fr 44px 44px', gap: 8, alignItems: 'baseline', alignContent: 'center', padding: '8px 18px', width: '100%' };
const RIGHT = { textAlign: 'right' };
const GOOD = 'var(--positive)', BAD = 'var(--danger)', GOLD = 'var(--gold-text)', NOTE = 'var(--accent)';

// Why the points are what they are, in short: [text, colour].
function marks({ captain, armbandMoved, joker, cameIn, times, stats: s }) {
  return [
    captain && [times === 3 ? 'Captain ×3' : 'Captain', GOLD], armbandMoved && ['Armband moved', 'var(--mute)'],
    joker && ['Joker', 'var(--purple)'], cameIn && ['Auto-sub', NOTE],
    ...(s ? [
      s.goals > 0 && [`⚽×${s.goals}`, GOOD], s.assists > 0 && [`🅰×${s.assists}`, NOTE], s.saves > 0 && [`${s.saves} saves`, NOTE],
      s.keyPasses > 0 && [`${s.keyPasses} KP`, GOOD], s.shots > 0 && [`${s.shots} SoT`, GOOD], s.bigChances > 0 && [`${s.bigChances} BC`, GOLD],
      s.shootoutScored > 0 && [`PK✓×${s.shootoutScored}`, GOOD], s.shootoutMissed > 0 && [`PK✗×${s.shootoutMissed}`, BAD], s.shootoutSaved > 0 && [`${s.shootoutSaved} PK saved`, NOTE],
      s.conceded > 1 && [`GA×${s.conceded}`, BAD],
      s.yellow > 0 && [<Icon key="y" name="card" label="Yellow card" />, 'var(--warn)'], s.red > 0 && [<Icon key="r" name="card" label="Red card" />, BAD],
    ] : []),
  ].filter(Boolean);
}

export function Heading() {
  return (
    <div style={{ ...COLUMNS, ...SMALL, borderBottom: '1px solid var(--rule)' }}>
      <span>Pos</span><span>Player</span><span style={RIGHT}>Min</span><span style={RIGHT}>Pts</span>
    </div>
  );
}

// A line that is not a player: transfer costs, a bet won, points of a trade.
export function ExtraLine({ label, note, points }) {
  const color = points > 0 ? GOLD : BAD;
  return (
    <div style={{ ...COLUMNS, borderTop: '1px solid var(--rule)', background: points > 0 ? 'var(--gold-soft)' : 'var(--crit-soft)', color, fontSize: 'var(--fs-label)' }}>
      <span />
      <span><span>{label}</span>{note && <span style={{ ...SMALL, marginLeft: 6 }}>{note}</span>}</span>
      <span />
      <span className="num" style={{ ...RIGHT, fontFamily: HEAD }}>{signed(points)}</span>
    </div>
  );
}

function Why({ player }) {
  const items = buildBreakdownItems({ breakdown: player.stats.breakdown, bonusPts: player.stats.bonus });
  const row = { display: 'flex', justifyContent: 'space-between', padding: '3px 0' };
  return (
    <div style={{ padding: '4px 18px 10px 60px', borderBottom: '1px solid var(--rule)', background: 'var(--elev)', fontSize: 'var(--fs-label)' }}>
      {items.map(({ label, pts, kind }) => (
        <div key={label} style={row}>
          <span style={{ color: 'var(--mute)' }}>{label.charAt(0) + label.slice(1).toLowerCase()}</span>
          <span className="num" style={{ fontFamily: HEAD, color: { pos: GOOD, bonus: GOLD }[kind] ?? BAD }}>{signed(Math.round(pts * 100) / 100)}</span>
        </div>
      ))}
      {!items.length && <div style={SMALL}>No scoring data</div>}
      {player.times > 1 && (
        <div style={{ ...row, borderTop: '1px solid var(--rule)', color: GOLD }}>
          <span>{player.joker ? 'Joker' : player.times === 3 ? 'Triple Captain' : 'Captain'} ×{player.times}</span>
          <span className="num" style={{ fontFamily: HEAD }}>{player.points}</span>
        </div>
      )}
    </div>
  );
}

// One player of an opened team. A player who has played opens to show what the points are for.
export default function PlayerLine({ player, bench = false }) {
  const [open, setOpen] = useState(false);
  const { stats, points, position } = player;
  const canOpen = !bench && !!stats;
  const Line = canOpen ? 'button' : 'div';
  return (
    <div data-player={player.id}>
      <Line {...(canOpen && { type: 'button', 'aria-expanded': open, onClick: () => setOpen(!open) })} style={{
        ...COLUMNS, border: 'none', borderBottom: '1px solid var(--rule)', textAlign: 'left', fontFamily: 'inherit', fontSize: 'var(--fs-label)',
        minHeight: canOpen ? 44 : 0, cursor: canOpen ? 'pointer' : 'default', color: bench ? 'var(--mute)' : 'var(--paper)', background: open ? 'var(--elev)' : 'transparent',
      }}>
        <span style={{ ...SMALL, ...(!bench && { color: POSITION_COLOR[position] }) }}>{position}</span>
        <span style={{ minWidth: 0, display: 'flex', flexWrap: 'wrap', columnGap: 6 }}>
          <span style={{ fontWeight: bench ? 400 : 700 }}>{player.name}</span>
          {!bench && marks(player).map(([text, color], i) => <span key={i} style={{ fontSize: 'var(--fs-micro)', color }}>{text}</span>)}
        </span>
        <span className="num" style={{ ...SMALL, ...RIGHT }}>{stats ? stats.minutes : '—'}</span>
        <span className="num" style={{ ...RIGHT, fontFamily: HEAD, color: bench || !points ? 'var(--mute)' : points > 0 ? GOOD : BAD }}>{points ?? '—'}</span>
      </Line>
      {open && <Why player={player} />}
    </div>
  );
}
