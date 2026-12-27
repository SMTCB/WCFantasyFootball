import { mgrHue } from '../HubConstants';
import { roundNo } from '../../../lib/roundReport';
import { HEAD, SMALL } from './look';
import { Later } from './parts';

const W = 520, H = 180, LEFT = 40, RIGHT = 508, TOP = 14, BOTTOM = 156;

// Everybody's points added up, round by round.
export default function Progress({ progress: { rounds, lines }, meId }) {
  if (!rounds.length) return <Later />;
  const all = lines.flatMap(l => l.points);
  const high = Math.max(...all, 1), low = Math.min(...all, 0);
  const x = i => (rounds.length > 1 ? LEFT + (i / (rounds.length - 1)) * (RIGHT - LEFT) : LEFT);
  const y = v => BOTTOM - ((v - low) / (high - low)) * (BOTTOM - TOP);
  const label = { fontSize: 12, fontFamily: 'Archivo, sans-serif', fill: 'var(--mute)' };
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Points of each manager, round by round" style={{ width: '100%', maxWidth: 760, height: 'auto', display: 'block' }}>
        {[0, 0.25, 0.5, 0.75, 1].map(t => low + t * (high - low)).map(v => (
          <g key={v}>
            <line x1={LEFT} x2={RIGHT} y1={y(v)} y2={y(v)} stroke="var(--rule)" strokeWidth={0.6} />
            <text x={LEFT - 6} y={y(v) + 3} textAnchor="end" {...label}>{Math.round(v)}</text>
          </g>
        ))}
        {rounds.map((r, i) => <text key={r} x={x(i)} y={H - 6} textAnchor="middle" {...label}>R{roundNo(r)}</text>)}
        {[...lines].reverse().map(l => {
          const isMe = l.user_id === meId, color = mgrHue(l.username);
          return (
            <g key={l.user_id} opacity={isMe ? 1 : 0.6}>
              <polyline points={l.points.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={color} strokeWidth={isMe ? 2.2 : 1.4} strokeLinejoin="round" />
              {l.points.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={isMe ? 4 : 3} fill={color}><title>{l.username}: {v} pts</title></circle>)}
            </g>
          );
        })}
      </svg>
      <ol style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', listStyle: 'none', margin: 0, padding: 0 }}>
        {lines.map((l, i) => (
          <li key={l.user_id} style={{ ...SMALL, display: 'flex', alignItems: 'center', gap: 6, ...(l.user_id === meId && { color: 'var(--paper)', fontWeight: 700 }) }}>
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: mgrHue(l.username) }} />
            {l.username} <span className="num" style={{ fontFamily: HEAD, color: i ? 'var(--paper)' : 'var(--gold-text)' }}>{l.points.at(-1)}</span>
          </li>
        ))}
      </ol>
    </>
  );
}
