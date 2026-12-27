import { useState } from 'react';
import { COLOR, HEAD, SMALL } from './look';
import { Choice, Later, ManagerRow, Part } from './parts';

export function ManagerValue({ managers, meId, tag }) {
  if (!managers.some(m => m.points > 0)) return <Later />;
  return managers.map((m, i) => (
    <ManagerRow key={m.user_id} place={i + 1} manager={m} isMe={m.user_id === meId} tag={tag} value={m.value.toFixed(2)} unit="pts per £M" bar={m.value / managers[0].value} below={`${m.points} pts · eleven worth £${m.cost.toFixed(1)}M`} />
  ));
}

const RIGHT = { textAlign: 'right' };

// The seven players who gave the most, or the least, for their price. Only who is in somebody's eleven and has played.
export function PlayerValue({ players }) {
  const [worst, setWorst] = useState(false);
  const shown = (worst ? [...players].reverse() : players).slice(0, 7);
  return (
    <Part title={worst ? 'Worst value: a high price, few points' : 'Best value: more points than the price says'} accent={worst ? 'var(--danger)' : 'var(--positive)'}
      note="Points of the season for each million, of players in somebody's eleven who have played."
      right={<span style={{ display: 'flex', gap: 6 }}><Choice on={!worst} onClick={() => setWorst(false)}>Best</Choice><Choice on={worst} onClick={() => setWorst(true)}>Worst</Choice></span>}>
      {!shown.length ? <Later /> : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-label)' }}>
          <thead><tr style={SMALL}>{['', 'Player', 'Pts', '£M', 'Value'].map((h, i) => <th key={h} style={{ fontWeight: 400, padding: '4px 6px', textAlign: i > 1 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
          <tbody>
            {shown.map(p => (
              <tr key={p.id} style={{ borderTop: '1px solid var(--rule)' }}>
                <td style={{ padding: 6, fontSize: 'var(--fs-micro)', fontWeight: 700, color: COLOR[p.position] }}>{p.position}</td>
                <td style={{ padding: 6 }}><b>{p.name}</b><div style={SMALL}>{p.owners.join(' · ')}</div></td>
                <td className="num" style={{ ...RIGHT, padding: 6 }}>{p.points}</td>
                <td className="num" style={{ ...RIGHT, padding: 6, color: 'var(--mute)' }}>{p.price.toFixed(1)}</td>
                <td className="num" style={{ ...RIGHT, padding: 6, fontFamily: HEAD }}>{p.value.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Part>
  );
}
