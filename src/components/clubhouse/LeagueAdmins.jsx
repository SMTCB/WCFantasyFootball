import { useState } from 'react';
import { LoadButton, Said } from './settingsParts';
import { BODY, HEAD, ROW } from './settingsStyles';

const GROUPS = [
  { label: 'Leagues', type: 'league', key: 'leagues' },
  { label: 'F1 leagues', type: 'paddock', key: 'f1' },
  { label: 'Tennis Boxes', type: 'player_box', key: 'tennis' },
];

function League({ league, members, busy, onAdd, onRemove }) {
  const [pick, setPick] = useState('');
  const admins = league.assigned_admins;
  return (
    <div style={ROW}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div style={{ ...HEAD, fontSize: 'var(--fs-body)', color: 'var(--paper)' }}>{league.name}</div>
        <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', whiteSpace: 'nowrap' }}>Creator: {league.creator_username ?? '—'}</div>
      </div>
      {admins.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {admins.map(a => (
            <div key={a.user_id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', background: 'var(--elev)', borderRadius: 6, ...BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>
              {a.username}
              <button
                onClick={() => onRemove(a.user_id)}
                disabled={busy}
                aria-label={`Remove ${a.username}`}
                style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 0, fontSize: 'var(--fs-label)', lineHeight: 1 }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <select value={pick} onChange={e => setPick(e.target.value)} aria-label={`New admin of ${league.name}`} className="ffl-input ffl-input--sm" style={{ flex: 1 }}>
          <option value="">Assign admin…</option>
          {members.filter(m => !admins.some(a => a.user_id === m.user_id)).map(m => (
            <option key={m.user_id} value={m.user_id}>{m.username}</option>
          ))}
        </select>
        <button className="hit-44"
          onClick={async () => { if (await onAdd(pick)) setPick(''); }}
          disabled={!pick || busy}
          style={{ padding: '6px 12px', background: !pick ? 'var(--mute)' : 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 6, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
        >
          {busy ? '…' : 'ADD'}
        </button>
      </div>
    </div>
  );
}

/** Who may run each league of this Clubhouse, besides the person who made it. */
export default function LeagueAdmins({ circleId, members, club }) {
  const [leagues, setLeagues] = useState(null);
  const [busy, setBusy] = useState(null); // 'list', or the league being changed
  const [problem, setProblem] = useState(null);

  // Runs `change`, then shows the list as it now is. True when all went well.
  async function run(what, change) {
    setBusy(what); setProblem(null);
    try {
      await change?.();
      setLeagues(await club.getCircleCompetitionAdmins(circleId));
      return true;
    } catch (err) {
      setProblem(err.message);
      return false;
    } finally {
      setBusy(null);
    }
  }

  const groups = GROUPS.filter(g => leagues?.[g.key]?.length);
  return (
    <>
      {leagues === null ? (
        <LoadButton loading={busy === 'list'} onClick={() => run('list')}>+ MANAGE COMPETITION ADMINS →</LoadButton>
      ) : groups.length === 0 ? (
        <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', textAlign: 'center', padding: '16px 0' }}>
          No competitions linked to this Clubhouse yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {groups.map(({ label, type, key }) => (
            <div key={type}>
              <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 6 }}>{label}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {leagues[key].map(l => (
                  <League
                    key={l.id} league={l} members={members} busy={busy === l.id}
                    onAdd={userId => run(l.id, () => club.setCompetitionAdmin(circleId, type, l.id, userId))}
                    onRemove={userId => run(l.id, () => club.removeCompetitionAdmin(circleId, type, l.id, userId))}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <Said text={problem} />
    </>
  );
}
