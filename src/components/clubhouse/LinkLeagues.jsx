import { useState } from 'react';
import { LoadButton, Said } from './settingsParts';
import { BODY, HEAD, ROW } from './settingsStyles';

/** Bring a league I run, and that is in no Clubhouse yet, into this one. */
export default function LinkLeagues({ circleId, club }) {
  const [leagues, setLeagues] = useState(null);
  const [busy, setBusy] = useState(null); // 'list', or the league being linked
  const [said, setSaid] = useState(null);

  async function load() {
    setBusy('list'); setSaid(null);
    try { setLeagues(await club.getOwnerLinkableLeagues(circleId)); }
    catch (err) { setSaid({ text: err.message }); }
    finally { setBusy(null); }
  }

  async function link(id) {
    setBusy(id); setSaid(null);
    try {
      await club.linkLeague(circleId, id);
      setLeagues(prev => prev.filter(l => l.id !== id));
      setSaid({ ok: true, text: 'League linked' });
      setTimeout(() => setSaid(null), 2000);
    } catch (err) {
      setSaid({ text: err.message === 'NOT_COMMISSIONER' ? 'You must be commissioner of that league.' : err.message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {leagues === null ? (
        <LoadButton loading={busy === 'list'} onClick={load}>+ LINK AN EXISTING LEAGUE →</LoadButton>
      ) : leagues.length === 0 ? (
        <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', textAlign: 'center', padding: '16px 0' }}>
          All your leagues are already linked — or you are not a commissioner of any unlinked league.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {leagues.map(l => (
            <div key={l.id} style={{ ...ROW, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <div style={{ ...HEAD, fontSize: 'var(--fs-body)', color: 'var(--paper)' }}>{l.name}</div>
                {l.format && <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 2 }}>{l.format}</div>}
              </div>
              <button
                onClick={() => link(l.id)}
                disabled={busy === l.id}
                style={{ padding: '7px 14px', background: busy === l.id ? 'var(--mute)' : 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 6, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                {busy === l.id ? '…' : 'LINK'}
              </button>
            </div>
          ))}
        </div>
      )}
      <Said {...said} />
    </>
  );
}
