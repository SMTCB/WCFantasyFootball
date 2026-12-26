// All league bets so far, with who picked what.
import { useState, useEffect } from 'react';
import { formatBetReward } from '../../../lib/betRewards';
import { Glyph } from '../../UiIcons';
import { MONO, DISPLAY, BODY, mgrHue, mgrMono, ghostBtn, fmtKickoff } from './look';
import { HubSectionLabel, MgrTag } from './parts';

// Betting History — all bets (admin read-only, below CREATE / RESOLVE)
const BH_STATUS = {
  open:      { label: 'OPEN',     tone: 'var(--accent)',     bg: 'rgba(0,180,216,.08)'  },
  closed:    { label: 'PENDING',  tone: 'var(--gold)',     bg: 'rgba(224,168,0,.08)'  },
  resolved:  { label: 'RESOLVED', tone: 'var(--positive)', bg: 'rgba(34,197,94,.08)'  },
  cancelled: { label: 'VOIDED',   tone: 'var(--danger)',   bg: 'rgba(239,68,68,.08)'  },
};

export function BettingHistory({ allBets, allBetsLoading, fetchAllBets, memberCount = 0, isMobile = false }) {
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
