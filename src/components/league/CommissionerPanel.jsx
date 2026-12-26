import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import BetCreatorPanel from './BetCreatorPanel';
import useConfirmDialog from '../../hooks/useConfirmDialog';
import { CHIPS } from '../../lib/chips';
import { formatBetReward } from '../../lib/betRewards';
import {
  MODE_LABEL, MODE_HELP, MODE_HELP_LONG, MIN_NOTICE_MS, KICKOFF_BUFFER_MS, fmtDraftTime, toLocalInput, suggestDraftTime, draftErrorMessage,
} from '../../lib/wishlistDraft';
import { Glyph, Icon } from '../UiIcons';
// HubShared is NOT imported here — LeagueScreen imports it directly, and
// CommissionerPanel→HubShared at depth 2 causes a Rolldown TDZ crash in
// the production bundle. All four exports are inlined below instead.
// BetCreatorPanel is safe: LeagueScreen does NOT import it directly.

// ─────────────────────────────────────────────────────────────────────────────
// Design tokens (mirrors docs/brand/ADMIN TAB/tokens.css)
// ─────────────────────────────────────────────────────────────────────────────
const MONO    = "Archivo, sans-serif";
const DISPLAY = "'Archivo Black', sans-serif";
const BODY    = "'Archivo', sans-serif";

// ── Inlined from HubShared (TDZ-safe copies) ─────────────────────────────────
function HubSectionLabel({ label, sub, tone = 'var(--accent)', right, helpBtn }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px', borderBottom: '1px solid var(--rule)', background: 'var(--card)', flexShrink: 0 }}>
      <span style={{ width: 3, height: 14, background: tone, flexShrink: 0 }} />
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{label}</span>
      {helpBtn}
      {sub && <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>· {sub}</span>}
      <span style={{ flex: 1 }} />
      {right}
    </div>
  );
}
function MgrTag({ mono = '???', hue = '#8B95A1', size = 18, dim = false }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: size + 10, height: size, padding: '0 4px', background: dim ? 'transparent' : `${hue}18`, border: `1px solid ${hue}${dim ? '44' : '66'}`, color: hue, fontFamily: MONO, fontSize: size <= 16 ? 9 : 10, fontWeight: 600, lineHeight: 1, flexShrink: 0 }}>{mono}</span>
  );
}

const _HUES = ['#00B4D8','#E0A800','#A855F7','#22C55E','#F59E0B','#34D399','#7DD3FC','#FB7185','#FCD34D','#C4B5FD','#67E8F9'];
function mgrHue(str = '') { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) & 0xffff; return _HUES[h % _HUES.length]; }
const mgrMono = (u = '') => u.substring(0, 3).toUpperCase() || '???';

const btnBase = {
  padding: '11px 16px', border: 0, cursor: 'pointer',
  fontFamily: DISPLAY, fontSize: 'var(--fs-label)', fontWeight: 400,
};
const ghostBtn = {
  ...btnBase, background: 'transparent', border: '1px solid var(--rule)', color: 'var(--mute)',
  fontFamily: MONO, fontWeight: 600,
};

const helpBtnStyle = {
  background: 'var(--elev)',
  border: '1px solid var(--rule)',
  color: 'var(--paper)',
  cursor: 'pointer',
  width: 18,
  height: 18,
  borderRadius: '50%',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: MONO,
  fontSize: 'var(--fs-label)',
  fontWeight: 700,
  letterSpacing: 0,
  flexShrink: 0,
  padding: 0,
  lineHeight: 1,
};

// ── Help overlay — renders on top of the admin panel with section-specific help ──
function HelpOverlay({ topic, onClose }) {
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
          heading: 'Knockout Draft (cup leagues)',
          body: 'A second draft run at the group → knockout transition. Same mechanics as the group draft. Locked until group allocation is confirmed. Set a new deadline, managers submit 30 new picks from the surviving club pool, then run allocation.',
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

// Format a kickoff ISO timestamp to a short readable string
function fmtKickoff(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit',
  });
}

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

