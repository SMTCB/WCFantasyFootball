import { useState } from 'react';
import useConfirmDialog from '../../hooks/useConfirmDialog';
import LinkLeagues from './LinkLeagues';
import LeagueAdmins from './LeagueAdmins';
import { Said, SectionLabel } from './settingsParts';
import { BODY } from './settingsStyles';

const NAME_OF = { isPublic: 'is_public', p2pEnabled: 'p2p_betting_enabled', archived: 'archived' };

function Toggle({ label, sublabel, value, onToggle }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px', background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 8 }}>
      <div>
        <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)', fontWeight: 600 }}>{label}</div>
        <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 2 }}>{sublabel}</div>
      </div>
      <button
        onClick={onToggle}
        style={{
          flexShrink: 0,
          width: 44, height: 24, borderRadius: 12,
          background: value ? 'var(--accent)' : 'var(--elev)',
          border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.15s',
        }}
        aria-checked={value}
        aria-label={label}
        role="switch"
      >
        <div style={{
          position: 'absolute', top: 3, left: value ? 23 : 3,
          width: 18, height: 18, borderRadius: '50%', background: 'var(--on-accent)',
          transition: 'left 0.15s',
        }} />
      </button>
    </div>
  );
}

/** For the owner. Give it `key={circle.id}`: what is typed belongs to one Clubhouse. */
export default function ClubhouseSettings({ circle, members, club }) {
  const [name, setName] = useState(circle.name);
  const [savingName, setSavingName] = useState(false);
  const [nameSaid, setNameSaid] = useState(null);
  const [pending, setPending] = useState({}); // a switch moves at once and goes back if refused
  const [problem, setProblem] = useState(null);
  const [ask, dialog] = useConfirmDialog();
  const now = key => pending[key] ?? circle[NAME_OF[key]] ?? false;
  const nameUnchanged = savingName || !name.trim() || name.trim() === circle.name;

  async function saveName(e) {
    e.preventDefault();
    if (nameUnchanged) return;
    setSavingName(true); setNameSaid(null);
    try {
      await club.updateSettings(circle.id, { name: name.trim() });
      setNameSaid({ ok: true, text: 'Saved' });
      setTimeout(() => setNameSaid(null), 2000);
    } catch (err) {
      setNameSaid({ text: err.message });
    } finally {
      setSavingName(false);
    }
  }

  async function change(key, next) {
    setPending(p => ({ ...p, [key]: next })); setProblem(null);
    try { await club.updateSettings(circle.id, { [key]: next }); }
    catch (err) { setProblem(`Not saved: ${err.message}`); }
    finally { setPending(p => ({ ...p, [key]: undefined })); }
  }

  const toggleArchived = () => (now('archived') ? change('archived', false) : ask({
    title: 'Archive this Clubhouse?',
    body: 'It will be hidden from your switcher and Home dashboard until you reactivate. Nothing is deleted.',
    confirmLabel: 'Archive',
    onConfirm: () => change('archived', true),
  }));

  return (
    <div>
      {dialog}
      {now('archived') && (
        <div style={{ padding: '10px 14px', marginBottom: 16, background: 'var(--elev)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)', ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
          ARCHIVED{circle.archived_at ? ` · SINCE ${new Date(circle.archived_at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}. Hidden from your switcher and Home dashboard.
        </div>
      )}

      <SectionLabel>Clubhouse Name</SectionLabel>
      <form onSubmit={saveName} style={{ display: 'flex', gap: 8 }}>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={40} aria-label="Clubhouse name" className="ffl-input" style={{ flex: 1 }} />
        <button
          type="submit"
          disabled={nameUnchanged}
          style={{ padding: '10px 16px', background: nameUnchanged ? 'var(--mute)' : 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 6, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
        >
          {savingName ? '…' : 'SAVE'}
        </button>
      </form>
      <Said {...nameSaid} />

      <SectionLabel>Visibility & Features</SectionLabel>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Toggle label="Public Clubhouse" sublabel="Anyone can find and join via search." value={now('isPublic')} onToggle={() => change('isPublic', !now('isPublic'))} />
        <Toggle label="Bets with the group" sublabel="On by default. Turn off to allow only one-on-one bets." value={now('p2pEnabled')} onToggle={() => change('p2pEnabled', !now('p2pEnabled'))} />
      </div>

      <SectionLabel>Archive</SectionLabel>
      <Toggle label="Archive this Clubhouse" sublabel="Hides it from your switcher and Home dashboard. Nothing is deleted — reactivate any time." value={now('archived')} onToggle={toggleArchived} />
      <Said text={problem} />

      <SectionLabel>Linked Leagues</SectionLabel>
      <LinkLeagues circleId={circle.id} club={club} />

      <SectionLabel>League admins</SectionLabel>
      <LeagueAdmins circleId={circle.id} members={members} club={club} />
    </div>
  );
}
