import { CUT, HEAD, SMALL } from './look';

// The matches of the round, with the score once they have started.
export default function Matches({ fixtures }) {
  if (!fixtures.length) return <p style={{ ...SMALL, margin: 0, padding: 24, textAlign: 'center' }}>No fixtures</p>;
  return fixtures.map(f => {
    const live = f.status === 'live' || f.status === 'in_progress';
    const started = live || f.status === 'finished';
    const team = { flex: 1, fontSize: 'var(--fs-label)', color: 'var(--paper)', ...CUT };
    return (
      <div key={f.id} style={{ padding: '10px 18px', borderBottom: '1px solid var(--rule)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ ...team, textAlign: 'right' }}>{f.home_team}</span>
          <span className="num" style={{ fontFamily: HEAD, minWidth: 52, textAlign: 'center', color: live ? 'var(--danger)' : started ? 'var(--paper)' : 'var(--mute)' }}>
            {started ? `${f.home_score ?? '–'} – ${f.away_score ?? '–'}` : f.kickoff_at ? new Date(f.kickoff_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
          </span>
          <span style={team}>{f.away_team}</span>
        </div>
        {started && <div style={{ ...SMALL, textAlign: 'center', marginTop: 3, ...(live && { color: 'var(--danger)' }) }}>{live ? '● Live' : 'FT'}</div>}
      </div>
    );
  });
}
