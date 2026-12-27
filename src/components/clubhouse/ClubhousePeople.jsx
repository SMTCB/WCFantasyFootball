import { useState } from 'react';
import useConfirmDialog from '../../hooks/useConfirmDialog';

const BODY = { fontFamily: 'Archivo, sans-serif' };

function Count({ n, of }) {
  return (
    <div style={{ textAlign: 'right' }}>
      <div style={{ ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--paper)' }}>{n}</div>
      <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>{of}</div>
    </div>
  );
}

function formatJoinDate(isoString) {
  if (!isoString) return null;
  return new Date(isoString).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Everyone in the Clubhouse, the owner first. `onRemove(userId)` is only used for an owner. */
export default function ClubhousePeople({ members, isOwner, meId, metaStandings, records, onChallenge, onRemove }) {
  const [problem, setProblem] = useState(null);
  const [ask, dialog] = useConfirmDialog();

  const remove = m => ask({
    title: `Remove ${m.username}?`,
    body: 'They can no longer open this Clubhouse. They stay in the leagues they play in, and can join again with the invite code.',
    confirmLabel: 'Remove',
    onConfirm: async () => {
      setProblem(null);
      try { await onRemove(m.user_id); }
      catch { setProblem(`${m.username} could not be removed. Try again.`); }
    },
  });

  const metaByUser = new Map((metaStandings ?? []).map(s => [s.user_id, s]));
  const owners  = members.filter(m => m.role === 'owner');
  const regular = members.filter(m => m.role !== 'owner');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {dialog}
      {problem && <div role="alert" style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)', padding: '4px 0' }}>{problem}</div>}
      {[...owners, ...regular].map(m => {
        const meta = metaByUser.get(m.user_id);
        const joinDate = formatJoinDate(m.joined_at);
        const rec = records?.get(m.user_id);
        return (
          <div
            key={m.user_id}
            data-testid="member"
            style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)', minHeight: 'var(--tap)', flexWrap: 'wrap' }}
          >
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: m.role === 'owner' ? 'var(--accent)' : 'var(--elev)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <span style={{ ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, color: m.role === 'owner' ? 'var(--on-accent)' : 'var(--paper)' }}>
                {(m.username?.[0] ?? '?').toUpperCase()}
              </span>
            </div>
            <div style={{ flex: 1, minWidth: 120 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {m.username}
                </span>
                {m.role === 'owner' && (
                  <span style={{
                    ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--gold-text)',
                    border: '1px solid var(--gold)', borderRadius: 4, padding: '1px 5px', flexShrink: 0,
                  }}>
                    OWNER
                  </span>
                )}
              </div>
              {joinDate && (
                <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 2 }}>
                  Joined {joinDate}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 14, flexShrink: 0 }}>
              {records && <Count n={rec ? `${rec.won}/${rec.played}` : '0/0'} of="BETS WON" />}
              {meta && <Count n={meta.trophy_count} of="TROPHIES" />}
            </div>
            {m.user_id !== meId && onChallenge && (
              <button className="hit-44" aria-label={`Challenge ${m.username}`}
                onClick={() => onChallenge(m.user_id)}
                style={{ padding: '5px 10px', background: 'transparent', border: '1px solid var(--gold)', borderRadius: 4, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--gold-text)', cursor: 'pointer', flexShrink: 0 }}
              >Challenge</button>
            )}
            {isOwner && m.role !== 'owner' && m.user_id !== meId && (
              <button className="hit-44" aria-label={`Remove ${m.username}`}
                onClick={() => remove(m)}
                style={{ padding: '5px 10px', background: 'transparent', border: '1px solid var(--danger)', borderRadius: 4, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--danger)', cursor: 'pointer', flexShrink: 0 }}
              >Remove</button>
            )}
          </div>
        );
      })}
    </div>
  );
}
