// Where the league is in its season: draft, allocation, rounds.
import { MONO, helpBtnStyle, fmtKickoff } from './look';

// Derive season stepper phases from real league data.
// Returns null if no league data is available (callers fall back to demo phases).
// windowType: 'matchday' (deadline-controlled tournament leagues) | 'manual' | null
function computePhases(league, memberCount = 0, windowType = null) {
  if (!league) return null;

  const now = new Date();
  const hasDraftDeadline = !!league.draft_deadline;
  const deadlinePassed = hasDraftDeadline && new Date(league.draft_deadline) <= now;
  const isDraft = league.format === 'noduplicate';
  const allocationDone = league.cup_phase && league.cup_phase !== 'pre_cup';
  const inSeason = allocationDone; // allocation done = in season

  // Bug #2: tournament leagues have a deadline-controlled window, so
  // `transfers_open` (always false by default) is meaningless for them.
  // Show "Auto-managed" so the stage sub-label isn't misleadingly "Closed".
  const twSub = windowType === 'matchday'
    ? 'Auto-managed · Deadline-controlled'
    : (league.transfers_open ? 'Open · transfers enabled' : 'Closed');

  if (!isDraft) {
    // Classic mode: 2 stages
    return [
      { id: 'transfers', label: 'Transfer window', state: 'active', sub: twSub },
      { id: 'season',    label: `IN SEASON · ${memberCount} MGRS`, state: allocationDone ? 'active' : 'todo', sub: 'Live' },
    ];
  }

  // Draft mode: 4 stages
  let currentIdx = 0;
  if (inSeason)              currentIdx = 3;
  else if (deadlinePassed)   currentIdx = 2;
  else if (hasDraftDeadline) currentIdx = 1;

  const stateFor = (idx) => idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : 'todo';

  return [
    { id: 'transfers',  label: 'Transfer window', state: stateFor(0), sub: twSub },
    { id: 'draft',      label: 'Draft deadline',  state: stateFor(1), sub: hasDraftDeadline ? fmtKickoff(league.draft_deadline) : 'Not set' },
    { id: 'allocation', label: 'ALLOCATION',       state: stateFor(2), sub: allocationDone ? 'Squads allocated' : deadlinePassed ? 'Processing…' : 'Awaiting draft' },
    { id: 'season',     label: `IN SEASON · ${memberCount} MGRS`, state: stateFor(3), sub: inSeason ? 'Live' : 'Awaiting allocation' },
  ];
}

// Season stepper (Zone A)
export function SeasonStepper({ leagueName = 'LEAGUE', memberCount = 0, league = null, windowType = null, onHelp }) {
  const phases = computePhases(league, memberCount, windowType) ?? [
    { id: 'transfers',  label: 'Transfer window', state: 'done',   sub: 'Closed' },
    { id: 'draft',      label: 'Draft deadline',  state: 'done',   sub: '15 Mar 19:00' },
    { id: 'allocation', label: 'ALLOCATION',       state: 'active', sub: 'Squads allocated' },
    { id: 'season',     label: 'In season · 14 managers', state: 'todo', sub: 'Awaiting allocation' },
  ];
  const tone = (s) => s === 'done' ? 'var(--positive)' : s === 'active' ? 'var(--accent)' : 'var(--mute)';
  return (
    <div data-tour="comm-season-stepper" style={{ padding: '18px 28px 22px', borderBottom: '1px solid var(--rule)', background: 'var(--card)', flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <span style={{ width: 3, height: 14, background: 'var(--purple)', flexShrink: 0 }} />
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>Commissioner controls</span>
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>· ADMIN ONLY · CHANGES TAKE EFFECT IMMEDIATELY</span>
        {onHelp && (
          <button onClick={onHelp} style={helpBtnStyle} title="How does this work?">?</button>
        )}
        <span style={{ flex: 1 }} />
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
          {leagueName.toUpperCase()} · {memberCount} MGRS
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${phases.length}, 1fr)`, position: 'relative', gap: 0 }}>
        <div style={{ position: 'absolute', top: 14, left: '10%', right: '10%', height: 1, background: 'var(--rule)' }} />
        {phases.map((p, i) => {
          const t = tone(p.state);
          return (
            <div key={p.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, position: 'relative' }}>
              <span style={{
                width: 28, height: 28, borderRadius: '50%',
                background: p.state === 'done' ? t : 'var(--card)',
                border: `1.5px solid ${t}`,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: MONO, fontSize: 'var(--fs-label)', fontWeight: 600,
                color: p.state === 'done' ? 'var(--bg)' : t,
                position: 'relative', zIndex: 1,
              }}>{p.state === 'done' ? '✓' : i + 1}</span>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: t, textAlign: 'center' }}>{p.label}</span>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', textAlign: 'center' }}>{p.sub}</span>
              {p.state === 'active' && (
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--accent)', border: '1px solid rgba(0,180,216,.33)', padding: '2px 6px', marginTop: 2 }}>● YOU ARE HERE</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Mobile accordion variants
export function MobSeasonStepper({ league = null, memberCount = 0, windowType = null, onHelp }) {
  const computed = computePhases(league, memberCount, windowType);
  const phases = computed
    ? computed.map(p => ({ label: p.id.toUpperCase(), state: p.state }))
    : [
        { label: 'TRANSFERS',  state: 'done' },
        { label: 'DRAFT',      state: 'done' },
        { label: 'ALLOCATION', state: 'active' },
        { label: 'SEASON',     state: 'todo' },
      ];
  return (
    <div style={{ padding: '14px 18px', background: 'var(--card)', borderBottom: '1px solid var(--rule)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <span style={{ width: 3, height: 12, background: 'var(--purple)', flexShrink: 0 }} />
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>COMMISSIONER</span>
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>· ADMIN ONLY</span>
        {onHelp && (
          <button onClick={onHelp} style={helpBtnStyle} title="How does this work?">?</button>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${phases.length}, 1fr)`, gap: 4, position: 'relative' }}>
        <div style={{ position: 'absolute', top: 11, left: '10%', right: '10%', height: 1, background: 'var(--rule)' }} />
        {phases.map((p, i) => {
          const tone = p.state === 'done' ? 'var(--positive)' : p.state === 'active' ? 'var(--accent)' : 'var(--mute)';
          return (
            <div key={p.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, zIndex: 1 }}>
              <span style={{
                width: 22, height: 22, borderRadius: '50%',
                background: p.state === 'done' ? tone : 'var(--card)',
                border: `1.5px solid ${tone}`,
                color: p.state === 'done' ? 'var(--bg)' : tone,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: MONO, fontSize: 'var(--fs-label)', fontWeight: 600,
              }}>{p.state === 'done' ? '✓' : i + 1}</span>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: tone, textAlign: 'center' }}>{p.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
