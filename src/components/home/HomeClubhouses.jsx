import ClubhouseCard from './ClubhouseCard';

const BODY = { fontFamily: 'Archivo, sans-serif' };

// My Clubhouses on Home, and the way to one more. `card(circle)`: what its card needs.
export default function HomeClubhouses({ circles, card, archived, showArchived, onShowArchived, isMobile, onStartOrJoin }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--paper)' }}>
          Your Clubhouses
        </h2>
        {archived > 0 && (
          <button
            onClick={onShowArchived}
            style={{ minHeight: 'var(--tap)', padding: '0 4px', border: 'none', background: 'transparent', color: 'var(--mute)', ...BODY, fontSize: 'var(--fs-label)', cursor: 'pointer' }}
          >
            {showArchived ? '▾ Hide archived' : `▸ Show archived (${archived})`}
          </button>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 12 : 14 }}>
        {circles.map(circle => <ClubhouseCard key={circle.id} circle={circle} compact={isMobile} {...card(circle)} />)}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', border: '1.5px dashed var(--rule)', borderRadius: isMobile ? 16 : 18, padding: isMobile ? 16 : '18px 22px' }}>
          <div style={{ flex: 1, minWidth: 180 }}>
            <b style={{ display: 'block', ...BODY, fontWeight: 800, fontSize: 'var(--fs-body)', color: 'var(--paper)' }}>Another group of friends?</b>
            <p style={{ margin: '2px 0 0', ...BODY, fontSize: 'var(--fs-label)', color: 'var(--text-2)' }}>
              {isMobile ? 'Start one, or join with a code.' : 'Start a clubhouse for them, or join one with an invite code.'}
            </p>
          </div>
          <button
            onClick={onStartOrJoin}
            style={{ minHeight: 'var(--tap)', padding: '0 16px', background: 'var(--paper)', color: 'var(--card)', border: 'none', borderRadius: 999, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            Start or join
          </button>
        </div>
      </div>
    </div>
  );
}
