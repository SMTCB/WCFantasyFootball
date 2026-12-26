// League bets waiting for a result: settle them, or call them off.
import { useState } from 'react';
import useConfirmDialog from '../../../hooks/useConfirmDialog';
import { Glyph } from '../../UiIcons';
import { MONO, DISPLAY, BODY, mgrHue, mgrMono, btnBase, ghostBtn } from './look';
import { HubSectionLabel, MgrTag, WizField } from './parts';

// Resolve pending bets (Zone B right)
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

export function ResolvePendingBets({ openBets, resolutionBetsLoading, setSelectedBetForResolution, betResolutionAnswers, toggleBetResolutionAnswer, setBetResolutionAnswers, betSubmissions, answerGrouped, betPickCount = 0, fetchBetSubmissions, resolveBet, resolveNoWinner, voidBet, commLoading, commMsg, memberCount = 0 }) {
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
