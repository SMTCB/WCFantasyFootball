// The bench under the pitch on a computer: one row of small cards.
import ClubCrest from '../ClubCrest';
import { POS_TONE } from '../../lib/formations';

export default function DesktopBench({ players, selectedId, onTap, stripRef }) {
  return (
    <div ref={stripRef} data-testid="bench-strip-desktop" style={{
      flexShrink: 0, borderTop: '1px solid var(--rule)', scrollMarginBottom: 96,
      background: 'rgba(8,9,12,0.95)', padding: '12px 40px',
      display: 'flex', alignItems: 'center', gap: 12,
    }}>
      <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', flexShrink: 0 }}>BENCH</div>
      <div style={{ flex: 1, display: 'flex', gap: 10, flexWrap: 'nowrap', overflow: 'hidden' }}>
        {players.map((player) => {
          const pos = player.position;
          const posColor = POS_TONE[pos] ?? 'var(--pos-fwd)';
          const surname = player.name?.split(' ').slice(-1)[0]?.toUpperCase() ?? '?';
          return (
            <button className="hit-44"
              key={player.id}
              onClick={() => onTap(player)}
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '6px 10px 6px 8px',
                background: selectedId === player.id ? 'var(--accent-soft)' : 'var(--card)',
                border: `1px solid ${selectedId === player.id ? 'var(--accent)' : 'var(--rule)'}`,
                borderRadius: 4, cursor: 'pointer', flexShrink: 0,
              }}
            >
              <div style={{
                width: 28, height: 28, flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                border: `1.5px solid ${posColor}`, color: posColor,
                fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)',
              }}>{pos}</div>
              <ClubCrest name={player.club} size={26} />
              <div>
                <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--paper)', letterSpacing: '-0.01em' }}>{surname}</div>
                <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>{(player.club ?? '').substring(0, 3).toUpperCase()}{player.price > 0 ? ` · €${Number(player.price).toFixed(1)}M` : ''} · {Math.round(player.points ?? 0)} PTS</div>
                {player.fixtureStatus && (
                  <div style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: player.fixtureStatus.color, marginTop: 1 }}>{player.fixtureStatus.label}</div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
