// Who has handed in a draft list, and who has not.
import { MONO } from './look';

// Draft submission tracker — commissioner-only, shown in the DRAFT lifecycle card
export function DraftSubmissionTracker({ members, submitted }) {
  const total     = members.length;
  const doneCount = members.filter(m => submitted.has(m.user_id)).length;
  const allDone   = doneCount === total;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {/* Summary bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
          SUBMISSIONS
        </span>
        <span style={{
          fontFamily: MONO, fontSize: 'var(--fs-label)', padding: '2px 7px',
          border: `1px solid ${allDone ? 'rgba(34,197,94,.4)' : 'rgba(245,158,11,.4)'}`,
          background: allDone ? 'rgba(34,197,94,.06)' : 'rgba(245,158,11,.06)',
          color: allDone ? 'var(--positive)' : 'var(--warn)',
        }}>
          {doneCount}/{total} {allDone ? '· ALL IN ✓' : '· WAITING'}
        </span>
      </div>
      {/* Per-manager rows */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {members.map(m => {
          const done     = submitted.has(m.user_id);
          const username = m.users?.username ?? m.user_id.slice(0, 8);
          return (
            <div key={m.user_id} style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '4px 8px',
              background: done ? 'rgba(34,197,94,.04)' : 'var(--bg)',
              border: `1px solid ${done ? 'rgba(34,197,94,.2)' : 'var(--rule)'}`,
            }}>
              <span style={{
                fontFamily: MONO, fontSize: 'var(--fs-label)',
                color: done ? 'var(--positive)' : 'var(--danger)',
                width: 12, textAlign: 'center', flexShrink: 0,
              }}>
                {done ? '✓' : '✗'}
              </span>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: done ? 'var(--paper)' : 'var(--mute)', flex: 1 }}>
                {username}
              </span>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: done ? 'var(--positive)' : 'var(--mute)' }}>
                {done ? 'SUBMITTED' : 'PENDING'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
