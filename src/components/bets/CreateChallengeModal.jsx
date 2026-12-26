// A duel: on round points or on anything else.
import { LoadingRows } from '../Skeleton';
import { useState } from 'react';
import { Icon } from '../UiIcons';
import { HEAD, gwLabel } from './look';
import { BetSheet, MemberAvatar, RadioDot, PickerRow, Chip } from './parts';
import { useGameweekOptions } from './useGameweekOptions';

// ── Create challenge drawer (slide-in via createPortal) ───────────────────────
export function CreateChallengeModal({
  onClose, onCreate, wallet, circleId, circleName, currentUserId, members, footballLeagues, forcedBetType, onBack,
  initialOpponentId, initialStakeCoins, initialQuestion,
}) {
  const opponents = (members ?? []).filter(m => m.user_id !== currentUserId);
  const hasOpponents    = opponents.length > 0;
  const hasCompetitions = (footballLeagues ?? []).length > 0;
  const blocked = !circleId || !hasOpponents;

  const [betType, setBetType]       = useState(forcedBetType ?? (hasCompetitions ? 'gw_total' : 'freeform'));
  const [opponentId, setOpponentId] = useState(initialOpponentId ?? null);
  const [isOpenChallenge, setIsOpenChallenge] = useState(false);
  const [leagueId, setLeagueId]     = useState(null);
  const [gw, setGw]                 = useState(null); // 'current' | 'next'
  const [question, setQuestion]     = useState(initialQuestion ?? '');
  const [stakeCoins, setStakeCoins] = useState(initialStakeCoins ?? 100);
  const [message, setMessage]       = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState(null);
  const [showInfo, setShowInfo]     = useState(false);

  const isFreeform = betType === 'freeform';
  const { current, next, loading: gwLoading } = useGameweekOptions(isFreeform ? null : leagueId);
  const matchdayId = gw === 'current' ? current?.matchday_id : gw === 'next' ? next?.matchday_id : null;

  const balance    = wallet?.balance ?? 0;
  const prizePool  = Math.floor(stakeCoins * 2 * 0.95);
  const netWin     = Math.max(0, prizePool - stakeCoins);
  const overBudget = stakeCoins > balance;

  async function handleSubmit() {
    if (!opponentId && !isOpenChallenge) { setError('Pick an opponent'); return; }
    if (isFreeform) {
      if (!question.trim()) { setError('Describe what you’re betting on'); return; }
      if (question.trim().length > 140) { setError('Question is too long'); return; }
    } else {
      if (!leagueId)   { setError('Pick a competition'); return; }
      if (!matchdayId) { setError('Pick a gameweek'); return; }
    }
    if (stakeCoins < 10) { setError('Minimum stake is 10 coins'); return; }
    if (overBudget)  { setError('Insufficient balance'); return; }
    setSubmitting(true); setError(null);
    try {
      await onCreate({
        circleId, betType, opponentId: isOpenChallenge ? null : opponentId, stakeCoins, message: message || null,
        leagueId: isFreeform ? null : leagueId,
        matchdayId: isFreeform ? null : matchdayId,
        question: isFreeform ? question.trim() : null,
      });
      onClose();
    } catch (e) {
      const friendly = {
        DAILY_STAKE_CAP_EXCEEDED:   'Daily stake limit reached (1,000 coins / 24h)',
        DAILY_LIMIT_REACHED:        'Daily bet limit reached for this league',
        DUPLICATE_CHALLENGE:        'A bet already exists between you two for this GW',
        NOT_CIRCLE_MEMBER:          'You are not a member of this Clubhouse',
        OPPONENT_NOT_CIRCLE_MEMBER: 'That member has left this Clubhouse',
        LEAGUE_NOT_IN_CIRCLE:       'That competition is not linked to this Clubhouse',
        NOT_LEAGUE_MEMBER:          'You are not a member of that league',
        OPPONENT_NOT_MEMBER:        'That member is not in that league',
        INSUFFICIENT_BALANCE:       'Insufficient coins',
        BET_TYPE_NOT_SUPPORTED:     'That bet type is not available yet',
        QUESTION_REQUIRED:          'Describe what you’re betting on',
        QUESTION_TOO_LONG:          'Question is too long (140 chars max)',
      }[e.message] ?? e.message;
      setError(friendly);
    }
    setSubmitting(false);
  }

  return (
    <BetSheet onClose={onClose} maxWidth={520} padBottom={18}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 5 }}>New Bet</div>
              <div style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--text)' }}>{isFreeform ? 'Send a Freeform Bet' : 'Send a GW Total Bet'}</div>
            </div>
            <button
              onClick={() => setShowInfo(v => !v)}
              aria-label="How bets work"
              title="How bets work"
              style={{
                width: 22, height: 22, borderRadius: '50%', flexShrink: 0, marginTop: 2,
                border: `1.5px solid ${showInfo ? 'var(--gold)' : 'var(--rule)'}`,
                background: showInfo ? 'var(--gbg)' : 'transparent', cursor: 'pointer',
                display: 'grid', placeItems: 'center',
                fontSize: 'var(--fs-label)', fontWeight: 700,
                color: showInfo ? 'var(--gold)' : 'var(--mute)',
              }}
            >i</button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            {onBack && (
              <button
                onClick={onBack}
                aria-label="Back"
                style={{ width: 'var(--tap)', height: 'var(--tap)', borderRadius: '50%', border: '1.5px solid var(--rule)', background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', fontSize: 'var(--fs-body-lg)', color: 'var(--text2)' }}
              >‹</button>
            )}
            <button
              onClick={onClose}
              style={{ width: 'var(--tap)', height: 'var(--tap)', borderRadius: '50%', border: '1.5px solid var(--rule)', background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', fontSize: 'var(--fs-body-lg)', color: 'var(--text2)' }}
            >×</button>
          </div>
        </div>

        {showInfo && (
          <div style={{ marginBottom: 16, padding: '12px 14px', borderRadius: 8, background: 'var(--elev)', border: '1px solid var(--rule)', fontSize: 'var(--fs-body)', color: 'var(--text2)', lineHeight: 1.55 }}>
            <div style={{ marginBottom: 6 }}><strong style={{ color: 'var(--text)' }}>Football GW</strong> — football only: bet against another manager on who scores more fantasy football points in a gameweek. Resolves automatically once the gameweek closes. Only shown when this Clubhouse has a linked football competition.</div>
            <div style={{ marginBottom: 6 }}><strong style={{ color: 'var(--text)' }}>Freeform</strong> — bet on anything, settled by agreement. After the event, either side declares a winner (or a push); the other confirms. If you disagree, either side can dispute and the Clubhouse owner arbitrates.</div>
            <div>Your stake goes on the table when you send the bet and is only released once the bet resolves. The winner gets both stakes minus a 5% rake.</div>
          </div>
        )}

        {blocked ? (
          <div style={{ padding: '30px 6px 12px', textAlign: 'center' }}>
            {!circleId ? (
              <>
                <div style={{ ...HEAD, fontSize: 'var(--fs-body-lg)', color: 'var(--text)', marginBottom: 8 }}>No Clubhouse selected</div>
                <div style={{ fontSize: 'var(--fs-body)', color: 'var(--text2)', lineHeight: 1.5 }}>Join or create a Clubhouse before starting a bet.</div>
              </>
            ) : (
              <>
                <div style={{ ...HEAD, fontSize: 'var(--fs-body-lg)', color: 'var(--text)', marginBottom: 8 }}>Nobody to bet with yet</div>
                <div style={{ fontSize: 'var(--fs-body)', color: 'var(--text2)', lineHeight: 1.5 }}>
                  Invite more managers to {circleName ?? 'this Clubhouse'} before you can send a challenge.
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            {/* Bet-type picker — only shown when this Clubhouse has a linked football
                competition; otherwise Football GW isn't a real option, so skip the
                picker entirely rather than showing a disabled/dead choice. Also hidden
                when forcedBetType is set — the unified New Bet flow already chose the
                type in its own first step. */}
            {!forcedBetType && hasCompetitions && (
              <div style={{ marginBottom: 14 }}>
                <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>Bet Type</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => setBetType('gw_total')}
                    style={{
                      flex: 1, textAlign: 'left', padding: '10px 12px', borderRadius: 8, cursor: 'pointer',
                      background: betType === 'gw_total' ? 'var(--gbg)' : 'var(--elev)',
                      border: `2px solid ${betType === 'gw_total' ? 'var(--gold)' : 'var(--rule)'}`,
                    }}
                  >
                    <div style={{ fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--text)', marginBottom: 2 }}>⚽ Football GW</div>
                    <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Auto-resolved GW total</div>
                  </button>
                  <button
                    onClick={() => setBetType('freeform')}
                    style={{
                      flex: 1, textAlign: 'left', padding: '10px 12px', borderRadius: 8, cursor: 'pointer',
                      background: isFreeform ? 'var(--abg)' : 'var(--elev)',
                      border: `2px solid ${isFreeform ? 'var(--accent)' : 'var(--rule)'}`,
                    }}
                  >
                    <div style={{ fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--text)', marginBottom: 2 }}><Icon name="chat" /> Freeform</div>
                    <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Settle by agreement</div>
                  </button>
                </div>
              </div>
            )}

            {/* Opponent picker */}
            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>Opponent</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                <PickerRow selected={isOpenChallenge} onClick={() => { setIsOpenChallenge(true); setOpponentId(null); }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                    background: 'var(--elev)', border: '1.5px dashed var(--rule)',
                    display: 'grid', placeItems: 'center', fontSize: 14,
                  }}><Icon name="megaphone" /></div>
                  <span style={{ flex: 1, fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>Open — first to accept</span>
                  <RadioDot selected={isOpenChallenge} />
                </PickerRow>
                {opponents.map((m, i) => (
                  <PickerRow key={m.user_id} selected={!isOpenChallenge && opponentId === m.user_id} onClick={() => { setOpponentId(m.user_id); setIsOpenChallenge(false); }}>
                    <MemberAvatar username={m.username} index={i} />
                    <span style={{ flex: 1, fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>{m.username}</span>
                    <RadioDot selected={!isOpenChallenge && opponentId === m.user_id} />
                  </PickerRow>
                ))}
              </div>
            </div>

            {isFreeform ? (
              /* Question field */
              <label style={{ display: 'block', marginBottom: 14 }}>
                <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>
                  What are you betting on? (<span style={{ color: question.length > 140 ? 'var(--neg)' : 'var(--mute)' }}>{140 - question.length}</span> chars)
                </span>
                <textarea
                  maxLength={140} value={question} onChange={e => setQuestion(e.target.value)}
                  placeholder="Will it rain at kickoff for Saturday's derby?"
                  rows={2}
                  className="ffl-input"
                />
              </label>
            ) : (
              <>
                {/* Competition picker */}
                <div style={{ marginBottom: 14 }}>
                  <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>League</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {footballLeagues.map(l => (
                      <Chip key={l.id} selected={leagueId === l.id} onClick={() => { setLeagueId(l.id); setGw(null); }}>{l.name}</Chip>
                    ))}
                  </div>
                </div>

                {/* Gameweek picker */}
                {leagueId && (
                  <div style={{ marginBottom: 14 }}>
                    <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>Gameweek</span>
                    {gwLoading ? (
                      <LoadingRows rows={3} />
                    ) : !current && !next ? (
                      <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>No upcoming gameweeks found.</div>
                    ) : (
                      <div style={{ display: 'flex', gap: 8 }}>
                        {current && <Chip selected={gw === 'current'} onClick={() => setGw('current')}>Current · {gwLabel(current.matchday_id)}</Chip>}
                        {next    && <Chip selected={gw === 'next'}    onClick={() => setGw('next')}>Next · {gwLabel(next.matchday_id)}</Chip>}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Stake */}
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 6 }}>
                Stake (balance: <span style={{ color: 'var(--gold-text)' }}>{balance.toLocaleString()} coins</span>)
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                {[50, 100, 250, 500].map(v => (
                  <button key={v} onClick={() => setStakeCoins(v)} style={{
                    flex: 1, padding: '8px 4px', borderRadius: 'var(--radius)', cursor: 'pointer',
                    background: stakeCoins === v ? 'var(--gold)' : 'var(--elev)',
                    border: `1px solid ${stakeCoins === v ? 'var(--gold)' : 'var(--rule)'}`,
                    color: stakeCoins === v ? 'var(--on-accent)' : 'var(--text)',
                    fontSize: 'var(--fs-label)', fontWeight: 700,
                  }}>{v}</button>
                ))}
              </div>
              <input
                type="number" min={10} max={balance} value={stakeCoins}
                onChange={e => setStakeCoins(Math.max(10, parseInt(e.target.value) || 0))}
                className="ffl-input" aria-invalid={overBudget || undefined} style={{ color: overBudget ? 'var(--neg)' : undefined }}
              />
              <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 5 }}>
                Net win if you win: <span style={{ color: 'var(--pos)' }}>{netWin.toLocaleString()} coins</span> after 5% rake
              </div>
            </div>

            {/* Message */}
            <label style={{ display: 'block', marginBottom: 16 }}>
              <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>
                Message (optional · {140 - message.length} chars)
              </span>
              <input
                maxLength={140} value={message} onChange={e => setMessage(e.target.value)}
                placeholder="trash talk here…"
                className="ffl-input"
              />
            </label>

            {error && <div style={{ fontSize: 'var(--fs-label)', color: 'var(--neg)', marginBottom: 12 }}>{error}</div>}

            <button
              onClick={handleSubmit} disabled={submitting || overBudget}
              style={{
                width: '100%', padding: '12px', borderRadius: 'var(--radius)', border: 'none', cursor: (submitting || overBudget) ? 'not-allowed' : 'pointer',
                background: overBudget ? 'var(--elev)' : 'var(--gold)', color: overBudget ? 'var(--mute)' : 'var(--on-accent)',
                fontSize: 'var(--fs-label)', fontWeight: 600,
                opacity: submitting ? 0.7 : 1,
              }}
            >
              {submitting ? 'Sending…' : isOpenChallenge ? <><Icon name="megaphone" /> Post open bet</> : <><Icon name="swords" /> Send bet</>}
            </button>
          </>
        )}
    </BetSheet>
  );
}