// ─────────────────────────────────────────────────────────────────────────────
// Season stepper (Zone A)
// ─────────────────────────────────────────────────────────────────────────────
function SeasonStepper({ leagueName = 'LEAGUE', memberCount = 0, league = null, windowType = null, onHelp }) {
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

// ─────────────────────────────────────────────────────────────────────────────
// Wizard sub-components
// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// Draft submission tracker — commissioner-only, shown in the DRAFT lifecycle card
// ─────────────────────────────────────────────────────────────────────────────
function DraftSubmissionTracker({ members, submitted }) {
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

function WizField({ label, sub, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{label}</span>
        {sub && <span style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>{sub}</span>}
      </div>
      {children}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Resolve pending bets (Zone B right)
// ─────────────────────────────────────────────────────────────────────────────
// ── Void confirmation modal — platform-styled warning, no timer ───────────────
function VoidConfirmModal({ bet, onConfirm, onCancel }) {
  if (!bet) return null;
  return (
    <div role="presentation"
      onClick={e => { if (e.target === e.currentTarget) onCancel(); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 'var(--z-popover-top)',
        background: 'rgba(0,0,0,0.78)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div style={{
        background: 'var(--card)',
        border: '1px solid rgba(239,68,68,.45)',
        width: '100%', maxWidth: 440,
        boxShadow: '0 24px 60px rgba(0,0,0,0.7)',
      }}>
        {/* Header */}
        <div style={{
          padding: '14px 18px',
          borderBottom: '1px solid var(--rule)',
          background: 'var(--bg)',
          display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <span style={{ width: 3, height: 12, background: 'var(--danger)', flexShrink: 0 }} />
          <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--danger)', flex: 1 }}>
            Void bet — confirm
          </span>
          <button onClick={onCancel} style={{ background: 'none', border: 'none', color: 'var(--mute)', cursor: 'pointer', fontSize: 'var(--fs-heading)', lineHeight: 1, padding: '0 2px' }}>✕</button>
        </div>
        {/* Body */}
        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-body)', color: 'var(--paper)', lineHeight: 1.4 }}>
            {bet.title}
          </div>
          <div style={{ padding: '10px 12px', background: 'rgba(239,68,68,.06)', border: '1px solid rgba(239,68,68,.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)', lineHeight: 1.6 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--danger)' }}>● WARNING · </span>
            All picks will be cleared and no points awarded. This cannot be undone.
          </div>
          <div style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
            Use <b style={{ color: 'var(--warn)' }}>No Winner</b> instead if the bet was valid but nobody got it right.
          </div>
        </div>
        {/* Footer */}
        <div style={{ padding: '12px 18px', borderTop: '1px solid var(--rule)', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button onClick={onCancel} style={{ ...ghostBtn, fontSize: 'var(--fs-label)', padding: '8px 16px' }}>CANCEL</button>
          <button
            onClick={onConfirm}
            style={{ ...btnBase, fontSize: 'var(--fs-label)', background: 'var(--danger)', color: 'var(--paper)', padding: '8px 18px' }}
          >
            Void bet
          </button>
        </div>
      </div>
    </div>
  );
}

function ResolvePendingBets({ openBets, resolutionBetsLoading, setSelectedBetForResolution, betResolutionAnswers, toggleBetResolutionAnswer, setBetResolutionAnswers, betSubmissions, answerGrouped, betPickCount = 0, fetchBetSubmissions, resolveBet, resolveNoWinner, voidBet, commLoading, commMsg, memberCount = 0 }) {
  const [expandedId, setExpandedId] = useState(null);
  const [askConfirm, confirmDialog] = useConfirmDialog();
  const [voidConfirmBet, setVoidConfirmBet] = useState(null); // {id, title} | null
  const [customAnswerOpen, setCustomAnswerOpen] = useState(false);
  const [customAnswerText, setCustomAnswerText] = useState('');

  // Pending = open/closed bets that need resolution. Resolved = already resolved (override eligible).
  const pending  = (openBets || []).filter(b => b.status !== 'resolved' && b.status !== 'cancelled');
  const resolved = (openBets || []).filter(b => b.status === 'resolved');
  const allActionable = [...pending, ...resolved];
  // While a bet is open the others' answers are private, also for the admin, who may be playing too.
  const answersHidden = betPickCount > betSubmissions.length;

  const toggleCard = (betId) => {
    if (expandedId === betId) {
      setExpandedId(null);
    } else {
      setExpandedId(betId);
      setSelectedBetForResolution(openBets.find(b => b.id === betId) || null);
      setBetResolutionAnswers([]);
      setCustomAnswerOpen(false);
      setCustomAnswerText('');
      fetchBetSubmissions(betId);
    }
  };

  const typeTone = (templateId) => {
    if (templateId === 'top_scorer')   return 'var(--accent)';
    if (templateId === 'match_result') return 'var(--positive)';
    if (templateId === 'player_block') return 'var(--danger)';
    return 'var(--paper)';
  };

  const typeGlyph = (templateId) => {
    if (templateId === 'top_scorer')   return '◉';
    if (templateId === 'match_result') return '◈';
    if (templateId === 'player_block') return '⛌';
    return '◈';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {confirmDialog}
      <VoidConfirmModal
        bet={voidConfirmBet}
        onConfirm={() => { voidBet(voidConfirmBet.id); setVoidConfirmBet(null); }}
        onCancel={() => setVoidConfirmBet(null)}
      />
      <HubSectionLabel
        label="Resolve bets"
        sub={`${pending.length} PENDING · ${resolved.length} RESOLVED (OVERRIDE ELIGIBLE)`}
        tone="var(--gold)"
        right={<span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Auto-resolve is off</span>}
      />
      <div style={{ padding: '14px 22px 6px', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
        Pick a bet, enter the result, hit <b style={{ color: 'var(--gold-text)' }}>RESOLVE</b>. Points are awarded immediately.
        Auto-resolved bets appear below and can be overridden if the result was set incorrectly.
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 22px 22px', overflow: 'auto', flex: 1 }}>
        {resolutionBetsLoading ? (
          <div role="status" aria-label="Loading" aria-busy="true" className="space-y-2" style={{ padding: '18px' }}>{[0, 1, 2].map(i => <div key={i} className="ffl-skeleton ffl-skeleton--row" />)}</div>
        ) : allActionable.length === 0 ? (
          <div style={{ padding: '18px 14px', background: 'var(--card)', border: '1px dashed var(--rule)', textAlign: 'center' }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Nothing to resolve · all caught up</span>
          </div>
        ) : allActionable.map(b => {
          const isOpen       = expandedId === b.id;
          const isResolved   = b.status === 'resolved';
          const tone         = isResolved ? 'var(--mute)' : typeTone(b.template_id);
          const glyph        = typeGlyph(b.template_id);
          const opts         = Array.isArray(b.options) ? b.options : [];
          const currentAnswers = isOpen ? betResolutionAnswers : [];

          const resolvedLabel = isResolved && b.correct_answer
            ? (opts.find(o => (o.key ?? o) === b.correct_answer)?.label ?? b.correct_answer)
            : null;

          return (
            <div key={b.id} style={{
              background: isResolved ? 'rgba(34,197,94,0.04)' : 'var(--card)',
              border: isResolved ? '1px solid rgba(34,197,94,0.2)' : '1px solid var(--rule)',
              borderLeft: isResolved ? '3px solid rgba(34,197,94,0.6)' : `3px solid ${tone}`,
            }}>
              <button
                onClick={() => toggleCard(b.id)}
                style={{ width: '100%', background: 'transparent', border: 0, color: 'var(--paper)', padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', textAlign: 'left' }}
              >
                <span style={{ width: 22, height: 22, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: `${tone}15`, border: `1px solid ${tone}55`, fontFamily: DISPLAY, fontSize: 'var(--fs-label)', color: tone }}><Glyph g={glyph} /></span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
                  <span style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-body)', color: isResolved ? 'var(--text-2)' : 'var(--paper)' }}>{b.title}</span>
                  {b.prompt && b.prompt !== b.title && (
                    <span style={{ fontFamily: "'Archivo', sans-serif", fontSize: 'var(--fs-label)', color: 'var(--text-2)', lineHeight: 1.4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.prompt}</span>
                  )}
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
                    {b.scope_ref || b.scope_type || ''}
                    {resolvedLabel ? ` · RESULT: ${resolvedLabel.toUpperCase()}` : ''}
                  </span>
                </div>
                {isResolved
                  ? <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--positive)', background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.35)', padding: '2px 7px' }}>✓ RESOLVED</span>
                  : <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--gold-text)' }}>● PENDING</span>}
                <span style={{ color: 'var(--mute)', fontFamily: MONO, fontSize: 'var(--fs-label)' }}>{isOpen ? '−' : '+'}</span>
              </button>

              {isOpen && (
                <div style={{ padding: '4px 14px 14px', display: 'flex', flexDirection: 'column', gap: 12, borderTop: isResolved ? '1px solid rgba(34,197,94,0.15)' : '1px solid var(--rule)' }}>
                  {/* Override notice for already-resolved bets */}
                  {isResolved && (
                    <div style={{ padding: '8px 10px', background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                      This bet was resolved as <b>{resolvedLabel?.toUpperCase() ?? b.correct_answer}</b>. Selecting a different answer will override the result — points already awarded will be reversed and recalculated.
                    </div>
                  )}
                  {answersHidden && (
                    <div style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                      {betPickCount} of {memberCount} have picked. You see who picked what when the bet closes.
                    </div>
                  )}
                  {/* Who picked what */}
                  {!answersHidden && Object.keys(answerGrouped).length > 0 && (
                    <div>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>WHO PICKED WHAT · {betSubmissions.length}/{memberCount}</span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                        {Object.entries(answerGrouped).map(([optKey, usernames]) => (
                          <div key={optKey} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-label)', minWidth: 80, color: 'var(--paper)' }}>
                              {opts.find(o => (o.key ?? o) === optKey)?.label ?? optKey}
                            </span>
                            <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                              {usernames.slice(0, 6).map(name => (
                                <MgrTag key={name} mono={mgrMono(name)} hue={mgrHue(name)} size={16} />
                              ))}
                            </div>
                            <span style={{ flex: 1 }} />
                            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>{usernames.length} MGRS</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Multi-select answer chips — click to toggle, multiple allowed for ties */}
                  <WizField
                    label="CORRECT ANSWER(S)"
                    sub={opts.length > 0
                      ? 'Select all correct options — click to toggle. Multiple selections allowed for ties. Use OTHER / WRITE-IN below if the real result isn\'t in this list.'
                      : 'No predefined options — type the answer key manually below.'}
                  >
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {opts.map(opt => {
                        const optKey   = opt.key ?? opt;
                        const optLabel = opt.label ?? opt;
                        const picked   = currentAnswers.includes(optKey);
                        const subCount = answersHidden ? 0 : answerGrouped[optKey]?.length ?? 0;
                        return (
                          <button key={optKey} onClick={() => toggleBetResolutionAnswer(optKey)} style={{
                            padding: '7px 11px', cursor: 'pointer',
                            background: picked ? 'rgba(34,197,94,.08)' : 'var(--bg)',
                            border: picked ? '1px solid var(--positive)' : '1px solid var(--rule)',
                            color: picked ? 'var(--positive)' : 'var(--paper)',
                            fontFamily: DISPLAY, fontSize: 'var(--fs-label)', letterSpacing: '-0.01em',
                            display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'left',
                          }}>
                            <span>{picked ? '✓ ' : ''}{optLabel}</span>
                            {subCount > 0 && <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: picked ? 'var(--positive)' : 'var(--mute)' }}>{subCount} MGRS</span>}
                          </button>
                        );
                      })}
                      {/* Other / write-in — for a real-world result that isn't one of the predefined
                          options (e.g. a tie the pool didn't anticipate). resolve_bet already accepts
                          any text in p_answers, so this is purely a UI affordance onto that capability;
                          a write-in nobody picked resolves as a de-facto void, and combined with a
                          selected chip it acts as a split payout. */}
                      {opts.length > 0 && (
                        <button
                          onClick={() => setCustomAnswerOpen(o => !o)}
                          style={{
                            padding: '7px 11px', cursor: 'pointer',
                            background: customAnswerOpen ? 'rgba(224,168,0,.08)' : 'var(--bg)',
                            border: customAnswerOpen ? '1px solid var(--gold)' : '1px dashed var(--rule)',
                            color: customAnswerOpen ? 'var(--gold-text)' : 'var(--mute)',
                            fontFamily: DISPLAY, fontSize: 'var(--fs-label)', letterSpacing: '-0.01em',
                          }}
                        >{customAnswerOpen ? '✕ CANCEL' : '+ OTHER / WRITE-IN'}</button>
                      )}
                    </div>
                    {/* Free-text fallback only when there are no predefined options */}
                    {opts.length === 0 && (
                      <input
                        placeholder="Type answer key manually…"
                        value={currentAnswers[0] ?? ''}
                        onChange={e => setBetResolutionAnswers(e.target.value ? [e.target.value] : [])}
                        className="ffl-input" style={{ marginTop: 6 }}
                      />
                    )}
                    {/* Write-in input — only offered when predefined options exist */}
                    {opts.length > 0 && customAnswerOpen && (
                      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                        <input
                          autoFocus
                          placeholder="Custom result — e.g. tied: Salah &amp; Haaland…"
                          value={customAnswerText}
                          onChange={e => setCustomAnswerText(e.target.value)}
                          onKeyDown={e => {
                            if (e.key !== 'Enter') return;
                            const val = customAnswerText.trim();
                            if (!val) return;
                            if (!currentAnswers.includes(val)) toggleBetResolutionAnswer(val);
                            setCustomAnswerText('');
                            setCustomAnswerOpen(false);
                          }}
                          className="ffl-input" style={{ flex: 1 }}
                        />
                        <button
                          disabled={!customAnswerText.trim()}
                          onClick={() => {
                            const val = customAnswerText.trim();
                            if (!val) return;
                            if (!currentAnswers.includes(val)) toggleBetResolutionAnswer(val);
                            setCustomAnswerText('');
                            setCustomAnswerOpen(false);
                          }}
                          style={{ ...ghostBtn, fontSize: 'var(--fs-label)', opacity: customAnswerText.trim() ? 1 : 0.4 }}
                        >ADD</button>
                      </div>
                    )}
                    {/* Any write-in answers already added — shown as removable tags since they
                        aren't part of `opts` and wouldn't otherwise render anywhere above */}
                    {(() => {
                      const optKeys = opts.map(o => o.key ?? o);
                      const customAnswers = currentAnswers.filter(a => !optKeys.includes(a));
                      if (customAnswers.length === 0) return null;
                      return (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                          {customAnswers.map(ca => (
                            <button className="hit-44" key={ca} onClick={() => toggleBetResolutionAnswer(ca)} style={{
                              padding: '5px 9px', cursor: 'pointer',
                              background: 'rgba(34,197,94,.08)', border: '1px solid var(--positive)',
                              color: 'var(--positive)', fontFamily: DISPLAY, fontSize: 'var(--fs-label)',
                            }}>✓ {ca} · WRITE-IN ✕</button>
                          ))}
                        </div>
                      );
                    })()}
                  </WizField>

                  {/* Footer: AWARDS count + action buttons */}
                  {(() => {
                    const totalWinners = currentAnswers.reduce((sum, ak) => sum + (answerGrouped[ak]?.length ?? 0), 0);
                    const canResolve = currentAnswers.length > 0;
                    return (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
                          {canResolve
                            ? <>AWARDS <b style={{ color: 'var(--positive)' }}>
                                {b.reward_type === 'budget'
                                  ? `+€${b.reward_value}M BUDGET`
                                  : `+${b.reward_value} PTS`}
                              </b> TO {answersHidden ? 'EVERYONE WHO PICKED IT' : `${totalWinners} MGR${totalWinners !== 1 ? 'S' : ''}`}</>
                            : <span style={{ color: 'var(--mute)' }}>Select a winner or use no winner →</span>}
                        </span>
                        <span style={{ flex: 1 }} />
                        {/* VOID — cancels the bet entirely (wrong setup / abandoned fixture) */}
                        <button
                          onClick={() => setVoidConfirmBet({ id: b.id, title: b.title })}
                          disabled={commLoading}
                          style={{ ...ghostBtn, fontSize: 'var(--fs-label)' }}
                        >VOID</button>
                        {/* NO WINNER — bet was valid but no option was correct (0 pts, stays resolved) */}
                        <button
                          onClick={() => {
                            askConfirm({
                              title: 'Resolve with no winner?',
                              body: `"${b.title}" will be resolved with no winner. 0 pts will be awarded. This cannot be undone.`,
                              confirmLabel: 'Resolve',
                              onConfirm: resolveNoWinner,
                            });
                          }}
                          disabled={commLoading}
                          style={{ ...ghostBtn, fontSize: 'var(--fs-label)', borderColor: 'rgba(245,158,11,.4)', color: 'var(--warn)' }}
                        >No winner</button>
                        {/* RESOLVE — awards pts to managers who picked a selected option */}
                        <button
                          disabled={commLoading || !canResolve}
                          onClick={resolveBet}
                          style={{
                            ...btnBase, fontSize: 'var(--fs-label)',
                            background: canResolve ? 'var(--gold)' : 'var(--elev)',
                            color: canResolve ? 'var(--bg)' : 'var(--mute)',
                            cursor: canResolve ? 'pointer' : 'not-allowed',
                          }}
                        >{commLoading ? 'Resolving…' : isResolved ? 'Override →' : 'Resolve →'}</button>
                      </div>
                    );
                  })()}
                  {/* Inline error — visible without scrolling to top */}
                  {commMsg?.type === 'err' && isOpen && (
                    <div style={{ padding: '8px 10px', background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.3)', color: 'var(--danger)', fontFamily: BODY, fontSize: 'var(--fs-label)' }}>
                      {commMsg.text}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Betting History — all bets (admin read-only, below CREATE / RESOLVE)
// ─────────────────────────────────────────────────────────────────────────────
const BH_STATUS = {
  open:      { label: 'OPEN',     tone: 'var(--accent)',     bg: 'rgba(0,180,216,.08)'  },
  closed:    { label: 'PENDING',  tone: 'var(--gold)',     bg: 'rgba(224,168,0,.08)'  },
  resolved:  { label: 'RESOLVED', tone: 'var(--positive)', bg: 'rgba(34,197,94,.08)'  },
  cancelled: { label: 'VOIDED',   tone: 'var(--danger)',   bg: 'rgba(239,68,68,.08)'  },
};

function BettingHistory({ allBets, allBetsLoading, fetchAllBets, memberCount = 0, isMobile = false }) {
  const [filter,     setFilter]     = useState('all');
  const [expandedId, setExpandedId] = useState(null);

  // Lazy-load: only fetch on first render, then kept in sync by mutations
  useEffect(() => { fetchAllBets(); }, [fetchAllBets]);

  const counts = {
    all:       allBets.length,
    open:      allBets.filter(b => b.status === 'open').length,
    closed:    allBets.filter(b => b.status === 'closed').length,
    resolved:  allBets.filter(b => b.status === 'resolved').length,
    cancelled: allBets.filter(b => b.status === 'cancelled').length,
  };

  const filtered = filter === 'all' ? allBets : allBets.filter(b => b.status === filter);

  const toggleExpand = (id) => setExpandedId(prev => prev === id ? null : id);

  // Resolve the human-readable label for a given option key within a bet's options array
  const optLabel = (bet, key) => {
    const opts = Array.isArray(bet.options) ? bet.options : [];
    return opts.find(o => (o.key ?? o) === key)?.label ?? key;
  };

  // Correct answer keys: support both correct_answers[] (new) and correct_answer (legacy)
  const correctKeys = (bet) =>
    (Array.isArray(bet.correct_answers) && bet.correct_answers.length ? bet.correct_answers : null)
    ?? (bet.correct_answer ? [bet.correct_answer] : []);

  const FILTER_TABS = [
    { k: 'all',      label: 'ALL',      count: counts.all       },
    { k: 'open',     label: 'OPEN',     count: counts.open      },
    { k: 'closed',   label: 'PENDING',  count: counts.closed    },
    { k: 'resolved', label: 'RESOLVED', count: counts.resolved  },
    { k: 'cancelled',label: 'VOIDED',   count: counts.cancelled },
  ].filter(t => t.k === 'all' || t.count > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <HubSectionLabel
        label="Betting history"
        sub={`${counts.all} TOTAL · ALL STATUSES`}
        tone="var(--purple)"
        right={
          <button className="hit-44"
            onClick={fetchAllBets}
            disabled={allBetsLoading}
            style={{ ...ghostBtn, fontSize: 'var(--fs-label)', padding: '4px 10px', opacity: allBetsLoading ? 0.5 : 1 }}
          >↻ REFRESH</button>
        }
      />

      {/* Filter tabs */}
      <div style={{
        display: 'flex', gap: 0, borderBottom: '1px solid var(--rule)',
        background: 'var(--bg)', overflowX: 'auto', flexShrink: 0,
      }}>
        {FILTER_TABS.map((t, i) => {
          const active = filter === t.k;
          const cfg    = BH_STATUS[t.k] ?? { tone: 'var(--paper)' };
          const tone   = t.k === 'all' ? 'var(--paper)' : cfg.tone;
          return (
            <button
              key={t.k}
              onClick={() => setFilter(t.k)}
              style={{
                background: 'transparent',
                border: 0,
                borderBottom: active ? `2px solid ${tone}` : '2px solid transparent',
                borderRight: i < FILTER_TABS.length - 1 ? '1px solid var(--rule)' : 'none',
                padding: isMobile ? '10px 14px' : '12px 18px',
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0,
              }}
            >
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: active ? tone : 'var(--mute)' }}>
                {t.label}
              </span>
              <span style={{
                fontFamily: MONO, fontSize: 'var(--fs-label)',
                padding: '1px 5px',
                background: active ? `${tone}18` : 'transparent',
                border: `1px solid ${active ? `${tone}44` : 'var(--rule)'}`,
                color: active ? tone : 'var(--mute)',
              }}>{t.count}</span>
            </button>
          );
        })}
      </div>

      {/* List */}
      <div style={{ display: 'flex', flexDirection: 'column', padding: isMobile ? '8px 14px 80px' : '12px 22px 32px', gap: 6 }}>
        {allBetsLoading && (
          <div role="status" aria-label="Loading" aria-busy="true" className="space-y-2" style={{ padding: '18px' }}>{[0, 1, 2].map(i => <div key={i} className="ffl-skeleton ffl-skeleton--row" />)}</div>
        )}
        {!allBetsLoading && filtered.length === 0 && (
          <div style={{ padding: '18px 14px', background: 'var(--card)', border: '1px dashed var(--rule)', textAlign: 'center' }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
              {counts.all === 0 ? 'No bets created yet' : 'No bets in this category'}
            </span>
          </div>
        )}

        {!allBetsLoading && filtered.map(bet => {
          const isOpen  = expandedId === bet.id;
          const cfg     = BH_STATUS[bet.status] ?? BH_STATUS.open;
          const tone    = cfg.tone;
          // Reuse the same glyph/tone helpers defined in ResolvePendingBets scope
          const glyph = bet.template_id
            ? (() => {
                // We don't have the template slug here — derive from title heuristic
                const t = (bet.title || '').toLowerCase();
                if (t.includes('scorer') || t.includes('top'))  return '◉';
                if (t.includes('result') || t.includes('match')) return '◈';
                if (t.includes('clean'))                         return 'shield';
                return '◈';
              })()
            : '◈';

          const cKeys   = correctKeys(bet);
          const stats   = bet.stats ?? { total: 0, winners: 0, byAnswer: {} };
          const opts    = Array.isArray(bet.options) ? bet.options : [];

          return (
            <div
              key={bet.id}
              style={{
                background: 'var(--card)',
                border: '1px solid var(--rule)',
                borderLeft: `3px solid ${tone}`,
              }}
            >
              {/* Collapsed header row */}
              <button
                onClick={() => toggleExpand(bet.id)}
                style={{
                  width: '100%', background: 'transparent', border: 0,
                  padding: '11px 14px', display: 'flex', alignItems: 'center',
                  gap: 10, cursor: 'pointer', textAlign: 'left',
                }}
              >
                {/* Type glyph */}
                <span style={{
                  width: 20, height: 20, display: 'inline-flex', alignItems: 'center',
                  justifyContent: 'center', background: `${tone}15`,
                  border: `1px solid ${tone}55`, fontFamily: DISPLAY, fontSize: 'var(--fs-label)',
                  color: tone, flexShrink: 0,
                }}><Glyph g={glyph} /></span>

                {/* Title */}
                <span style={{
                  fontFamily: DISPLAY, fontSize: isMobile ? 12 : 13, color: 'var(--paper)',
                  flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>{bet.title}</span>

                {/* Picks count */}
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', flexShrink: 0 }}>
                  {stats.total}/{memberCount}
                </span>

                {/* Status chip */}
                <span style={{
                  fontFamily: MONO, fontSize: 'var(--fs-label)',
                  padding: '2px 6px', border: `1px solid ${tone}44`,
                  background: cfg.bg, color: tone, flexShrink: 0,
                }}>{cfg.label}</span>

                {/* Expand chevron */}
                <span style={{ color: 'var(--mute)', fontFamily: MONO, fontSize: 'var(--fs-label)', flexShrink: 0 }}>
                  {isOpen ? '−' : '+'}
                </span>
              </button>

              {/* Expanded detail panel */}
              {isOpen && (
                <div style={{ borderTop: '1px solid var(--rule)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>

                  {/* Meta row: reward · deadline */}
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>REWARD</span>
                      <span style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-body)', color: 'var(--positive)' }}>{formatBetReward(bet.reward_type, bet.reward_value)}</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>DEADLINE</span>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{fmtKickoff(bet.deadline_at)}</span>
                    </div>
                    {bet.scope_ref && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>SCOPE</span>
                        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{bet.scope_ref}</span>
                      </div>
                    )}
                  </div>

                  {/* Correct answer(s) — resolved bets only */}
                  {bet.status === 'resolved' && (
                    <div style={{ padding: '8px 10px', background: 'rgba(34,197,94,.06)', border: '1px solid rgba(34,197,94,.25)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--positive)' }}>Correct answer</span>
                      {cKeys.length > 0 ? (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {cKeys.map(k => (
                            <span key={k} style={{
                              fontFamily: DISPLAY, fontSize: 'var(--fs-label)', color: 'var(--positive)',
                              padding: '4px 8px', border: '1px solid rgba(34,197,94,.4)',
                              background: 'rgba(34,197,94,.08)',
                            }}>{optLabel(bet, k)}</span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>No winner</span>
                      )}
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--positive)' }}>
                        {stats.winners} / {stats.total} correct · {formatBetReward(bet.reward_type, bet.reward_value)} each
                      </span>
                    </div>
                  )}

                  {/* Voided notice */}
                  {bet.status === 'cancelled' && (
                    <div style={{ padding: '8px 10px', background: 'rgba(239,68,68,.06)', border: '1px solid rgba(239,68,68,.25)' }}>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--danger)' }}>
                        VOIDED · All picks cleared — no points awarded
                      </span>
                    </div>
                  )}

                  {stats.hidden > 0 && (
                    <div style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                      {stats.total} {stats.total === 1 ? 'person has' : 'people have'} picked. You see who picked what when the bet closes.
                    </div>
                  )}

                  {/* Pick breakdown — who chose what */}
                  {!stats.hidden && stats.total > 0 && opts.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
                        PICK BREAKDOWN · {stats.total} SUBMISSION{stats.total !== 1 ? 'S' : ''}
                      </span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {opts.map(opt => {
                          const key      = opt.key ?? opt;
                          const label    = opt.label ?? opt;
                          const pickers  = stats.byAnswer[key] ?? [];
                          const isWinner = bet.status === 'resolved' && cKeys.includes(key);
                          if (pickers.length === 0) return null;
                          return (
                            <div key={key} style={{
                              display: 'flex', alignItems: 'flex-start', gap: 8,
                              padding: '6px 8px',
                              background: isWinner ? 'rgba(34,197,94,.05)' : 'var(--bg)',
                              border: `1px solid ${isWinner ? 'rgba(34,197,94,.25)' : 'var(--rule)'}`,
                            }}>
                              <span style={{
                                fontFamily: DISPLAY, fontSize: 'var(--fs-label)', color: isWinner ? 'var(--positive)' : 'var(--paper)',
                                minWidth: isMobile ? 80 : 120, flexShrink: 0,
                              }}>
                                {isWinner && <span style={{ marginRight: 4 }}>✓</span>}{label}
                              </span>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1 }}>
                                {pickers.map(name => (
                                  <MgrTag key={name} mono={mgrMono(name)} hue={mgrHue(name)} size={16} />
                                ))}
                              </div>
                              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', flexShrink: 0 }}>
                                {pickers.length}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* No submissions yet */}
                  {stats.total === 0 && (
                    <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
                      No picks submitted yet
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Toggle switch (on/off control with a label)
// ─────────────────────────────────────────────────────────────────────────────
function ToggleSwitch({ checked, onChange, disabled, labelOn, labelOff }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      disabled={disabled}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
        width: '100%', background: 'transparent', border: 'none', padding: 0,
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
      }}
    >
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: checked ? 'var(--positive)' : 'var(--mute)' }}>
        {checked ? labelOn : labelOff}
      </span>
      <span style={{
        position: 'relative', width: 44, height: 24, borderRadius: 12, flexShrink: 0,
        background: checked ? 'var(--positive)' : 'var(--bg)',
        border: `1px solid ${checked ? 'var(--positive)' : 'var(--rule)'}`,
        transition: 'background 0.15s ease',
      }}>
        <span style={{
          position: 'absolute', top: 2, left: checked ? 22 : 2,
          width: 18, height: 18, borderRadius: '50%',
          background: checked ? 'var(--bg)' : 'var(--mute)',
          transition: 'left 0.15s ease',
        }} />
      </span>
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Free transfer window state — emergency "open the market mid-matchday" toggle.
// Shared by the desktop LifecycleOps grid and the mobile lifecycle cards so
// EMERGENCY TRANSFERS is available on both layouts.
// ─────────────────────────────────────────────────────────────────────────────
function useFreeTransferWindow(leagueId, commissioner) {
  const FREE_WINDOW_HOURS = 24;
  const [activeFreeWindow, setActiveFreeWindow] = useState(null); // row or null

  const refreshFreeWindow = useCallback(() => {
    if (!leagueId) return;
    const now = new Date().toISOString();
    supabase
      .from('transfer_windows')
      .select('id, closes_at')
      .eq('league_id', leagueId)
      .eq('window_type', 'unlimited')
      .lte('opens_at', now)
      .gte('closes_at', now)
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setActiveFreeWindow(data ?? null));
  }, [leagueId]);

  useEffect(() => { refreshFreeWindow(); }, [refreshFreeWindow]);

  const [askConfirm, freeWindowDialog] = useConfirmDialog();
  const doOpenFreeWindow = () => {
    commissioner.commAction(async () => {
      const closesAt = new Date(Date.now() + FREE_WINDOW_HOURS * 3600 * 1000).toISOString();
      const { error } = await supabase.from('transfer_windows').insert({
        league_id:           leagueId,
        window_type:         'unlimited',
        transfers_remaining: null,
        opens_at:            new Date().toISOString(),
        closes_at:           closesAt,
      });
      if (error) throw new Error(error.message);
      refreshFreeWindow();
      commissioner.setCommMsg({ type: 'ok', text: 'Emergency transfers ON — managers can now trade regardless of the matchday lock.' });
    });
  };

  const openFreeWindow = () => {
    askConfirm({
      title: 'Turn on emergency transfers?',
      body:
        'This allows transfers during a live matchday, bypassing the deadline and live-fixture locks (budget, position, club cap, and ownership rules still apply).\n\n' +
        'This can distort the game:\n' +
        '- Managers can sub IN players who have already played this round, banking points they already earned elsewhere.\n' +
        '- Managers can sub OUT underperforming players, erasing points they have already conceded this round.\n\n' +
        `The window stays open for ${FREE_WINDOW_HOURS}h or until you turn it off.`,
      confirmLabel: 'Turn on',
      onConfirm: doOpenFreeWindow,
    });
  };

  const closeFreeWindow = () => {
    if (!activeFreeWindow) return;
    askConfirm({
      title: 'Turn off emergency transfers?',
      body: 'Normal deadline and live-fixture locks apply again immediately.',
      confirmLabel: 'Turn off',
      onConfirm: doCloseFreeWindow,
    });
  };

  const doCloseFreeWindow = () => {
    commissioner.commAction(async () => {
      const { error } = await supabase
        .from('transfer_windows')
        .update({ closes_at: new Date().toISOString() })
        .eq('id', activeFreeWindow.id);
      if (error) throw new Error(error.message);
      setActiveFreeWindow(null);
      commissioner.setCommMsg({ type: 'ok', text: 'Emergency transfers OFF.' });
    });
  };

  return { activeFreeWindow, openFreeWindow, closeFreeWindow, freeWindowDialog };
}

// Free transfers config — toggle that lifts the per-round transfer cap while the
// window is open. Stored in league_config('free_transfers'). Classic leagues only;
// draft leagues already have unlimited transfers via limitMatchdayId=null.
// Follows the same dual-call pattern as useFreeTransferWindow.
// ─────────────────────────────────────────────────────────────────────────────
function useFreeTransfersConfig(leagueId, commissioner) {
  const [freeTransfers, setFreeTransfersState] = useState(false);

  const refresh = useCallback(() => {
    if (!leagueId) return;
    supabase
      .from('league_config')
      .select('config_value')
      .eq('league_id', leagueId)
      .eq('config_key', 'free_transfers')
      .maybeSingle()
      .then(({ data }) => { setFreeTransfersState(data?.config_value === true); });
  }, [leagueId]);

  useEffect(() => { refresh(); }, [refresh]);

  const toggle = (enabled) => {
    commissioner.commAction(async () => {
      const { error } = await supabase
        .from('league_config')
        .upsert(
          { league_id: leagueId, config_key: 'free_transfers', config_value: enabled },
          { onConflict: 'league_id,config_key' }
        );
      if (error) throw new Error(error.message);
      setFreeTransfersState(enabled);
      commissioner.setCommMsg({
        type: 'ok',
        text: enabled
          ? 'Free transfers ON — no per-round limit while the window is open.'
          : 'Free transfers OFF — per-round limit restored.',
      });
    });
  };

  return { freeTransfers, toggleFreeTransfers: toggle };
}

// Chips config — which chips managers in this league may play. Stored as
// league_config('chips_disabled') = JSON array of chip ids; missing key = all chips on
// (fail-open, so existing leagues are unchanged). Enforced server-side in migration 304
// (activate_chip / set_joker → CHIP_DISABLED). Same dual-call pattern as useFreeTransfersConfig.
function useChipsConfig(leagueId, commissioner) {
  const [disabled, setDisabled] = useState([]);

  const refresh = useCallback(() => {
    if (!leagueId) return;
    supabase
      .from('league_config')
      .select('config_value')
      .eq('league_id', leagueId)
      .eq('config_key', 'chips_disabled')
      .maybeSingle()
      .then(({ data }) => { setDisabled(Array.isArray(data?.config_value) ? data.config_value : []); });
  }, [leagueId]);

  useEffect(() => { refresh(); }, [refresh]);

  const toggle = (chip, enabled) => {
    const next = enabled ? disabled.filter(id => id !== chip.id) : [...new Set([...disabled, chip.id])];
    commissioner.commAction(async () => {
      const { error } = await supabase
        .from('league_config')
        .upsert(
          { league_id: leagueId, config_key: 'chips_disabled', config_value: next },
          { onConflict: 'league_id,config_key' }
        );
      if (error) throw new Error(error.message);
      setDisabled(next);
      commissioner.setCommMsg({
        type: 'ok',
        text: enabled
          ? `${chip.name} ON — managers can play it again.`
          : `${chip.name} OFF — hidden from managers. Chips already played keep their effect.`,
      });
    });
  };

  return { chipsDisabled: disabled, toggleChip: toggle };
}

function ChipsSwitches({ chipsDisabled, toggleChip, disabled }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {CHIPS.map(chip => {
        const on = !chipsDisabled.includes(chip.id);
        return (
          <div key={chip.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>
              <strong>{chip.name}</strong> <span style={{ color: 'var(--mute)' }}>· {chip.badge}</span>
            </span>
            <ToggleSwitch
              checked={on}
              onChange={() => toggleChip(chip, !on)}
              disabled={disabled}
              labelOn={`${chip.name} available`}
              labelOff={`${chip.name} hidden`}
            />
          </div>
        );
      })}
    </div>
  );
}

// Relaxation formula config — draft leagues only. Admin on/off switch for the
// pool-pressure no-repeat relaxation (see docs/architecture/POOL_RELAXATION_SYSTEM.md).
// Default OFF (missing key = disabled, fail-closed — matches process-transfer's
// missing-key=0 pattern). Stored in league_config('relaxation_formula_enabled').
// Once current_relaxation_tier > 0 (shared ownership already happened on live
// squads), a DB trigger (migration 279) blocks turning this back off — the
// `locked` flag here just mirrors that server-side rule for the UI.
function useRelaxationFormulaConfig(leagueId, commissioner) {
  const [enabled, setEnabledState] = useState(false);
  const [tier, setTier] = useState(0);

  const refresh = useCallback(() => {
    if (!leagueId) return;
    supabase
      .from('league_config')
      .select('config_key, config_value')
      .eq('league_id', leagueId)
      .in('config_key', ['relaxation_formula_enabled', 'current_relaxation_tier'])
      .then(({ data }) => {
        const row = (key) => data?.find(r => r.config_key === key)?.config_value;
        setEnabledState(row('relaxation_formula_enabled') === true);
        setTier(Number(row('current_relaxation_tier')) || 0);
      });
  }, [leagueId]);

  useEffect(() => { refresh(); }, [refresh]);

  const locked = tier > 0;

  const toggle = (next) => {
    if (!next && locked) {
      commissioner.setCommMsg({ type: 'err', text: `Can't disable — this league already has shared ownership (tier ${tier}).` });
      return;
    }
    commissioner.commAction(async () => {
      const { error } = await supabase
        .from('league_config')
        .upsert(
          { league_id: leagueId, config_key: 'relaxation_formula_enabled', config_value: next },
          { onConflict: 'league_id,config_key' }
        );
      if (error) throw new Error(error.message);
      setEnabledState(next);
      commissioner.setCommMsg({
        type: 'ok',
        text: next
          ? 'Relaxation formula ON — the no-repeat rule will relax as the player pool tightens.'
          : 'Relaxation formula OFF — no shared ownership, regardless of pool pressure.',
      });
    });
  };

  return { relaxationEnabled: enabled, relaxationLocked: locked, relaxationTier: tier, toggleRelaxation: toggle };
}

// Draft submission tracker — shows which managers have submitted their pick list.
// Reads only user_id + submitted_at (NOT player_ids) so the blind draft stays blind.
// Shared across desktop LifecycleOps and the mobile DRAFT card below (same
// dual-call pattern as useFreeTransferWindow) so both surfaces show live status.
function useDraftSubmissionTracker(leagueId, league) {
  const [draftSubmissions, setDraftSubmissions] = useState(null); // null = not yet loaded
  const [draftMembers,     setDraftMembers]     = useState([]);   // all league members

  useEffect(() => {
    if (!leagueId || !league || league.format !== 'noduplicate') return;
    let cancelled = false;
    (async () => {
      const [{ data: members }, { data: subs }] = await Promise.all([
        supabase
          .from('league_members')
          .select('user_id, users(username)')
          .eq('league_id', leagueId)
          .order('total_points', { ascending: false }),
        // Who sent a list, never what is on it: lists are private until the draft.
        supabase.rpc('who_sent_draft_lists', { p_league_id: leagueId }),
      ]);
      if (cancelled) return;
      setDraftMembers(members || []);
      // Build a Set of user_ids who have actually submitted (not just auto-saved a
      // draft-in-progress — draft_submissions rows exist from the 3s auto-save long
      // before the manager hits Submit, so submitted_at is the only true signal).
      const submittedSet = new Set((subs || []).filter(s => s.kind === 'draft' && s.submitted_at).map(s => s.user_id));
      setDraftSubmissions(submittedSet);
    })();
    return () => { cancelled = true; };
  // Re-run when the league or allocation status changes (e.g. after allocation runs)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagueId, league?.format, league?.cup_phase]);

  return { draftMembers, draftSubmissions };
}

// ─────────────────────────────────────────────────────────────────────────────
// P2P challenges config — entry fee (league_config) + stake limits (p2p_config)
// ─────────────────────────────────────────────────────────────────────────────
function P2PChallengesConfig({ leagueId, isMobile = false, commLoading }) {
  const [entryFee, setEntryFee] = useState('');
  const [minStake, setMinStake] = useState('10');
  const [maxStake, setMaxStake] = useState('500');
  const [enabled, setEnabled]   = useState(true);
  const [saved, setSaved]       = useState(false);
  const [saving, setSaving]     = useState(false);

  useEffect(() => {
    if (!leagueId) return;
    // Load coin_entry_fee from league_config
    supabase.from('league_config')
      .select('config_value')
      .eq('league_id', leagueId)
      .eq('config_key', 'coin_entry_fee')
      .maybeSingle()
      .then(({ data }) => { if (data?.config_value != null) setEntryFee(String(data.config_value)); });
    // Load stake limits from p2p_config via RPC
    supabase.rpc('get_p2p_config', { p_league_id: leagueId })
      .then(({ data }) => {
        if (!data || data.error) return;
        setMinStake(String(data.min_stake ?? 10));
        setMaxStake(String(data.max_stake ?? 500));
        setEnabled(data.challenges_enabled ?? true);
      });
  }, [leagueId]);

  const save = async () => {
    setSaving(true);
    const fee = parseInt(entryFee, 10);
    // Upsert coin_entry_fee in league_config
    if (!isNaN(fee) && fee >= 0) {
      await supabase.from('league_config').upsert(
        [{ league_id: leagueId, config_key: 'coin_entry_fee', config_value: fee }],
        { onConflict: 'league_id,config_key' }
      );
    } else if (entryFee === '' || entryFee === '0') {
      await supabase.from('league_config').delete()
        .eq('league_id', leagueId).eq('config_key', 'coin_entry_fee');
    }
    // Update p2p_config via RPC
    await supabase.rpc('update_p2p_config', {
      p_league_id: leagueId,
      p_min_stake: parseInt(minStake, 10) || 10,
      p_max_stake: parseInt(maxStake, 10) || 500,
      p_challenges_enabled: enabled,
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };


  const row = { display: 'flex', flexDirection: 'column', gap: 4 };
  const lbl = { fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' };

  const content = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={row}>
        <span style={lbl}>COIN ENTRY FEE (0 = free)</span>
        <input type="number" min={0} step={10} value={entryFee} onChange={e => setEntryFee(e.target.value)} placeholder="0" className="ffl-input" />
        <span style={{ ...lbl, lineHeight: 1.5 }}>Charged to joiners via join_league_by_code. Leave blank or 0 to disable.</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={row}>
          <span style={lbl}>Min stake</span>
          <input type="number" min={1} value={minStake} onChange={e => setMinStake(e.target.value)} className="ffl-input" />
        </div>
        <div style={row}>
          <span style={lbl}>Max stake</span>
          <input type="number" min={1} max={10000} value={maxStake} onChange={e => setMaxStake(e.target.value)} className="ffl-input" />
        </div>
      </div>
      <ToggleSwitch
        checked={enabled}
        onChange={() => setEnabled(v => !v)}
        labelOn="Challenges enabled"
        labelOff="Challenges disabled"
      />
      <button
        onClick={save}
        disabled={saving || commLoading}
        style={{
          padding: '9px 0',
          borderRadius: 'var(--radius)',
          border: 'none',
          background: saved ? 'var(--positive)' : 'var(--gold)',
          color: 'var(--bg)',
          fontFamily: MONO,
          fontSize: 'var(--fs-label)',
          fontWeight: 700,
          cursor: saving ? 'wait' : 'pointer',
          opacity: saving ? 0.7 : 1,
        }}
      >
        {saved ? 'Saved ✓' : saving ? 'SAVING…' : 'Save bet settings'}
      </button>
    </div>
  );

  if (isMobile) {
    return (
      <MobLifecycleCard title="Bets" status={enabled ? 'ON' : 'OFF'} tone={enabled ? 'var(--positive)' : 'var(--mute)'} when="Set entry fee for new joiners and stake limits for challenges.">
        {content}
      </MobLifecycleCard>
    );
  }

  return (
    <div style={{ padding: '18px 24px', borderTop: '1px solid var(--rule)' }}>
      <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 14 }}>Bets config</div>
      {content}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Lifecycle operation card
// ─────────────────────────────────────────────────────────────────────────────
function LifecycleOp({ title, status, statusTone = 'var(--mute)', sub, when, children, primary }) {
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--rule)', display: 'flex', flexDirection: 'column', minHeight: 240, flex: 1 }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--rule)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 3, height: 12, background: statusTone, flexShrink: 0 }} />
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{title}</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: statusTone }}>● {status}</span>
      </div>
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
        {sub && <span style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>{sub}</span>}
        {children}
        {when && (
          <div style={{ marginTop: 'auto', padding: '6px 8px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>When to run · </span>
            {when}
          </div>
        )}
        {primary}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Wishlist Draft (migration 294) — per-round mode (manual | auto | disabled),
// league default, "Run draft now" and the per-round submission tracker.
// Talks to supabase directly: useWishlistDraft pulls in useAuth, which
// LeagueScreen imports directly (Rolldown TDZ rule).
// ─────────────────────────────────────────────────────────────────────────────
const isWishlistDraftLeague = (league) =>
  !league || league.format === 'noduplicate' || league.league_mode === 'draft';

function useWishlistDraftAdmin(leagueId, league) {
  const [status, setStatus]       = useState(null); // get_wishlist_draft_status, null = n/a
  const [members, setMembers]     = useState([]);
  const [submitted, setSubmitted] = useState(null); // Set<user_id>, null = not loaded
  const [nextDraft, setNextDraft] = useState(null); // get_wishlist_next_draft (awaiting_round only)
  const enabled = !!leagueId && !!league && isWishlistDraftLeague(league);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const { data: st } = await supabase.rpc('get_wishlist_draft_status', { p_league_id: leagueId });
    if (!st?.available || !st?.round_number) {
      setStatus(null);
      setSubmitted(null);
      return;
    }
    setStatus(st);
    if (st.phase === 'awaiting_round') {
      const { data: nd } = await supabase.rpc('get_wishlist_next_draft', { p_league_id: leagueId });
      setNextDraft(nd?.available ? nd : null);
    } else {
      setNextDraft(null);
    }
    const [{ data: mem }, { data: subs }] = await Promise.all([
      supabase
        .from('league_members')
        .select('user_id, users(username)')
        .eq('league_id', leagueId)
        .order('total_points', { ascending: false }),
      supabase.rpc('who_sent_draft_lists', { p_league_id: leagueId }),
    ]);
    setMembers(mem || []);
    setSubmitted(new Set((subs || []).filter(s => s.kind === 'wishlist' && s.round_number === st.round_number).map(s => s.user_id)));
  }, [leagueId, enabled]);

  useEffect(() => { reload(); }, [reload]);

  return { wishlistStatus: status, wishlistMembers: members, wishlistSubmitted: submitted, wishlistNextDraft: nextDraft, reloadWishlist: reload };
}

function wishlistCardStatus(st) {
  if (!st) return { label: 'N/A', tone: 'var(--mute)' };
  const r = `R${st.round_number}`;
  switch (st.phase) {
    case 'running':     return { label: `${r} · RUNNING`, tone: 'var(--gold)' };
    case 'free_market': return { label: `${r} · DISABLED`, tone: 'var(--mute)' };
    case 'pre_draft':
      return st.mode === 'auto'
        ? { label: `${r} · AUTO`, tone: 'var(--positive)' }
        : { label: `${r} · MANUAL`, tone: 'var(--accent)' };
    default:            return { label: `${r} · NEXT ROUND`, tone: 'var(--mute)' };
  }
}

const wlNote = (color = 'var(--mute)') => ({
  padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)',
  fontFamily: BODY, fontSize: 'var(--fs-label)', color, lineHeight: 1.5,
});
const wlLabel = { fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' };

function ModeSegment({ value, onPick, disabled }) {
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button
        type="button"
        onClick={() => setHelpOpen(true)}
        aria-label="What do Manual, Auto and Disabled mean?"
        style={{
          ...ghostBtn, alignSelf: 'flex-end', width: 26, height: 26, padding: 0,
          fontSize: 'var(--fs-label)', color: 'var(--mute)',
        }}
      >?</button>
      <div style={{ display: 'flex', gap: 4 }}>
        {['manual', 'auto', 'disabled'].map(m => {
          const active = value === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => onPick(m)}
              disabled={disabled}
              aria-pressed={active}
              style={{
                ...ghostBtn, flex: 1, padding: '8px 6px',
                fontSize: 'var(--fs-label)',
                background: active ? 'var(--paper)' : 'transparent',
                color: active ? 'var(--bg)' : 'var(--mute)',
                borderColor: active ? 'var(--paper)' : 'var(--rule)',
                cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
              }}
            >{MODE_LABEL[m].toUpperCase()}</button>
          );
        })}
      </div>
      {helpOpen && createPortal(
        <div role="presentation"
          onClick={() => setHelpOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 'var(--z-modal)', background: 'rgba(0,0,0,.6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={e => e.stopPropagation()}
            style={{
              background: 'var(--bg)', border: '1px solid var(--rule)', padding: 16,
              maxWidth: 420, width: '100%', maxHeight: '85vh', overflowY: 'auto',
              display: 'flex', flexDirection: 'column', gap: 12,
            }}
          >
            <span style={wlLabel}>Wishlist draft modes</span>
            {['manual', 'auto', 'disabled'].map(m => (
              <div key={m} style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                <strong style={{ color: 'var(--paper)' }}>{MODE_LABEL[m].toUpperCase()}</strong>
                <br />{MODE_HELP_LONG[m]}
              </div>
            ))}
            <button type="button" onClick={() => setHelpOpen(false)} style={{ ...btnBase, background: 'var(--paper)', color: 'var(--bg)' }}>Got it</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

// Awaiting-round phase: pre-set next round's Auto time before its window exists.
function NextDraftPicker({ leagueId, nextDraft, lock, setBusy, say, reload }) {
  const [at, setAt] = useState('');
  useEffect(() => {
    if (!nextDraft) return;
    setAt(toLocalInput(nextDraft.preset_at ?? suggestDraftTime({ firstKickoffAt: nextDraft.first_kickoff_at })));
  }, [nextDraft]);
  if (!nextDraft) return null;

  const minLocal = toLocalInput(new Date(Date.now() + MIN_NOTICE_MS).toISOString());
  const maxLocal = nextDraft.latest_at ? toLocalInput(nextDraft.latest_at) : undefined;

  const save = async (iso) => {
    setBusy(true);
    say(null, null);
    try {
      const { data, error } = await supabase.rpc('set_wishlist_next_draft', { p_league_id: leagueId, p_at: iso });
      if (error) throw new Error(error.message);
      if (!data?.ok) { say('err', draftErrorMessage(data)); return; }
      say('ok', iso
        ? `Round ${data.round_number} draft pre-set to ${fmtDraftTime(iso)} (Auto). Managers are told when the round opens.`
        : `Pre-set cleared — round ${data.round_number} follows the league default.`);
      await reload();
    } catch (e) {
      say('err', e.message || 'Could not save the draft time');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={wlLabel}>
        NEXT DRAFT · ROUND {nextDraft.round_number} · AUTO{nextDraft.preset_at ? ` · SET ${fmtDraftTime(nextDraft.preset_at)}` : ''}
      </span>
      <input
        type="datetime-local"
        value={at}
        min={minLocal}
        max={maxLocal}
        onChange={e => setAt(e.target.value)}
        className="ffl-input"
      />
      <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.7 }}>
        {nextDraft.first_kickoff_at
          ? <>KICKOFF · {fmtDraftTime(nextDraft.first_kickoff_at)}<br />LATEST · {fmtDraftTime(nextDraft.latest_at)} · EARLIEST · 6H FROM NOW</>
          : 'No kickoff date yet · earliest 6h from now'}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          disabled={lock || !at}
          onClick={() => save(new Date(at).toISOString())}
          style={{ ...btnBase, flex: 1, background: 'var(--paper)', color: 'var(--bg)', opacity: lock || !at ? 0.5 : 1 }}
        >{nextDraft.preset_at ? 'Update time' : 'Set auto time'}</button>
        {nextDraft.preset_at && (
          <button type="button" disabled={lock} onClick={() => save(null)} style={{ ...ghostBtn, flex: '0 0 auto' }}>CLEAR</button>
        )}
      </div>
    </div>
  );
}

function WishlistDraftControls({ leagueId, status, members, submitted, reload, commissioner, nextDraft = null }) {
  const [busy, setBusy]             = useState(false);
  const [picked, setPicked]         = useState(null); // mode chosen but not yet applied
  const [autoAt, setAutoAt]         = useState('');
  const [confirmRun, setConfirmRun] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState(false);

  if (!status) {
    return (
      <div style={wlNote()}>
        No completed round yet — the wishlist draft starts after the first matchday.
      </div>
    );
  }

  const { phase, mode, default_mode: defaultMode, round_number: round } = status;
  const hasPendingRound = phase === 'pre_draft' || phase === 'free_market';
  const lock            = busy || commissioner.commLoading;
  const shown           = picked ?? mode;
  const reEnabling      = mode === 'disabled' && picked && picked !== 'disabled';

  const say = (type, text) => commissioner.setCommMsg(type ? { type, text } : null);

  const apply = async (scope, nextMode, scheduledAt = null) => {
    setBusy(true);
    commissioner.setCommMsg(null);
    try {
      const { data, error } = await supabase.rpc('set_wishlist_draft_mode', {
        p_league_id: leagueId,
        p_scope: scope,
        p_mode: nextMode,
        p_scheduled_at: scheduledAt,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) { say('err', draftErrorMessage(data)); return; }
      setPicked(null);
      if (data.changed === false) { say('ok', 'No change.'); return; }
      if (scope === 'default') {
        say('ok', `League default set to ${MODE_LABEL[nextMode]} — applies from the next round.`);
      } else if (nextMode === 'auto') {
        say('ok', `Round ${round}: draft runs ${fmtDraftTime(data.scheduled_at)}. Managers have been notified.`);
      } else if (nextMode === 'manual') {
        say('ok', `Round ${round}: you run the draft from here${status.hard_deadline_at ? ` — it runs automatically ${fmtDraftTime(status.hard_deadline_at)} if you don't` : ''}.`);
      } else {
        say('ok', `Round ${round}: draft disabled — the market is open, first come, first served.`);
      }
      await reload();
    } catch (e) {
      say('err', e.message || 'Could not change the draft setting');
    } finally {
      setBusy(false);
    }
  };

  const reopen = async () => {
    setBusy(true);
    setConfirmReopen(false);
    commissioner.setCommMsg(null);
    try {
      const { data, error } = await supabase.rpc('reopen_wishlist_draft', { p_league_id: leagueId });
      if (error) throw new Error(error.message);
      if (!data?.ok) { say('err', draftErrorMessage(data)); return; }
      say('ok', `Round ${data.round_number} wishlist draft reopened — managers can update their wishlists. Run it from here (latest ${fmtDraftTime(data.hard_deadline_at)}).`);
      await reload();
    } catch (e) {
      say('err', e.message || 'Could not reopen the draft');
    } finally {
      setBusy(false);
    }
  };

  const pickRoundMode = (m) => {
    setConfirmRun(false);
    if (m === mode && m !== 'auto') { setPicked(null); return; }
    if (m === 'auto') {
      setAutoAt(toLocalInput(status.scheduled_at ?? suggestDraftTime({
        firstKickoffAt: status.first_kickoff_at,
      })));
    }
    setPicked(m);
  };

  const runNow = async () => {
    setBusy(true);
    setConfirmRun(false);
    commissioner.setCommMsg(null);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('run-wishlist-draft', {
        body: { league_id: leagueId },
      });
      let res = data;
      if (fnErr) res = (await fnErr.context?.json?.().catch(() => null)) ?? { error: fnErr.message };
      if (res?.ok) {
        say('ok', res.running_elsewhere
          ? `Round ${round} draft is already running — the market opens when it finishes.`
          : `Round ${round} draft done — squads updated and the market is open.`);
      } else {
        say('err', draftErrorMessage(res));
      }
      await reload();
    } catch (e) {
      say('err', e.message || 'Could not run the draft');
    } finally {
      setBusy(false);
    }
  };

  const minLocal = toLocalInput(new Date(Date.now() + MIN_NOTICE_MS).toISOString());
  const maxLocal = status.first_kickoff_at
    ? toLocalInput(new Date(new Date(status.first_kickoff_at).getTime() - KICKOFF_BUFFER_MS).toISOString())
    : undefined;
  const submittedCount = submitted ? members.filter(m => submitted.has(m.user_id)).length : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* ── This round ─────────────────────────────────────────────── */}
      <span style={wlLabel}>ROUND {round} · THIS ROUND</span>

      {phase === 'running' && (
        <div style={wlNote('var(--gold)')}><Icon name="hourglass" /> The draft is running — the market opens as soon as it finishes.</div>
      )}

      {phase === 'awaiting_round' && (
        <div style={wlNote()}>
          The last draft has run and round {round} isn&apos;t set up yet — it opens once the current round
          finishes, as <strong style={{ color: 'var(--paper)' }}>{MODE_LABEL[defaultMode]}</strong>. Change the league default below to alter that,
          or pre-set an Auto draft time here.
        </div>
      )}

      {phase === 'awaiting_round' && (
        <NextDraftPicker
          leagueId={leagueId}
          nextDraft={nextDraft}
          lock={lock}
          setBusy={setBusy}
          say={say}
          reload={reload}
        />
      )}

      {phase === 'awaiting_round' && (
        confirmReopen ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={wlNote('var(--warn)')}>
              Holds another wishlist draft before this round&apos;s first kickoff. The market closes for everyone
              (trades stay allowed) until you run the draft. Managers keep only the targets they don&apos;t own yet.
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" disabled={lock} onClick={reopen} style={{ ...btnBase, flex: 1, background: 'var(--gold)', color: 'var(--bg)' }}>Confirm — reopen draft</button>
              <button type="button" disabled={lock} onClick={() => setConfirmReopen(false)} style={{ ...ghostBtn, flex: '0 0 auto' }}>CANCEL</button>
            </div>
          </div>
        ) : (
          <button type="button" disabled={lock} onClick={() => setConfirmReopen(true)} style={{ ...ghostBtn, width: '100%', opacity: lock ? 0.5 : 1 }}>
            Reopen wishlist draft (extra draft this round)
          </button>
        )
      )}

      {hasPendingRound && (
        <>
          <ModeSegment value={shown} onPick={pickRoundMode} disabled={lock} />
          <div style={wlNote()}>{MODE_HELP[shown]}</div>

          {status.first_kickoff_at ? (
            <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.7 }}>
              KICKOFF · {fmtDraftTime(status.first_kickoff_at)}
              {status.hard_deadline_at && <><br />SAFETY NET · {fmtDraftTime(status.hard_deadline_at)} (KICKOFF − 8H)</>}
            </div>
          ) : (
            <div style={wlNote('var(--warn)')}>
              No kickoff date for round {round} yet, so the 8h safety net isn&apos;t set. Run the draft yourself or schedule it.
            </div>
          )}

          {reEnabling && status.transfers_in_window > 0 && (
            <div style={wlNote('var(--warn)')}>
              {status.transfers_in_window} transfer(s) were already made in the free market — they stand. Wishlist
              targets that are now owned get skipped and the draft moves to each manager&apos;s next pick. The market
              locks again until the draft runs (trades stay allowed).
            </div>
          )}
          {picked === 'disabled' && (
            <div style={wlNote('var(--warn)')}>
              Disabling opens the market right away — first come, first served. Wishlists are kept.
            </div>
          )}

          {shown === 'auto' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={wlLabel}>
                DRAFT RUNS AT{status.scheduled_at && picked !== 'auto' ? ` · ${fmtDraftTime(status.scheduled_at)}` : ''}
              </span>
              {picked === 'auto' && (
                <input
                  type="datetime-local"
                  value={autoAt}
                  min={minLocal}
                  max={maxLocal}
                  onChange={e => setAutoAt(e.target.value)}
                  className="ffl-input"
                />
              )}
            </div>
          )}

          {picked ? (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                disabled={lock || (picked === 'auto' && !autoAt)}
                onClick={() => apply('round', picked, picked === 'auto' ? new Date(autoAt).toISOString() : null)}
                style={{ ...btnBase, flex: 1, background: 'var(--paper)', color: 'var(--bg)', opacity: lock ? 0.5 : 1 }}
              >
                {picked === 'auto' ? (mode === 'auto' ? 'Update time' : 'Set auto') : `CONFIRM ${MODE_LABEL[picked].toUpperCase()}`}
              </button>
              <button type="button" disabled={lock} onClick={() => setPicked(null)} style={{ ...ghostBtn, flex: '0 0 auto' }}>CANCEL</button>
            </div>
          ) : mode === 'auto' && (
            <button type="button" disabled={lock} onClick={() => pickRoundMode('auto')} style={{ ...ghostBtn, width: '100%' }}>Change time</button>
          )}
        </>
      )}

      {/* ── Run now ─────────────────────────────────────────────────── */}
      {phase === 'pre_draft' && !picked && (
        status.run_requested_at ? (
          <div style={wlNote('var(--gold)')}>Run requested — it will finish within a few minutes.</div>
        ) : confirmRun ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={wlNote('var(--warn)')}>
              Runs the draft now with the wishlists submitted so far
              {submittedCount !== null && members.length > 0 ? ` (${submittedCount}/${members.length})` : ''}, then
              opens the market. This can&apos;t be undone.
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" disabled={lock} onClick={runNow} style={{ ...btnBase, flex: 1, background: 'var(--gold)', color: 'var(--bg)' }}>CONFIRM — RUN NOW ↯</button>
              <button type="button" disabled={lock} onClick={() => setConfirmRun(false)} style={{ ...ghostBtn, flex: '0 0 auto' }}>CANCEL</button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={lock}
            onClick={() => setConfirmRun(true)}
            style={{ ...btnBase, width: '100%', background: 'var(--gold)', color: 'var(--bg)', opacity: lock ? 0.5 : 1 }}
          >{busy ? 'Running…' : 'RUN DRAFT NOW ↯'}</button>
        )
      )}

      {/* ── Submissions ─────────────────────────────────────────────── */}
      {phase !== 'free_market' && members.length > 0 && submitted !== null && (
        <DraftSubmissionTracker members={members} submitted={submitted} />
      )}

      {/* ── League default ──────────────────────────────────────────── */}
      <span style={{ ...wlLabel, marginTop: 4 }}>League default · from next round</span>
      <ModeSegment value={defaultMode} onPick={(m) => { if (m !== defaultMode) apply('default', m); }} disabled={lock} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Lifecycle operations (Zone C)
// ─────────────────────────────────────────────────────────────────────────────
function LifecycleOps({ commissioner, leagueId, tournamentId, league = null, onHelp, draftMembers = [], draftSubmissions = null }) {
  const {
    commLoading,
    windowOpensAt, setWindowOpensAt,
    windowClosesAt, setWindowClosesAt,
    windowTransfers, setWindowTransfers,
    openTransferWindow, closeTransferWindow,
    draftDeadline, setDraftDeadline, setLeagueDraftDeadline,
    triggerDraftAllocation,
    scoreFixtureId, setScoreFixtureId, triggerScores,
    archiveLeague, unarchiveLeague,
  } = commissioner;

  const { wishlistStatus, wishlistMembers, wishlistSubmitted, wishlistNextDraft, reloadWishlist } = useWishlistDraftAdmin(leagueId, league);
  const wlCard = wishlistCardStatus(wishlistStatus);

  // Deadline-controlled = league belongs to a tournament with matchday_deadlines
  // (WC/cup leagues). Manual-controlled = EPL/season leagues with no tournamentId,
  // always governed by transfer_windows.
  //
  // NOTE: do NOT derive this from `windowType` (get_transfer_window_status's
  // window_type) — that field reflects the *currently active window's* type
  // ('unlimited' during an emergency window, 'standard'/'cup_group'/etc. for a
  // manual transfer_windows row, 'matchday' only on the deadline fallback path
  // when no manual/emergency row is active). A deadline-controlled league still
  // IS deadline-controlled while an emergency window is open — in fact that's
  // exactly when the commissioner needs to see the EMERGENCY TRANSFERS toggle.
  const isDeadlineControlled = !!tournamentId;

  // Allocation state
  const now = new Date();
  const deadlinePassed = league?.draft_deadline && new Date(league.draft_deadline) <= now;
  const allocationDone = league?.cup_phase && league.cup_phase !== 'pre_cup';

  // Free transfer window state — emergency "open the market mid-matchday" toggle.
  // Shared with the mobile layout via useFreeTransferWindow.
  const { activeFreeWindow, openFreeWindow, closeFreeWindow, freeWindowDialog } = useFreeTransferWindow(leagueId, commissioner);
  const [askConfirm, confirmDialog] = useConfirmDialog();
  // Free transfers config — lifts per-round cap while window is open (Classic leagues only).
  const { freeTransfers, toggleFreeTransfers } = useFreeTransfersConfig(leagueId, commissioner);
  const { chipsDisabled, toggleChip } = useChipsConfig(leagueId, commissioner);
  const { relaxationEnabled, relaxationLocked, relaxationTier, toggleRelaxation } = useRelaxationFormulaConfig(leagueId, commissioner);

  // AUDIT-58-A3: derive live status labels for the LifecycleOp cards.
  // Deadline-controlled leagues: show open (override) when manually opened, AUTO-MANAGED otherwise.
  const twStatus  = isDeadlineControlled
                  ? (league?.transfers_open ? 'Open (override)' : 'Auto-managed')
                  : league?.transfers_open ? 'OPEN' : 'CLOSED';
  const twTone    = isDeadlineControlled
                  ? (league?.transfers_open ? 'var(--positive)' : 'var(--warn)')
                  : league?.transfers_open ? 'var(--positive)' : 'var(--danger)';

  const draftStatus = !league?.draft_deadline ? 'Not set'
                    : allocationDone          ? 'ALLOCATED'
                    : deadlinePassed          ? 'Deadline passed'
                    :                           'Deadline set';
  const draftTone   = !league?.draft_deadline ? 'var(--mute)'
                    : allocationDone          ? 'var(--positive)'
                    : deadlinePassed          ? 'var(--warn)'
                    :                           'var(--positive)';

  const handleCloseNow = () => {
    askConfirm({
      title: 'Close the transfer window?',
      body: 'This stops all in-progress transfers immediately.',
      confirmLabel: 'Close window',
      onConfirm: closeTransferWindow,
    });
  };

  const handleRunAllocation = () => {
    askConfirm({
      title: 'Run squad allocation?',
      body: 'This allocates squads for all managers. It cannot be undone without a manual reset.',
      confirmLabel: 'Run allocation',
      slideToConfirm: true,
      onConfirm: triggerDraftAllocation,
    });
  };

  const handleArchiveToggle = () => {
    if (league?.archived) { unarchiveLeague(); return; }
    askConfirm({
      title: 'Archive this league?',
      body: 'Scoring, matchday sync, and draft jobs will stop running for it until you reactivate. Nothing is deleted.',
      confirmLabel: 'Archive',
      onConfirm: archiveLeague,
    });
  };

  const opBtnStyle = (bg, color = 'var(--bg)') => ({
    ...btnBase, width: '100%', background: commLoading ? 'var(--elev)' : bg,
    color: commLoading ? 'var(--mute)' : color,
    cursor: commLoading ? 'not-allowed' : 'pointer', fontSize: 'var(--fs-label)',
  });

  // Compact inline action button — sits beside an input, replaces full-width CTAs
  const compactBtn = (color, disabled) => ({
    background: 'transparent',
    border: `1px solid ${disabled ? 'var(--rule)' : color}`,
    color: disabled ? 'var(--mute)' : color,
    fontFamily: MONO, fontSize: 'var(--fs-label)',
    padding: '0 14px', cursor: disabled ? 'not-allowed' : 'pointer',
    flexShrink: 0, whiteSpace: 'nowrap',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {confirmDialog}
      {freeWindowDialog}
      <HubSectionLabel
        label="Lifecycle operations"
        sub="Season-stage controls"
        tone="var(--purple)"
        helpBtn={onHelp && (
          <button onClick={onHelp} style={helpBtnStyle} title="How do these controls work?">?</button>
        )}
      />
      <div style={{ padding: '18px 24px' }}>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" style={{ gap: 14 }}>

          {/* Transfer Window */}
          <div data-tour="comm-transfer-window" style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Transfer window"
            status={twStatus}
            statusTone={twTone}
            sub="Controls when the transfer market is open. Toggle to open or close manually — combine with FREE TRANSFERS to also remove the per-round limit."
            when="Deadline-controlled leagues auto-open between gameweeks. Toggle to override (e.g. open earlier, or close during a postponement). Price lock and per-round limits still apply unless you also enable FREE TRANSFERS."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {isDeadlineControlled ? (
                  <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--warn)' }}>Auto-managed · </span>
                    Opens and closes automatically based on matchday deadlines. Toggle to temporarily override.
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>OPENS</span>
                        <input type="datetime-local" value={windowOpensAt} onChange={e => setWindowOpensAt(e.target.value)} className="ffl-input" />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>CLOSES</span>
                        <input type="datetime-local" value={windowClosesAt} onChange={e => setWindowClosesAt(e.target.value)} className="ffl-input" />
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>LIMIT · BLANK = UNLIMITED</span>
                      <input type="number" min="1" value={windowTransfers} onChange={e => setWindowTransfers(e.target.value)} placeholder="e.g. 5" className="ffl-input" />
                    </div>
                  </>
                )}
                <ToggleSwitch
                  checked={!!league?.transfers_open}
                  onChange={league?.transfers_open ? handleCloseNow : openTransferWindow}
                  disabled={commLoading}
                  labelOn="Window open"
                  labelOff="Window closed"
                />
              </div>
            }
          />
          </div>

          {/* Free transfers — Classic leagues only (draft leagues already have unlimited).
              Lifts the per-round transfer cap while the window is open. Does NOT override
              the open/closed window state — acts on top of normal window timing. */}
          {league?.format !== 'noduplicate' && (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Free transfers"
            status={freeTransfers ? 'ON' : 'OFF'}
            statusTone={freeTransfers ? 'var(--positive)' : 'var(--mute)'}
            sub="Removes the per-round transfer limit (normally 3 free + penalty buys) while the transfer window is open. Budget, position, club cap, and window timing still apply."
            when="Enable mid-window when you want managers to make unlimited transfers — e.g. post-draft squad building or a generous transfer period. Disable to restore normal per-round limits."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {freeTransfers && (
                  <div style={{ padding: '8px 10px', background: 'rgba(24,201,107,0.06)', border: '1px solid rgba(24,201,107,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>ON · </span>
                    Transfer limit lifted — managers can buy freely while the window is open.
                  </div>
                )}
                <ToggleSwitch
                  checked={freeTransfers}
                  onChange={() => toggleFreeTransfers(!freeTransfers)}
                  disabled={commLoading}
                  labelOn="Free transfers on"
                  labelOff="Free transfers off"
                />
              </div>
            }
          />
          </div>
          )}

          {/* Chips — per-league switches for Triple Captain / Joker / Max Cap. */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Chips"
            status={chipsDisabled.length === 0 ? 'ALL ON' : `${CHIPS.length - chipsDisabled.length}/${CHIPS.length} ON`}
            statusTone={chipsDisabled.length === 0 ? 'var(--positive)' : 'var(--warn)'}
            sub="Choose which chips managers in this league can play. Turning a chip off hides it from the Squad screen; chips already played keep their effect."
            when="Set before the first round. Each chip is once per tournament per manager."
            primary={<ChipsSwitches chipsDisabled={chipsDisabled} toggleChip={toggleChip} disabled={commLoading} />}
          />
          </div>

          {/* Emergency mid-matchday transfer toggle — relevant to any deadline-controlled
              league (matchday-deadline lock applies regardless of league_mode). */}
          {isDeadlineControlled && (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Emergency transfers"
            status={activeFreeWindow ? 'ON' : 'OFF'}
            statusTone={activeFreeWindow ? 'var(--positive)' : 'var(--mute)'}
            sub="Forces the market open during a live matchday AND lifts the live-fixture price lock and the per-round transfer limit. Budget, position, club cap, and ownership rules still apply."
            when="Genuine emergencies only — e.g. reversing a manager's mistaken transfer or unblocking someone hit by a bug. For routine schedule fixes, use TRANSFER WINDOW OVERRIDE instead."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Caution · </span>
                  Managers can sub in players who already scored this round, or sub out players who already conceded points. Past points are NOT recalculated. Turn off as soon as the issue is resolved.
                </div>
                {activeFreeWindow && (
                  <div style={{ padding: '8px 10px', background: 'rgba(24,201,107,0.06)', border: '1px solid rgba(24,201,107,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>ON · </span>
                    Auto-closes {new Date(activeFreeWindow.closes_at).toLocaleString()}
                  </div>
                )}
                <ToggleSwitch
                  checked={!!activeFreeWindow}
                  onChange={activeFreeWindow ? closeFreeWindow : openFreeWindow}
                  disabled={commLoading}
                  labelOn="Emergency transfers on"
                  labelOff="Emergency transfers off"
                />
              </div>
            }
          />
          </div>
          )}

          {/* Draft — draft mode only */}
          {(!league || league.format === 'noduplicate') && (
          <div data-tour="comm-draft-deadline">
          <LifecycleOp
            title="DRAFT"
            status={draftStatus}
            statusTone={draftTone}
            sub="Set the pick deadline, then run the allocation engine. Allocation runs once per season."
            when="After all managers submit picks. Before GW1 kickoff."
            primary={
              allocationDone ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                    ✓ Allocation complete — squads are live. The lottery cannot be re-run.
                  </div>
                  {/* Submission tracker still visible after allocation for reference */}
                  {draftMembers.length > 0 && draftSubmissions !== null && (
                    <DraftSubmissionTracker members={draftMembers} submitted={draftSubmissions} />
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {/* Submission tracker — shows who has/hasn't submitted their pick list */}
                  {draftMembers.length > 0 && draftSubmissions !== null && (
                    <DraftSubmissionTracker members={draftMembers} submitted={draftSubmissions} />
                  )}
                  <div style={{ height: 1, background: 'var(--rule)', margin: '2px 0' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>DEADLINE (INFORMATIONAL)</span>
                    <input type="datetime-local" value={draftDeadline} onChange={e => setDraftDeadline(e.target.value)} className="ffl-input" />
                  </div>
                  <button onClick={setLeagueDraftDeadline} disabled={commLoading} style={{ ...btnBase, width: '100%', background: 'transparent', border: '1px solid var(--rule)', color: 'var(--paper)', fontSize: 'var(--fs-label)' }}>Set deadline</button>
                  <div style={{ height: 1, background: 'var(--rule)', margin: '4px 0' }} />
                  <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>
                    Once done · 15 players / mgr · €100M budget · gk≤2 def≤5 mid≤5 fwd≤3
                  </div>
                  <button
                    onClick={handleRunAllocation}
                    disabled={commLoading}
                    style={opBtnStyle('var(--gold)')}
                  >RUN ALLOCATION ↯</button>
                </div>
              )
            }
          />
          </div>
          )}

          {/* Wishlist Draft — draft leagues only. Recurring per-round draft (migration
              294): mode for this round, league default, run now, submissions. */}
          {isWishlistDraftLeague(league) && (
          <div data-tour="comm-wishlist-draft">
          <LifecycleOp
            title="Wishlist draft"
            status={wlCard.label}
            statusTone={wlCard.tone}
            sub="Between rounds, managers rank the players they want and the draft hands them out fairly before the market opens. Manual: you run it (safety net 8h before kickoff). Auto: runs at the time you set. Disabled: free market."
            when="Set the mode once the previous round ends. Auto needs at least 6h notice; unless disabled, the draft always runs by kickoff − 8h."
            primary={
              <WishlistDraftControls
                leagueId={leagueId}
                status={wishlistStatus}
                members={wishlistMembers}
                submitted={wishlistSubmitted}
                reload={reloadWishlist}
                nextDraft={wishlistNextDraft}
                commissioner={commissioner}
              />
            }
          />
          </div>
          )}

          {/* Relaxation formula — draft leagues only. Admin-managed pause on the
              pool-pressure no-repeat relaxation (negative pilot feedback). Default
              OFF; locked ON once shared ownership already exists (tier > 0). */}
          {(!league || league.format === 'noduplicate') && (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Relaxation formula"
            status={relaxationEnabled ? 'ON' : 'OFF'}
            statusTone={relaxationEnabled ? 'var(--positive)' : 'var(--mute)'}
            sub="Lets the no-repeat rule relax (allow shared ownership) as the player pool tightens late in a cup. Off by default — no shared ownership regardless of pool pressure."
            when="Leave off unless managers are getting stuck with an empty pool late in a cup run. Once it kicks in and a player is already shared, it can't be turned back off for this league."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {relaxationLocked && (
                  <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Locked · </span>
                    Shared ownership already exists (tier {relaxationTier}) — this can't be disabled for this league.
                  </div>
                )}
                <ToggleSwitch
                  checked={relaxationEnabled}
                  onChange={() => toggleRelaxation(!relaxationEnabled)}
                  disabled={commLoading || (relaxationEnabled && relaxationLocked)}
                  labelOn="Relaxation on"
                  labelOff="Relaxation off"
                />
              </div>
            }
          />
          </div>
          )}

          {/* Score Recalculation */}
          <div data-tour="comm-score-recalc" style={{ display: 'flex' }}>
          <LifecycleOp
            title="Score recalculation"
            status="Utility · on-demand"
            statusTone="var(--mute)"
            sub="Scores run automatically — no action needed under normal conditions."
            when="Use only if a match score looks wrong or a fixture failed to score."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--positive)' }}>Auto · </span>
                  Scores recalculate automatically after every match via scheduled jobs (post-match ~22:30 UTC, late finishers ~23:30 UTC, live every 2 min). You do not need to trigger anything.
                  <br /><br />
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--warn)' }}>When to use · </span>
                  Only if a specific match shows incorrect points (e.g. a data correction from the provider arrived after scoring ran). Enter the fixture ID and recalculate — safe to re-run, overwrites with latest data.
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
                  <input type="text" value={scoreFixtureId} onChange={e => setScoreFixtureId(e.target.value)} placeholder="Fixture ID — e.g. f-1219435455" className="ffl-input" style={{ flex: 1 }} />
                  <button onClick={triggerScores} disabled={commLoading || !scoreFixtureId} style={compactBtn('var(--warn)', commLoading || !scoreFixtureId)}>RECALC ↯</button>
                </div>
              </div>
            }
          />
          </div>

          {/* Archive / reactivate — season-lifecycle control, available regardless of format/mode */}
          <div data-tour="comm-archive" style={{ display: 'flex' }}>
          <LifecycleOp
            title="Archive league"
            status={league?.archived ? 'ARCHIVED' : 'ACTIVE'}
            statusTone={league?.archived ? 'var(--mute)' : 'var(--positive)'}
            sub="Pauses scoring, matchday sync, and draft jobs for a league that's finished or dormant. Nothing is deleted."
            when="End of season, or a league that never got off the ground. Reactivate any time — jobs resume from the current round (no catch-up scoring for rounds missed while archived)."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {league?.archived ? (
                  <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Archived · </span>
                    {league?.archived_at ? `Since ${new Date(league.archived_at).toLocaleDateString()}. ` : ''}Background jobs are skipped for this league.
                  </div>
                ) : (
                  <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Note · </span>
                    Managers can still view the league while archived — they just won't see new scores or matchdays until you reactivate.
                  </div>
                )}
                <ToggleSwitch
                  checked={!!league?.archived}
                  onChange={handleArchiveToggle}
                  disabled={commLoading}
                  labelOn="ARCHIVED"
                  labelOff="ACTIVE"
                />
              </div>
            }
          />
          </div>

          {/* H2H Calendar — only for Draft + H2H leagues */}
          {league?.h2h_enabled && (
            <div style={{ display: 'flex' }}>
              <H2HCalendarSection leagueId={leagueId} tournamentId={tournamentId} />
            </div>
          )}

        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// H2H Calendar management panel — used in both desktop and mobile commissioner views
// ─────────────────────────────────────────────────────────────────────────────
function H2HCalendarSection({ leagueId, tournamentId, isMobile = false }) {
  const [matchdays,       setMatchdays]       = useState([]);
  const [startMatchday,   setStartMatchday]   = useState('');
  const [scheduleCount,   setScheduleCount]   = useState(null); // null = not yet loaded
  const [generating,      setGenerating]      = useState(false);
  const [msg,             setMsg]             = useState(null);

  // Load available matchday IDs + check if a schedule already exists
  useEffect(() => {
    if (!leagueId || !tournamentId) return;
    let cancelled = false;

    (async () => {
      // Available matchdays from matchday_deadlines for this tournament, ordered by round
      const { data: rows } = await supabase
        .from('matchday_deadlines')
        .select('matchday_id')
        .eq('tournament_id', tournamentId)
        .order('deadline_at', { ascending: true });

      // Deduplicate (multiple leagues share the same tournament deadlines)
      const seen = new Set();
      const mds = (rows ?? [])
        .map(r => r.matchday_id)
        .filter(id => { if (seen.has(id)) return false; seen.add(id); return true; });

      // Count existing h2h_schedule rows for this league
      const { count } = await supabase
        .from('h2h_schedule')
        .select('id', { count: 'exact', head: true })
        .eq('league_id', leagueId);

      if (cancelled) return;
      setMatchdays(mds);
      if (mds.length > 0 && !startMatchday) setStartMatchday(mds[0]);
      setScheduleCount(count ?? 0);
    })();

    return () => { cancelled = true; };
  }, [leagueId, tournamentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const generate = async () => {
    if (!startMatchday) return;
    setGenerating(true);
    setMsg(null);
    try {
      const { data, error } = await supabase.rpc('generate_h2h_schedule', {
        p_league_id:         leagueId,
        p_start_matchday_id: startMatchday,
      });
      if (error) throw error;
      setMsg({ type: 'ok', text: `Calendar generated — ${data.matchdays_scheduled} matchdays scheduled for ${data.managers} managers.` });
      setScheduleCount(data.matchdays_scheduled * Math.ceil(data.managers / 2));
    } catch (err) {
      setMsg({ type: 'err', text: `Failed: ${err.message}` });
    } finally {
      setGenerating(false);
    }
  };

  const isGenerated = scheduleCount !== null && scheduleCount > 0;
  const genDisabled = generating || !startMatchday;

  const infoBox = isGenerated ? (
    <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid rgba(34,197,94,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--positive)' }}>Active · </span>
      H2H schedule is in place. Managers can view it on the H2H tab. Results are calculated automatically once every match in a round finishes.
      <br /><br />
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--warn)' }}>Re-generate · </span>
      To regenerate (e.g. after a new manager joins), pick a new start matchday below. Only unresolved future matchdays are overwritten — completed rounds are preserved.
    </div>
  ) : (
    <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid rgba(240,180,0,0.2)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--gold-text)' }}>Setup required · </span>
      Pick the first matchday for H2H play and click Generate. All managers currently in the league will be included. If a new manager joins later, regenerate from the next unplayed matchday.
    </div>
  );

  const selectAndBtn = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Start from matchday</span>
      <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
        {matchdays.length > 0 ? (
          <select
            value={startMatchday}
            onChange={e => setStartMatchday(e.target.value)}
            className="ffl-input" style={{ flex: 1 }}
          >
            {matchdays.map(md => (
              <option key={md} value={md}>{md}</option>
            ))}
          </select>
        ) : (
          <span role="status" aria-label="Loading matchdays" aria-busy="true" className="ffl-skeleton ffl-skeleton--line" style={{ flex: 1 }} />
        )}
        <button
          onClick={generate}
          disabled={genDisabled}
          style={{
            background: 'transparent',
            border: `1px solid ${genDisabled ? 'var(--rule)' : 'var(--gold)'}`,
            color: genDisabled ? 'var(--mute)' : 'var(--gold-text)',
            fontFamily: MONO, fontSize: 'var(--fs-label)',
            padding: '0 14px', cursor: genDisabled ? 'not-allowed' : 'pointer',
            flexShrink: 0, whiteSpace: 'nowrap',
          }}
        >
          {generating ? '…' : isGenerated ? 'REGEN ↻' : 'GENERATE ↻'}
        </button>
      </div>
      {msg && (
        <div style={{ padding: '8px 10px', background: msg.type === 'ok' ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)', border: `1px solid ${msg.type === 'ok' ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`, fontFamily: MONO, fontSize: 'var(--fs-label)', color: msg.type === 'ok' ? 'var(--positive)' : 'var(--danger)' }}>
          {msg.text}
        </div>
      )}
    </div>
  );

  if (!isMobile) {
    return (
      <LifecycleOp
        title="H2H calendar"
        status={isGenerated ? 'GENERATED' : 'Not yet generated'}
        statusTone={isGenerated ? 'var(--positive)' : 'var(--gold)'}
        when="After all managers join. Regenerate from the next unplayed matchday if a new manager joins later."
      >
        {infoBox}
        {selectAndBtn}
      </LifecycleOp>
    );
  }

  return (
    <div>
      <HubSectionLabel
        label="H2H calendar"
        sub={isGenerated ? 'GENERATED' : 'Not yet generated'}
        tone={isGenerated ? 'var(--positive)' : 'var(--gold)'}
      />
      <div style={{ padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {infoBox}
        {selectAndBtn}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Mobile accordion variants
// ─────────────────────────────────────────────────────────────────────────────
function MobSeasonStepper({ league = null, memberCount = 0, windowType = null, onHelp }) {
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

// ── MobLifecycleCard: collapsible with 14px side gutters (matches brand spec) ──
function MobLifecycleCard({ title, status, tone, children, when, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--rule)', borderLeft: `3px solid ${tone}`, margin: '0 14px' }}>
      <button onClick={() => setOpen(!open)} style={{ background: 'transparent', border: 0, padding: '12px 14px', width: '100%', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
          <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{title}</span>
          <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: tone }}>● {status}</span>
        </div>
        <span style={{ color: 'var(--mute)', fontFamily: MONO, fontSize: 'var(--fs-label)' }}>{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div style={{ padding: '4px 14px 14px', display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--rule)' }}>
          {children}
          {when && (
            <div style={{ padding: '6px 8px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.4 }}>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>When · </span>{when}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Slim section header (matches brand MobSection) ─────────────────────────────
function MobSectionHeader({ label, sub, tone, onHelp }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 18px 6px' }}>
      <span style={{ width: 3, height: 12, background: tone, flexShrink: 0 }} />
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{label}</span>
      {onHelp && (
        <button onClick={onHelp} style={helpBtnStyle} title="How does this work?">?</button>
      )}
      {sub && <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>· {sub}</span>}
    </div>
  );
}

// ── League News form — Breaking News / Classified Ad / Pin Quote / Special Edition
function NewsPostForm({ leagueId, setCommMsg, isMobile = false }) {
  const [postType,     setPostType]     = useState('breaking_news');
  const [headline,     setHeadline]     = useState('');
  const [bulletsText,  setBulletsText]  = useState('');
  const [quoteText,    setQuoteText]    = useState('');
  const [quoteAuthor,  setQuoteAuthor]  = useState('');
  const [posting,      setPosting]      = useState(false);
  const [generating,   setGenerating]   = useState(false);

  const POST_TYPES = [
    { key: 'breaking_news', label: 'Breaking news' },
    { key: 'classified',    label: 'Classified ad'  },
    { key: 'pin_quote',     label: 'Pin quote'      },
  ];

  const handlePost = async () => {
    if (postType === 'pin_quote') {
      if (!quoteText.trim()) return;
      setPosting(true);
      const rows = [
        { league_id: leagueId, config_key: 'frontpage_pinned_quote',        config_value: quoteText.trim() },
        { league_id: leagueId, config_key: 'frontpage_pinned_quote_author', config_value: quoteAuthor.trim() || '' },
      ];
      const { error } = await supabase
        .from('league_config')
        .upsert(rows, { onConflict: 'league_id,config_key' });
      setPosting(false);
      if (error) {
        setCommMsg({ type: 'err', text: `Failed to pin quote: ${error.message}` });
      } else {
        setCommMsg({ type: 'ok', text: 'Quote pinned — visible on the Frontpage.' });
        setQuoteText('');
        setQuoteAuthor('');
      }
      return;
    }

    if (!headline.trim()) return;
    setPosting(true);
    const bullets = bulletsText.split('\n').map(l => l.trim()).filter(Boolean);
    const { error } = await supabase.from('gazette_entries').insert({
      league_id:    leagueId,
      entry_type:   postType,
      headline:     headline.trim(),
      bullets:      bullets.length ? bullets : null,
      published_at: new Date().toISOString(),
    });
    setPosting(false);
    if (error) {
      setCommMsg({ type: 'err', text: `Failed to post: ${error.message}` });
    } else {
      setCommMsg({ type: 'ok', text: postType === 'classified' ? 'Classified posted.' : 'News posted to league activity and the Paper.' });
      // Fire-and-forget: refresh the Clubhouse Frontrow so the announcement is front-page news.
      if (postType === 'breaking_news') {
        supabase.functions.invoke('generate-frontpage-edition', { body: { announce_league_id: leagueId } }).catch(() => {});
      }
      setHeadline('');
      setBulletsText('');
    }
  };

  const handleGenerateEdition = async () => {
    setGenerating(true);
    const { error } = await supabase.functions.invoke('generate-frontpage-edition', {
      body: { league_id: leagueId },
    });
    setGenerating(false);
    if (error) {
      const msg = error.message ?? '';
      if (msg.includes('429') || msg.includes('RATE_LIMIT')) {
        setCommMsg({ type: 'err', text: 'Edition generated recently — wait 4h before triggering again.' });
      } else {
        setCommMsg({ type: 'err', text: `Generation failed: ${msg}` });
      }
    } else {
      setCommMsg({ type: 'ok', text: 'Special edition generated — refresh the Frontpage tab to see it.' });
    }
  };

  const pad = isMobile ? '0 14px' : '16px 24px';
  const canPost = postType === 'pin_quote' ? !!quoteText.trim() : !!headline.trim();

  return (
    <div style={{ padding: pad, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Type selector */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--rule)' }}>
        {POST_TYPES.map(t => (
          <button className="hit-44"
            key={t.key}
            onClick={() => setPostType(t.key)}
            style={{
              padding: '6px 12px', border: 'none', cursor: 'pointer',
              fontFamily: MONO, fontSize: 'var(--fs-label)',
              background: postType === t.key ? 'var(--elev)' : 'transparent',
              color: postType === t.key ? 'var(--paper)' : 'var(--mute)',
              borderBottom: postType === t.key ? '2px solid var(--danger)' : '2px solid transparent',
              marginBottom: -1,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Fields */}
      {postType === 'pin_quote' ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>Quote text</span>
            <input
              type="text"
              placeholder="e.g. May the best manager win — good luck everyone"
              value={quoteText}
              onChange={e => setQuoteText(e.target.value)}
              maxLength={280}
              className="ffl-input"
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>AUTHOR (OPTIONAL)</span>
            <input
              type="text"
              placeholder="e.g. The Commissioner"
              value={quoteAuthor}
              onChange={e => setQuoteAuthor(e.target.value)}
              maxLength={60}
              className="ffl-input"
            />
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>
              {postType === 'classified' ? 'Ad headline' : 'HEADLINE'}
            </span>
            <input
              type="text"
              placeholder={postType === 'classified'
                ? 'e.g. WANTED: Left winger, experienced. Contact the market.'
                : 'e.g. Transfer window opens Monday — plan your moves'}
              value={headline}
              onChange={e => setHeadline(e.target.value)}
              maxLength={200}
              className="ffl-input"
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
              Details · one line each (optional)
            </span>
            <textarea
              placeholder={postType === 'classified'
                ? 'Budget: €4.5M\nPreference: 4-3-3 roles'
                : 'Deadline: Sunday 22:00\nUse the market to find value\nTop tip: check injuries'}
              value={bulletsText}
              onChange={e => setBulletsText(e.target.value)}
              rows={3}
              className="ffl-input"
            />
          </div>
        </>
      )}

      <button
        onClick={handlePost}
        disabled={posting || !canPost}
        style={{
          ...btnBase, fontSize: 'var(--fs-label)',
          background: posting || !canPost ? 'var(--elev)' : 'var(--danger)',
          color: posting || !canPost ? 'var(--mute)' : 'var(--paper)',
          cursor: posting || !canPost ? 'not-allowed' : 'pointer',
          alignSelf: 'flex-start',
        }}
      >
        {posting ? 'Posting…' : postType === 'pin_quote' ? 'Pin quote →' : 'Post to league →'}
      </button>

      {/* Special Edition generator */}
      <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14, marginTop: 4 }}>
        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 8 }}>
          Ai special edition · the frontrow
        </div>
        <p style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5, marginBottom: 10 }}>
          Generate a fresh AI-written edition now — headline, hot take, wooden spoon, transfer rumour. Shows immediately on the Frontpage. 4h rate limit.
        </p>
        <button
          onClick={handleGenerateEdition}
          disabled={generating}
          style={{
            ...btnBase, fontSize: 'var(--fs-label)',
            background: generating ? 'var(--elev)' : 'var(--gold)',
            color: generating ? 'var(--mute)' : 'var(--bg)',
            cursor: generating ? 'not-allowed' : 'pointer',
            alignSelf: 'flex-start',
          }}
        >
          {generating ? 'Generating…' : 'Generate special edition →'}
        </button>
      </div>
    </div>
  );
}

// ── Mobile accordion wizard step header ───────────────────────────────────────
function MobStepHeader({ n, label, state, onClick, summary }) {
  const tone = state === 'done' ? 'var(--positive)' : state === 'active' ? 'var(--accent)' : 'var(--mute)';
  return (
    <button onClick={onClick} style={{
      background: 'transparent', border: 0, padding: '12px 16px', width: '100%',
      cursor: state === 'todo' ? 'not-allowed' : 'pointer',
      display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
      borderBottom: '1px solid var(--rule)',
    }}>
      <span style={{
        width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
        border: `1.5px solid ${tone}`,
        background: state === 'done' ? tone : 'transparent',
        color: state === 'done' ? 'var(--bg)' : tone,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: MONO, fontSize: 'var(--fs-label)', fontWeight: 600,
      }}>{state === 'done' ? '✓' : n}</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: tone }}>STEP {n} · {label}</span>
        {summary && <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{summary}</span>}
      </div>
      <span style={{ color: tone, fontFamily: MONO, fontSize: 'var(--fs-label)' }}>{state === 'active' ? '−' : '+'}</span>
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Feedback message
// ─────────────────────────────────────────────────────────────────────────────
function CommMsg({ msg, onDismiss }) {
  if (!msg) return null;
  const ok = msg.type === 'ok';
  return (
    <div style={{
      margin: '12px 16px 0', padding: '10px 14px',
      background: ok ? 'rgba(34,197,94,.08)' : 'rgba(239,68,68,.08)',
      border: `1px solid ${ok ? 'rgba(34,197,94,.3)' : 'rgba(239,68,68,.3)'}`,
      color: ok ? 'var(--positive)' : 'var(--danger)',
      fontFamily: BODY, fontSize: 'var(--fs-label)',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    }}>
      <span>{msg.text}</span>
      <button onClick={onDismiss} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', opacity: 0.6, fontSize: 'var(--fs-body)' }}>✕</button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Root export
// ─────────────────────────────────────────────────────────────────────────────
export default function CommissionerPanel({ commissioner, leagueId, tournamentId, windowType = null, memberCount = 0, leagueName = 'LEAGUE', league = null }) {
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1024);
  const [helpModal, setHelpModal] = useState(null); // null | 'commissioner' | 'lifecycle'

  // Emergency transfers — shared state/handlers across desktop LifecycleOps grid
  // and the mobile lifecycle cards below. Called unconditionally (Rules of Hooks)
  // even though it's only rendered on one of the two layouts per render.
  const { activeFreeWindow, openFreeWindow, closeFreeWindow, freeWindowDialog } = useFreeTransferWindow(leagueId, commissioner);
  const [askConfirm, confirmDialog] = useConfirmDialog();
  // Free transfers config — same dual-call pattern as useFreeTransferWindow above.
  const { freeTransfers: mobFreeTransfers, toggleFreeTransfers: mobToggleFreeTransfers } = useFreeTransfersConfig(leagueId, commissioner);
  const { chipsDisabled: mobChipsDisabled, toggleChip: mobToggleChip } = useChipsConfig(leagueId, commissioner);
  const { relaxationEnabled: mobRelaxationEnabled, relaxationLocked: mobRelaxationLocked, relaxationTier: mobRelaxationTier, toggleRelaxation: mobToggleRelaxation } = useRelaxationFormulaConfig(leagueId, commissioner);
  // Draft submission tracker — same dual-call pattern, shared by desktop LifecycleOps and the mobile DRAFT card.
  const { draftMembers, draftSubmissions } = useDraftSubmissionTracker(leagueId, league);
  // Wishlist draft — mobile card only (desktop LifecycleOps loads its own copy).
  const { wishlistStatus: mobWlStatus, wishlistMembers: mobWlMembers, wishlistSubmitted: mobWlSubmitted, wishlistNextDraft: mobWlNext, reloadWishlist: mobReloadWishlist } = useWishlistDraftAdmin(isMobile ? leagueId : null, league);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const {
    commLoading, commMsg, setCommMsg,
    openBets, resolutionBetsLoading,
    allBets, allBetsLoading, fetchAllBets,
    setSelectedBetForResolution,
    betResolutionAnswers, setBetResolutionAnswers, toggleBetResolutionAnswer,
    betSubmissions, answerGrouped, betPickCount,
    fetchOpenBets, fetchBetSubmissions, resolveBet, resolveNoWinner, voidBet,
  } = commissioner;

  if (isMobile) {
    // ── Mobile layout ────────────────────────────────────────────────────────
    const {
      windowOpensAt, setWindowOpensAt,
      windowClosesAt, setWindowClosesAt,
      windowTransfers, setWindowTransfers,
      openTransferWindow, closeTransferWindow,
      draftDeadline, setDraftDeadline, setLeagueDraftDeadline,
      triggerDraftAllocation,
      scoreFixtureId, setScoreFixtureId, triggerScores,
      archiveLeague, unarchiveLeague,
    } = commissioner;

    const mobBtn = { ...btnBase, width: '100%', fontSize: 'var(--fs-label)' };

    // Allocation state (mobile)
    const mobNow = new Date();
    const mobDeadlinePassed = league?.draft_deadline && new Date(league.draft_deadline) <= mobNow;
    const mobAllocationDone = league?.cup_phase && league.cup_phase !== 'pre_cup';

    // AUDIT-58-A3: derive live status labels for mobile cards (mirrors desktop LifecycleOps).
    // See the desktop `isDeadlineControlled` definition above for why this must NOT be
    // derived from `windowType` — it reflects the currently-active window's type, not
    // whether this league uses the matchday-deadline lock system at all.
    const mobIsDeadlineControlled = !!tournamentId;
    const mobTwStatus = mobIsDeadlineControlled
                      ? (league?.transfers_open ? 'Open (override)' : 'Auto-managed')
                      : league?.transfers_open ? 'OPEN' : 'CLOSED';
    const mobTwTone   = mobIsDeadlineControlled
                      ? (league?.transfers_open ? 'var(--positive)' : 'var(--warn)')
                      : league?.transfers_open ? 'var(--positive)' : 'var(--danger)';

    const mobDraftStatus = !league?.draft_deadline ? 'Not set'
                         : mobAllocationDone       ? 'ALLOCATED'
                         : mobDeadlinePassed        ? 'Deadline passed'
                         :                           'Deadline set';
    const mobDraftTone   = !league?.draft_deadline ? 'var(--mute)'
                         : mobAllocationDone       ? 'var(--positive)'
                         : mobDeadlinePassed        ? 'var(--warn)'
                         :                           'var(--positive)';

    // Emergency transfers status labels (state/handlers from the top-level hook above).
    const mobEtStatus = activeFreeWindow ? 'ON' : 'OFF';
    const mobEtTone   = activeFreeWindow ? 'var(--positive)' : 'var(--mute)';

    const mobHandleArchiveToggle = () => {
      if (league?.archived) { unarchiveLeague(); return; }
      askConfirm({
        title: 'Archive this league?',
        body: 'Scoring, matchday sync, and draft jobs will stop running for it until you reactivate. Nothing is deleted.',
        confirmLabel: 'Archive',
        onConfirm: archiveLeague,
      });
    };

    return (
      <div style={{ flex: 1, overflow: 'auto', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
        {confirmDialog}
        {freeWindowDialog}
        <HelpOverlay topic={helpModal} onClose={() => setHelpModal(null)} />
        <CommMsg msg={commMsg} onDismiss={() => setCommMsg(null)} />
        <MobSeasonStepper league={league} memberCount={memberCount} windowType={windowType} onHelp={() => setHelpModal('commissioner')} />

        {/* Lifecycle ops (mobile) — moved above bets; cards have margin: 0 14px built in */}
        <MobSectionHeader label="Lifecycle operations" sub="Season controls" tone="var(--purple)" onHelp={() => setHelpModal('lifecycle')} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 80 }}>
          <div data-tour="comm-transfer-window">
          <MobLifecycleCard title="Transfer window" status={mobTwStatus} tone={mobTwTone} when="Deadline-controlled leagues auto-open between gameweeks. Toggle to override. Combine with FREE TRANSFERS to also remove the per-round limit.">
            {tournamentId ? (
              <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--warn)' }}>Auto-managed · </span>
                Opens and closes automatically based on matchday deadlines. Toggle to temporarily override.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>OPENS</span>
                  <input type="datetime-local" value={windowOpensAt} onChange={e => setWindowOpensAt(e.target.value)} className="ffl-input" />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>CLOSES</span>
                  <input type="datetime-local" value={windowClosesAt} onChange={e => setWindowClosesAt(e.target.value)} className="ffl-input" />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>LIMIT · BLANK = UNLIMITED</span>
                  <input type="number" min="1" value={windowTransfers} onChange={e => setWindowTransfers(e.target.value)} placeholder="e.g. 5" className="ffl-input" />
                </div>
              </>
            )}
            <ToggleSwitch
              checked={!!league?.transfers_open}
              onChange={league?.transfers_open
                ? () => askConfirm({
                  title: 'Close the transfer window?',
                  body: 'Managers will not be able to make transfers until it is reopened.',
                  confirmLabel: 'Close window',
                  onConfirm: closeTransferWindow,
                })
                : openTransferWindow}
              disabled={commLoading}
              labelOn="Window open"
              labelOff="Window closed"
            />
          </MobLifecycleCard>
          </div>

          {/* Free transfers (mobile) — Classic leagues only */}
          {league?.format !== 'noduplicate' && (
          <MobLifecycleCard title="Free transfers" status={mobFreeTransfers ? 'ON' : 'OFF'} tone={mobFreeTransfers ? 'var(--positive)' : 'var(--mute)'} when="Enable when you want unlimited transfers — e.g. post-draft building. Disable to restore per-round limits.">
            {mobFreeTransfers && (
              <div style={{ padding: '8px 10px', background: 'rgba(24,201,107,0.06)', border: '1px solid rgba(24,201,107,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>ON · </span>
                Transfer limit lifted — managers can buy freely while the window is open.
              </div>
            )}
            <ToggleSwitch
              checked={mobFreeTransfers}
              onChange={() => mobToggleFreeTransfers(!mobFreeTransfers)}
              disabled={commLoading}
              labelOn="Free transfers on"
              labelOff="Free transfers off"
            />
          </MobLifecycleCard>
          )}

          <MobLifecycleCard title="Chips" status={mobChipsDisabled.length === 0 ? 'ALL ON' : `${CHIPS.length - mobChipsDisabled.length}/${CHIPS.length} ON`} tone={mobChipsDisabled.length === 0 ? 'var(--positive)' : 'var(--warn)'} when="Set before the first round. Turning a chip off hides it from managers; chips already played keep their effect.">
            <ChipsSwitches chipsDisabled={mobChipsDisabled} toggleChip={mobToggleChip} disabled={commLoading} />
          </MobLifecycleCard>

          {mobIsDeadlineControlled && (
          <div data-tour="comm-emergency-transfers">
          <MobLifecycleCard title="Emergency transfers" status={mobEtStatus} tone={mobEtTone} when="Genuine emergencies only — e.g. reversing a manager's mistaken transfer or unblocking someone hit by a bug. For routine schedule fixes, use TRANSFER WINDOW OVERRIDE instead.">
            <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Caution · </span>
              Managers can sub in players who already scored this round, or sub out players who already conceded points. Past points are NOT recalculated. Turn off as soon as the issue is resolved.
            </div>
            {activeFreeWindow && (
              <div style={{ padding: '8px 10px', background: 'rgba(24,201,107,0.06)', border: '1px solid rgba(24,201,107,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>ON · </span>
                Auto-closes {new Date(activeFreeWindow.closes_at).toLocaleString()}
              </div>
            )}
            <ToggleSwitch
              checked={!!activeFreeWindow}
              onChange={activeFreeWindow ? closeFreeWindow : openFreeWindow}
              disabled={commLoading}
              labelOn="Emergency transfers on"
              labelOff="Emergency transfers off"
            />
          </MobLifecycleCard>
          </div>
          )}

          {(!league || league.format === 'noduplicate') && (
          <div data-tour="comm-draft-deadline">
          <MobLifecycleCard title="DRAFT" status={mobDraftStatus} tone={mobDraftTone} when="After all picks. Before GW1.">
            {mobAllocationDone ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                  ✓ Allocation complete — squads are live
                </div>
                {draftMembers.length > 0 && draftSubmissions !== null && (
                  <DraftSubmissionTracker members={draftMembers} submitted={draftSubmissions} />
                )}
              </div>
            ) : (
              <>
                {draftMembers.length > 0 && draftSubmissions !== null && (
                  <DraftSubmissionTracker members={draftMembers} submitted={draftSubmissions} />
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>DEADLINE (INFORMATIONAL)</span>
                  <input type="datetime-local" value={draftDeadline} onChange={e => setDraftDeadline(e.target.value)} className="ffl-input" />
                </div>
                <button onClick={setLeagueDraftDeadline} disabled={commLoading} style={{ ...mobBtn, background: 'transparent', color: 'var(--paper)', border: '1px solid var(--rule)' }}>Set deadline</button>
                <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>15 PLAYERS / MGR · €100M · GK≤2 DEF≤5 MID≤5 FWD≤3</div>
                <button
                  onClick={() => askConfirm({
                    title: 'Run squad allocation?',
                    body: 'This allocates squads for all managers. It cannot be undone without a manual reset.',
                    confirmLabel: 'Run allocation',
                    slideToConfirm: true,
                    onConfirm: triggerDraftAllocation,
                  })}
                  disabled={commLoading}
                  style={{ ...mobBtn, background: 'var(--gold)', color: 'var(--bg)' }}
                >RUN ALLOCATION ↯</button>
              </>
            )}
          </MobLifecycleCard>
          </div>
          )}

          {isWishlistDraftLeague(league) && (
          <div data-tour="comm-wishlist-draft">
          <MobLifecycleCard
            title="Wishlist draft"
            status={wishlistCardStatus(mobWlStatus).label}
            tone={wishlistCardStatus(mobWlStatus).tone}
            when="Set the mode once the previous round ends. Auto needs at least 6h notice; unless disabled, the draft always runs by kickoff − 8h."
          >
            <WishlistDraftControls
              leagueId={leagueId}
              status={mobWlStatus}
              members={mobWlMembers}
              submitted={mobWlSubmitted}
              reload={mobReloadWishlist}
              nextDraft={mobWlNext}
              commissioner={commissioner}
            />
          </MobLifecycleCard>
          </div>
          )}

          {(!league || league.format === 'noduplicate') && (
          <div>
          <MobLifecycleCard title="Relaxation formula" status={mobRelaxationEnabled ? 'ON' : 'OFF'} tone={mobRelaxationEnabled ? 'var(--positive)' : 'var(--mute)'} when="Leave off unless managers get stuck with an empty pool late in a cup run. Locks ON once shared ownership exists.">
            {mobRelaxationLocked && (
              <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Locked · </span>
                Shared ownership already exists (tier {mobRelaxationTier}) — can't disable.
              </div>
            )}
            <ToggleSwitch
              checked={mobRelaxationEnabled}
              onChange={() => mobToggleRelaxation(!mobRelaxationEnabled)}
              disabled={commLoading || (mobRelaxationEnabled && mobRelaxationLocked)}
              labelOn="Relaxation on"
              labelOff="Relaxation off"
            />
          </MobLifecycleCard>
          </div>
          )}

          <div data-tour="comm-score-recalc">
          <MobLifecycleCard title="Score recalculation" status="UTILITY" tone="var(--mute)" when="Only if a match shows incorrect points.">
            <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6, marginBottom: 8 }}>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--positive)' }}>Auto · </span>
              Scores run automatically after every match. No action needed under normal conditions.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>Fixture id</span>
              <input type="text" value={scoreFixtureId} onChange={e => setScoreFixtureId(e.target.value)} placeholder="e.g. f-1219435455" className="ffl-input" />
            </div>
            <button onClick={triggerScores} disabled={commLoading || !scoreFixtureId} style={{ ...mobBtn, background: commLoading || !scoreFixtureId ? 'var(--elev)' : 'var(--warn)', color: commLoading || !scoreFixtureId ? 'var(--mute)' : 'var(--bg)', cursor: commLoading || !scoreFixtureId ? 'not-allowed' : 'pointer' }}>RECALCULATE ↯</button>
          </MobLifecycleCard>
          </div>

          <div data-tour="comm-archive">
          <MobLifecycleCard title="Archive league" status={league?.archived ? 'ARCHIVED' : 'ACTIVE'} tone={league?.archived ? 'var(--mute)' : 'var(--positive)'} when="End of season, or a league that never got off the ground. Reactivate any time — jobs resume from the current round, no catch-up scoring for rounds missed while archived.">
            {league?.archived ? (
              <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Archived · </span>
                {league?.archived_at ? `Since ${new Date(league.archived_at).toLocaleDateString()}. ` : ''}Background jobs are skipped for this league.
              </div>
            ) : (
              <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Note · </span>
                Managers can still view the league while archived — they just won't see new scores or matchdays until you reactivate.
              </div>
            )}
            <ToggleSwitch
              checked={!!league?.archived}
              onChange={mobHandleArchiveToggle}
              disabled={commLoading}
              labelOn="ARCHIVED"
              labelOff="ACTIVE"
            />
          </MobLifecycleCard>
          </div>
        </div>

        {/* Bet management (mobile) */}
        <MobSectionHeader label="Bet management" sub="Create · resolve · history" tone="var(--accent)" />
        <div style={{ padding: '0 14px' }}>
          <BetCreatorPanel
            leagueId={leagueId}
            tournamentId={tournamentId}
            commLoading={commLoading}
            setCommMsg={setCommMsg}
            onCreated={() => { fetchOpenBets(); fetchAllBets(); }}
          />
        </div>
        <ResolvePendingBets
          openBets={openBets}
          resolutionBetsLoading={resolutionBetsLoading}
          setSelectedBetForResolution={setSelectedBetForResolution}
          betResolutionAnswers={betResolutionAnswers}
          toggleBetResolutionAnswer={toggleBetResolutionAnswer}
          setBetResolutionAnswers={setBetResolutionAnswers}
          betSubmissions={betSubmissions}
          answerGrouped={answerGrouped}
          betPickCount={betPickCount}
          fetchBetSubmissions={fetchBetSubmissions}
          resolveBet={resolveBet}
          resolveNoWinner={resolveNoWinner}
          voidBet={voidBet}
          commLoading={commLoading}
          commMsg={commMsg}
          memberCount={memberCount}
        />
        <BettingHistory
          allBets={allBets}
          allBetsLoading={allBetsLoading}
          fetchAllBets={fetchAllBets}
          memberCount={memberCount}
          isMobile
        />

          {/* P2P Challenges config (mobile) */}
          <P2PChallengesConfig leagueId={leagueId} isMobile commLoading={commLoading} />

        {/* H2H Calendar (mobile) — only for Draft + H2H leagues */}
        {league?.h2h_enabled && (
          <>
            <MobSectionHeader label="H2H calendar" sub="Schedule management" tone="var(--gold)" />
            <div style={{ padding: '0 14px' }}>
              <H2HCalendarSection leagueId={leagueId} tournamentId={tournamentId} isMobile />
            </div>
          </>
        )}

        {/* League news (mobile) */}
        <MobSectionHeader label="League news" sub="Post to activity feed" tone="var(--danger)" />
        <NewsPostForm leagueId={leagueId} setCommMsg={setCommMsg} isMobile />

      </div>
    );
  }

  // ── Desktop layout ──────────────────────────────────────────────────────────
  return (
    <div style={{ flex: 1, overflow: 'auto', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      <HelpOverlay topic={helpModal} onClose={() => setHelpModal(null)} />
      <CommMsg msg={commMsg} onDismiss={() => setCommMsg(null)} />

      {/* Zone A — Season stepper */}
      <SeasonStepper
        leagueName={leagueName}
        memberCount={memberCount}
        league={league}
        windowType={windowType}
        onHelp={() => setHelpModal('commissioner')}
      />

      {/* Zone B — Lifecycle ops (moved above bets) */}
      <LifecycleOps
        commissioner={commissioner}
        leagueId={leagueId}
        tournamentId={tournamentId}
        league={league}
        onHelp={() => setHelpModal('lifecycle')}
        draftMembers={draftMembers}
        draftSubmissions={draftSubmissions}
      />

      {/* Zone C — Bet creation */}
      <HubSectionLabel label="Create bet" sub="Football prediction widget" tone="var(--accent)" />
      <div style={{ padding: '14px 22px' }}>
        <BetCreatorPanel
          leagueId={leagueId}
          tournamentId={tournamentId}
          commLoading={commLoading}
          setCommMsg={setCommMsg}
          onCreated={() => { fetchOpenBets(); fetchAllBets(); }}
        />
      </div>

      {/* Zone D — Bet resolution */}
      <ResolvePendingBets
        openBets={openBets}
        resolutionBetsLoading={resolutionBetsLoading}
        setSelectedBetForResolution={setSelectedBetForResolution}
        betResolutionAnswers={betResolutionAnswers}
        toggleBetResolutionAnswer={toggleBetResolutionAnswer}
        setBetResolutionAnswers={setBetResolutionAnswers}
        betSubmissions={betSubmissions}
        answerGrouped={answerGrouped}
        betPickCount={betPickCount}
        fetchBetSubmissions={fetchBetSubmissions}
        resolveBet={resolveBet}
        resolveNoWinner={resolveNoWinner}
        voidBet={voidBet}
        commLoading={commLoading}
        commMsg={commMsg}
        memberCount={memberCount}
      />

      {/* Zone E — Betting history */}
      <BettingHistory
        allBets={allBets}
        allBetsLoading={allBetsLoading}
        fetchAllBets={fetchAllBets}
        memberCount={memberCount}
      />

      {/* P2P Challenges config */}
      <HubSectionLabel label="Bets" sub="Coin entry fee & stake limits" tone="var(--gold)" />
      <P2PChallengesConfig leagueId={leagueId} commLoading={commLoading} />

      {/* League News — breaking news form */}
      <HubSectionLabel label="League news" sub="Post to activity feed" tone="var(--danger)" />
      <NewsPostForm leagueId={leagueId} setCommMsg={setCommMsg} />

    </div>
  );
}
