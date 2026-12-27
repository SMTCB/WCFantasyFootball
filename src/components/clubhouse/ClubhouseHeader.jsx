import { useViewport } from '../../hooks/useViewport';
import MembersTable from './MembersTable';

const HEAD = { fontFamily: 'Archivo Black, sans-serif' };
const BODY = { fontFamily: 'Archivo, sans-serif' };

const Gear = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>
);

const Legend = () => (
  <div aria-hidden style={{ display: 'flex', justifyContent: 'center', gap: 16, flexWrap: 'wrap', ...BODY, fontSize: 'var(--fs-micro)', fontWeight: 600, color: 'var(--mute)' }}>
    {[['var(--gold)', 'you'], ['var(--positive)', 'here now'], ['var(--rule)', 'away']].map(([c, l]) => (
      <span key={l} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: c }} />{l}
      </span>
    ))}
  </div>
);

/**
 * The name, how I do in its leagues, and the people around the table (MD-4), with who is here now (MD-5).
 * `onSettings` only for an owner; `bell` is the notification bell.
 */
export default function ClubhouseHeader({ circle, leagueCount, line, members, meId, hereIds, latest, bell, inSettings, onSettings, onInvite }) {
  const { isDesktop, width } = useViewport();
  const gear = onSettings && (
    <button
      onClick={onSettings}
      aria-label="Clubhouse settings"
      className="hit-44"
      style={{ minWidth: 'var(--tap)', minHeight: 'var(--tap)', background: 'transparent', border: 'none', color: inSettings ? 'var(--accent)' : 'var(--mute)', cursor: 'pointer', display: 'grid', placeItems: 'center' }}
    >
      <Gear />
    </button>
  );
  const invite = circle?.invite_code && (
    <button
      onClick={onInvite}
      title="Invite people to this Clubhouse"
      style={{ minHeight: 'var(--tap)', padding: '8px 18px', background: 'var(--accent)', border: 'none', borderRadius: 'var(--radius)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: isDesktop ? 'auto' : '100%' }}
    >
      <span style={{ ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--on-accent)' }}>Invite</span>
    </button>
  );
  const eyebrow = (
    <div style={{ ...BODY, fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--mute)', marginBottom: 6 }}>
      Clubhouse{circle && leagueCount > 0 ? ` · ${leagueCount} ${leagueCount === 1 ? 'league' : 'leagues'}` : ''}
      {circle?.is_public && <span style={{ color: 'var(--positive)' }}> · Public</span>}
    </div>
  );
  const name = (
    <h1 style={{ ...HEAD, fontSize: isDesktop ? 'var(--fs-display)' : 'var(--fs-title)', color: 'var(--paper)', margin: 0, lineHeight: 1.02, letterSpacing: '-.01em', overflowWrap: 'anywhere' }}>
      {circle ? circle.name : 'Clubhouse'}
    </h1>
  );
  const sub = line && (
    <p style={{ ...BODY, fontSize: 'var(--fs-body)', color: 'var(--text-2)', margin: '10px 0 0', lineHeight: 1.4 }}>{line}</p>
  );
  const table = circle && members.length > 0 && (
    <MembersTable
      members={members}
      meId={meId}
      hereIds={hereIds}
      latest={latest}
      size={isDesktop ? 380 : Math.min(290, width - 40)}
      showNames={isDesktop}
    />
  );

  if (isDesktop) {
    return (
      <div style={{ background: 'var(--card)', borderBottom: '1px solid var(--rule)', padding: '28px 32px 22px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: table ? 'minmax(0, 1fr) 440px' : 'minmax(0, 1fr)', gap: 32, alignItems: 'center', maxWidth: 1280, margin: '0 auto' }}>
          <div style={{ minWidth: 0 }}>
            {eyebrow}
            {name}
            {sub}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 20 }}>
              {invite}
              <span style={{ flex: 1 }} />
              {gear}
              {bell}
            </div>
          </div>
          {table && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, paddingTop: 18 }}>
              {table}
              <Legend />
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div style={{ background: 'var(--card)', borderBottom: '1px solid var(--rule)', padding: '18px 20px 18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          {eyebrow}
          {name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {gear}
          {bell}
        </div>
      </div>
      {sub}
      {table && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, marginTop: 22 }}>
          {table}
          <Legend />
        </div>
      )}
      {invite && <div style={{ marginTop: 16 }}>{invite}</div>}
    </div>
  );
}
