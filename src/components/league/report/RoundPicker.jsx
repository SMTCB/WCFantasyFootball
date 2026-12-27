import { roundNo } from '../../../lib/roundReport';
import { SMALL } from './look';

export default function RoundPicker({ rounds, round, running, onPick }) {
  if (rounds.length < 2) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '8px 18px', borderBottom: '1px solid var(--rule)', background: 'var(--card)', overflowX: 'auto', flexShrink: 0 }}>
      <span style={{ ...SMALL, flexShrink: 0, marginRight: 4 }}>Round</span>
      {rounds.map(({ matchday_id: id }) => {
        const on = id === round;
        const tone = on && running ? 'danger' : 'accent';
        return (
          <button key={id} type="button" aria-label={`Round ${roundNo(id)}`} aria-pressed={on} onClick={() => onPick(id)} style={{
            minWidth: 44, minHeight: 44, flexShrink: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--fs-label)', borderRadius: 'var(--radius)',
            border: `1px solid ${on ? `var(--${tone})` : 'var(--rule)'}`, color: on ? `var(--${tone})` : 'var(--mute)',
            background: !on ? 'transparent' : running ? 'var(--crit-soft)' : 'var(--accent-soft)',
          }}>{roundNo(id)}</button>
        );
      })}
    </div>
  );
}
