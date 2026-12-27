import { POS_COLOR } from '../league/trading/positionColor';
import { DISPLAY, rule, small } from './look';

const surname = p => p.name.split(' ').pop().toUpperCase();
const clock = iso => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const cut = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

function PlayerRow({ player: p, started }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 20px', borderTop: rule }}>
      <span style={{ ...small, color: POS_COLOR[p.position] ?? 'var(--mute)', width: 28, flexShrink: 0 }}>{p.position}</span>
      <span style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-label)', letterSpacing: '-0.01em', flex: 1, ...cut }}>{surname(p)}</span>
      {p.isCaptain && <span aria-label="Captain" style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-micro)', background: 'var(--gold)', color: 'var(--bg)', padding: '0 4px', flexShrink: 0 }}>C</span>}
      <span style={{ ...small, width: 28, textAlign: 'right', flexShrink: 0 }}>{started && p.minutes != null ? `${p.minutes}'` : '—'}</span>
      <span style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-body)', color: started && p.points > 0 ? 'var(--paper)' : 'var(--mute)', width: 24, textAlign: 'right', flexShrink: 0 }}>
        {started ? Math.round(p.points) : '—'}
      </span>
    </div>
  );
}

function Match({ match: m }) {
  const started = m.status !== 'scheduled';
  const [when, color] = m.status === 'live' ? ['LIVE', 'var(--danger)'] : m.status === 'finished' ? ['FT', 'var(--positive)'] : [clock(m.kickoff_at), 'var(--mute)'];
  return (
    <div style={{ borderTop: rule }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 20px' }}>
        <span style={{ ...small, letterSpacing: '.16em', flexShrink: 0, color }}>{when}</span>
        <span style={small}>{m.home_team}{started ? ` ${m.home_score ?? 0}–${m.away_score ?? 0} ` : ' vs '}{m.away_team}</span>
      </div>
      {m.players.map(p => <PlayerRow key={p.id} player={p} started={started} />)}
    </div>
  );
}

/** My team in a round that is being played, match by match, with the points so far. */
export default function RoundCard({ card }) {
  return (
    <section aria-label={`${card.label}, ${card.league}`} style={{ borderBottom: '2px solid var(--rule)', background: 'var(--elev)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 20px 9px', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span className="animate-live-pulse" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--danger)', flexShrink: 0 }} />
          <span style={{ ...small, letterSpacing: '.12em', color: 'var(--paper)', flexShrink: 0 }}>{card.label.toUpperCase()}</span>
          <span style={{ ...small, letterSpacing: '.12em', flexShrink: 0, color: 'var(--danger)', padding: '1px 5px', border: '1px solid rgba(185,28,28,.4)' }}>IN PROGRESS</span>
          <span style={{ ...small, ...cut }}>{(card.league ?? '').toUpperCase()}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 3, flexShrink: 0 }}>
          <span style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-title)', letterSpacing: '-0.02em', color: 'var(--paper)' }}>{card.total}</span>
          <span style={{ ...small, letterSpacing: '.12em' }}>PTS</span>
        </div>
      </div>
      {card.matches.map(m => <Match key={m.id} match={m} />)}
      {card.rest.length > 0 && (
        <div style={{ ...small, padding: '6px 20px 9px', borderTop: rule, letterSpacing: '.1em' }}>NO FIXTURE · {card.rest.map(surname).join(' · ')}</div>
      )}
    </section>
  );
}
