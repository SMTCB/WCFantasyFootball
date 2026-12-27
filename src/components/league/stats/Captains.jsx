import { useState } from 'react';
import { roundNo } from '../../../lib/roundReport';
import { SMALL } from './look';
import { Later, ManagerRow } from './parts';

// A square per round: was the captain the best of the eleven? Tapping one tells why.
export default function Captains({ captains, meId, tag }) {
  const [open, setOpen] = useState(null); // `${manager} ${round}`
  if (!captains.length) return <Later />;
  return captains.map(m => {
    const shown = m.rounds.find(r => open === `${m.user_id} ${r.round}`);
    const tone = m.rate >= 0.5 ? 'var(--positive)' : 'var(--danger)';
    return (
      <ManagerRow key={m.user_id} manager={m} isMe={m.user_id === meId} tag={tag} value={`${Math.round(m.rate * 100)}%`} tone={tone} bar={m.rate} barColor={tone}
        below={shown && <>Round {roundNo(shown.round)}: <b style={{ color: 'var(--paper)' }}>{shown.captain} scored {shown.points} pts</b>{shown.hit ? ', the best of the eleven' : `, the best other player ${shown.best} pts`}</>}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 5 }}>
          {m.rounds.map(r => {
            const key = `${m.user_id} ${r.round}`;
            return (
              <button key={key} type="button" className="hit-44 num" aria-pressed={open === key} aria-label={`Round ${roundNo(r.round)}: ${r.hit ? 'best choice' : 'not the best'}`} onClick={() => setOpen(open === key ? null : key)} style={{
                width: 24, height: 24, border: 'none', borderRadius: 4, cursor: 'pointer', fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--on-accent)',
                background: r.hit ? 'var(--positive)' : 'var(--danger)', outline: open === key ? '2px solid var(--paper)' : 'none', outlineOffset: 1,
              }}>{roundNo(r.round)}</button>
            );
          })}
          <span className="num" style={{ ...SMALL, marginLeft: 4 }}>{m.hits}/{m.rounds.length}</span>
        </div>
      </ManagerRow>
    );
  });
}
