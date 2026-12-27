import { useState } from 'react';
import { roundNo } from '../../../lib/roundReport';
import { SMALL } from './look';
import { Choice, Later, ManagerRow } from './parts';

// Points a better choice from the same fifteen would have had, in all finished rounds or in one.
export default function Bench({ bench, meId, tag }) {
  const [round, setRound] = useState(null);
  if (!bench.length) return <Later />;
  const rounds = [...new Set(bench.flatMap(m => m.rounds.map(r => r.round)))].sort((a, b) => roundNo(a) - roundNo(b));
  const rows = bench.map(m => {
    const counted = m.rounds.filter(r => !round || r.round === round);
    return { ...m, points: counted.reduce((sum, r) => sum + r.points, 0), played: counted.length };
  }).filter(m => m.played).sort((a, b) => a.points - b.points);
  const most = Math.max(...rows.map(m => m.points), 1);
  return (
    <>
      <div style={{ ...SMALL, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <span>Round</span>
        <Choice on={!round} onClick={() => setRound(null)}>All</Choice>
        {rounds.map(r => <Choice key={r} on={round === r} label={`Round ${roundNo(r)}`} onClick={() => setRound(r)}>{roundNo(r)}</Choice>)}
      </div>
      {rows.map((m, i) => (
        <ManagerRow key={m.user_id} place={i + 1} manager={m} isMe={m.user_id === meId} tag={tag} value={m.points} unit="missed" bar={m.points / most}
          below={m.points === 0 ? 'Nobody on the bench did better' : !round && `${(m.points / m.played).toFixed(1)} per round`} />
      ))}
    </>
  );
}
