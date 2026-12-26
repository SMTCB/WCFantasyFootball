// The help texts of the League admin tab.
import { MONO, BODY, ghostBtn } from './look';

// ── Help overlay — renders on top of the admin panel with section-specific help ──
export function HelpOverlay({ topic, onClose }) {
  if (!topic) return null;

  const CONTENT = {
    commissioner: {
      title: 'Commissioner controls — how it works',
      sections: [
        {
          heading: 'What is this?',
          body: 'The season progress bar shows which stage your league is currently in. It reflects real database state — you do not click it to advance stages. Stages advance automatically as you complete the corresponding lifecycle operations below.',
        },
        {
          heading: 'Season stages',
          rows: [
            ['TRANSFER WINDOW', 'Active from league creation. Open/close via Lifecycle Operations.'],
            ['DRAFT DEADLINE',  'Advances when you set a draft deadline. Draft mode only — hidden for Classic leagues.'],
            ['ALLOCATION',      'Advances once the deadline passes and you run the allocation engine.'],
            ['IN SEASON',       'Active once allocation is complete and the season is underway.'],
          ],
        },
        {
          heading: 'Stage colours',
          body: '✓ Green = done.  ● Cyan = current stage (YOU ARE HERE).  Grey = not yet reached.',
        },
      ],
    },
    lifecycle: {
      title: 'Lifecycle operations — how it works',
      sections: [
        {
          heading: 'Classic vs Draft Mode',
          body: 'Classic: all managers can hold the same players. No draft — whoever buys first, keeps it. Draft section is hidden for Classic leagues.\n\nDraft: each player belongs to one manager. Season starts with a blind draft — managers submit up to 30 preferred players (no constraints during submission). The allocation engine resolves conflicts and builds squads. After that, transfers are first-come-first-served from the remaining unallocated pool.',
        },
        {
          heading: 'Transfer Window',
          body: 'Open between gameweeks so managers can buy and sell on the market. Close at least 1 hour before the first kickoff. For World Cup / tournament leagues the window is controlled by matchday deadlines — the OPEN/CLOSE buttons have no effect (shown as DEADLINE-CONTROLLED).',
        },
        {
          heading: 'Group Stage Draft',
          body: 'Set a pick deadline, then run allocation after it passes. Assigns 15 players per manager within €100M budget (GK≤2, DEF≤5, MID≤5, FWD≤3). One-way — cannot be undone. If you forget to run it, a cron fires automatically 4 hours before the first match.',
        },
        {
          heading: 'Cup format rules (automatic)',
          body: 'Eliminated clubs: managers cannot buy players from knocked-out clubs (existing holdings kept — they score 0). Club cap relaxes automatically as clubs exit: max 3 → 4 → 5 → no cap. In Draft mode, the no-repeat rule also relaxes as the player pool shrinks. All of this is automatic — no admin action needed.',
        },
        {
          heading: 'Score Recalculation',
          body: 'Re-fetches stats from Forza Football and reapplies the scoring engine. Safe to run multiple times — idempotent. Use "Score Latest Round" after any completed matchday, or enter a specific fixture ID to fix a single match.',
        },
      ],
    },
  };

  const content = CONTENT[topic];
  if (!content) return null;

  return (
    <div role="presentation"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 'var(--z-popover)',
        background: 'rgba(0,0,0,0.72)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div style={{
        background: 'var(--card)',
        border: '1px solid var(--rule)',
        width: '100%', maxWidth: 580,
        maxHeight: '80vh',
        display: 'flex', flexDirection: 'column',
        boxShadow: '0 24px 60px rgba(0,0,0,0.6)',
      }}>
        {/* Header */}
        <div style={{
          padding: '14px 18px',
          borderBottom: '1px solid var(--rule)',
          display: 'flex', alignItems: 'center', gap: 10,
          background: 'var(--bg)',
        }}>
          <span style={{ width: 3, height: 12, background: 'var(--accent)', flexShrink: 0 }} />
          <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)', flex: 1 }}>
            {content.title}
          </span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--mute)', cursor: 'pointer', fontSize: 'var(--fs-heading)', lineHeight: 1, padding: '0 2px' }}>✕</button>
        </div>
        {/* Body */}
        <div style={{ padding: '18px 20px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {content.sections.map((s, i) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--accent)' }}>
                {s.heading.toUpperCase()}
              </span>
              {s.body && (
                <p style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)', lineHeight: 1.6, margin: 0 }}>
                  {s.body}
                </p>
              )}
              {s.rows && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {s.rows.map(([k, v]) => (
                    <div key={k} style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10 }}>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', paddingTop: 2 }}>{k}</span>
                      <span style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)', lineHeight: 1.5 }}>{v}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        {/* Footer */}
        <div style={{ padding: '10px 18px', borderTop: '1px solid var(--rule)', display: 'flex', justifyContent: 'flex-end' }}>
          <button className="hit-44" onClick={onClose} style={{ ...ghostBtn, fontSize: 'var(--fs-label)', padding: '6px 14px' }}>CLOSE</button>
        </div>
      </div>
    </div>
  );
}
