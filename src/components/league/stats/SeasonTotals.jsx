import { POSITIONS } from '../../../lib/leagueStats';
import { COLOR, SMALL } from './look';
import { Later, ManagerRow } from './parts';

const NAME = { other: 'Bets and trades' };
const PARTS = [...POSITIONS, 'other'];

// Everybody's season as one bar: which positions the points came from. The leader's bar is the longest.
export default function SeasonTotals({ totals, meId, tag }) {
  const most = Math.max(...totals.map(m => m.total));
  if (!(most > 0)) return <Later />;
  return (
    <>
      <div style={{ ...SMALL, display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        {PARTS.map(p => <span key={p} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span aria-hidden style={{ width: 9, height: 9, background: COLOR[p] }} />{NAME[p] ?? p}</span>)}
      </div>
      {totals.map((m, i) => {
        const pieces = [...PARTS.map(p => [NAME[p] ?? p, p === 'other' ? m.other : m.parts[p], COLOR[p]]), ['Players', m.unplaced, 'var(--mute)']].filter(([, points]) => points > 0);
        return (
          <ManagerRow key={m.user_id} place={i + 1} manager={m} isMe={m.user_id === meId} tag={tag} value={m.total} below={m.transferCosts > 0 && `Includes −${m.transferCosts} for extra transfers`}>
            <div style={{ display: 'flex', height: 22, marginTop: 5, background: 'var(--elev)', borderRadius: 3, overflow: 'hidden' }}><Bar pieces={pieces} most={most} /></div>
          </ManagerRow>
        );
      })}
    </>
  );
}

function Bar({ pieces, most }) {
  return pieces.map(([name, points, color]) => (
    <span key={name} title={`${name}: ${points} pts`} className="num" style={{ width: `${(points / most) * 100}%`, background: color, display: 'grid', placeItems: 'center', overflow: 'hidden', fontSize: 'var(--fs-micro)', fontWeight: 800, color: 'var(--on-accent)' }}>
      {points / most > 0.05 && points}
    </span>
  ));
}
