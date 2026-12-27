// Ask a question with coins on it, to one person, some, or the whole Clubhouse.
import { useState } from 'react';
import { Icon } from '../UiIcons';
import { toLocalInput } from '../../lib/wishlistDraft';
import { HEAD, BET_TEMPLATES } from './look';
import { betError } from '../../lib/betText';
import { BetSheet, CheckDot, MemberAvatar, RadioDot, PickerRow, Chip } from './parts';

export function CreateGroupBetModal({
  onClose, onCreate, wallet, circleId, circleName, members, onBack, currentUserId,
  initialTargetMode, initialQuestion, initialAnswerMode, initialStakeCoins, initialTargetIds,
}) {
  const hasMembers = (members ?? []).length > 1;

  const [question, setQuestion]           = useState(initialQuestion ?? '');
  const [answerMode, setAnswerMode]       = useState(initialAnswerMode ?? 'freeform_text');
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [options, setOptions]             = useState(['', '']);
  const [targetMode, setTargetMode]       = useState(() => {
    if (initialTargetMode) return initialTargetMode;
    if (!hasMembers) return 'whole_clubhouse';
    try {
      const saved = localStorage.getItem(`bet_target_pref:${circleId}:${currentUserId}`);
      if (saved === 'one_person' || saved === 'selected_users' || saved === 'whole_clubhouse') return saved;
    } catch { /* localStorage unavailable — fall through to default */ }
    return 'whole_clubhouse';
  });
  const [targetIds, setTargetIds]         = useState(initialTargetIds ?? []);
  const [stakeCoins, setStakeCoins]       = useState(initialStakeCoins ?? 100);
  const [startsAt, setStartsAt]           = useState(() => toLocalInput(Date.now() + 5 * 60000));
  const [noEnd, setNoEnd]                 = useState(false);
  const [endsAt, setEndsAt]               = useState(() => toLocalInput(Date.now() + 24 * 60 * 60000));
  const [submitting, setSubmitting]       = useState(false);
  const [error, setError]                 = useState(null);
  // The quick sentence covers who/how much/what; everything else hides until asked for.
  const [showMore, setShowMore]           = useState(
    () => (initialTargetMode && initialTargetMode !== 'whole_clubhouse') || initialAnswerMode === 'multiple_choice',
  );

  const isMC = answerMode === 'multiple_choice';
  const balance = wallet?.balance; // unknown while it cannot be read; the server checks too
  const overBudget = balance != null && stakeCoins > balance;

  function updateOption(i, val) {
    setOptions(opts => opts.map((o, idx) => idx === i ? val : o));
  }
  function addOption() {
    setOptions(opts => opts.length < 8 ? [...opts, ''] : opts);
  }
  function removeOption(i) {
    setOptions(opts => opts.length > 2 ? opts.filter((_, idx) => idx !== i) : opts);
  }
  function toggleTarget(userId) {
    if (targetMode === 'one_person') { setTargetIds([userId]); return; }
    setTargetIds(ids => ids.includes(userId) ? ids.filter(id => id !== userId) : [...ids, userId]);
  }

  async function handleSubmit() {
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion) { setError('Describe what you’re betting on'); return; }
    if (trimmedQuestion.length > 140) { setError('Question is too long'); return; }
    const cleanOptions = options.map(o => o.trim()).filter(Boolean);
    if (isMC && (cleanOptions.length < 2 || cleanOptions.length > 8)) {
      setError('Multiple choice bets need 2–8 options'); return;
    }
    if (targetMode === 'one_person' && targetIds.length < 1) {
      setError('Pick who you’re betting'); return;
    }
    if (targetMode === 'selected_users' && (targetIds.length < 1 || targetIds.length > 50)) {
      setError('Pick between 1 and 50 members'); return;
    }
    if (stakeCoins < 10 || stakeCoins > 500) { setError('Stake must be between 10 and 500 coins'); return; }
    if (overBudget) { setError('Not enough coins'); return; }
    if (!startsAt) { setError('Pick a start time'); return; }
    const startsIso = new Date(startsAt).toISOString();
    const endsIso = noEnd || !endsAt ? null : new Date(endsAt).toISOString();
    if (endsIso && endsIso <= startsIso) { setError('End time must be after the start time'); return; }

    setSubmitting(true); setError(null);
    try {
      await onCreate({
        circleId,
        question: trimmedQuestion,
        answerMode,
        allowMultipleAnswers: isMC ? allowMultiple : false,
        targetMode: targetMode === 'one_person' ? 'selected_users' : targetMode,
        targetUserIds: (targetMode === 'selected_users' || targetMode === 'one_person') ? targetIds : null,
        options: isMC ? cleanOptions : null,
        stakeCoins,
        startsAt: startsIso,
        endsAt: endsIso,
      });
      try { localStorage.setItem(`bet_target_pref:${circleId}:${currentUserId}`, targetMode); } catch { /* non-fatal */ }
      onClose();
    } catch (e) {
      setError(betError(e.message));
    }
    setSubmitting(false);
  }

  return (
    <BetSheet onClose={onClose} maxWidth={520} padBottom={18}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 18 }}>
          <div>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 5 }}>New Bet</div>
            <div style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--text)' }}>{circleName ?? 'Clubhouse'}</div>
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

          <>
            {!hasMembers && (
              <p style={{ margin: '0 0 12px', fontSize: 'var(--fs-body)', color: 'var(--text2)', lineHeight: 1.5 }}>
                It is just you in {circleName ?? 'this Clubhouse'} so far. Make the bet, then share its link: whoever takes it joins you here.
              </p>
            )}
            {/* Templates — one-tap chips pre-filling question + stake */}
            {!initialQuestion && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                {BET_TEMPLATES.map(t => (
                  <Chip
                    key={t.label} selected={question === t.question}
                    onClick={() => { setQuestion(t.question); setStakeCoins(t.stakeCoins); }}
                  >{t.label}</Chip>
                ))}
              </div>
            )}

            {/* Quick bet: one sentence — who, how much, what */}
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10, fontSize: 'var(--fs-body-lg)', color: 'var(--text)' }}>
              <span>I bet</span>
              <button
                type="button" onClick={() => setShowMore(true)}
                aria-label="Change who this bet is with"
                style={{ minHeight: 'var(--tap)', padding: '0 12px', borderRadius: 'var(--radius)', border: '1px solid var(--accent)', background: 'var(--abg)', color: 'var(--accent)', fontWeight: 700, fontSize: 'var(--fs-body)', cursor: 'pointer' }}
              >{targetMode === 'whole_clubhouse' ? 'everyone' : targetMode === 'one_person' ? 'one person' : 'chosen people'}</button>
              <input
                type="number" inputMode="numeric" min={10} max={500} value={stakeCoins}
                aria-label="Stake in coins"
                onChange={e => setStakeCoins(Math.max(0, parseInt(e.target.value) || 0))}
                className="ffl-input" style={{ width: 84, border: `1px solid ${overBudget ? 'var(--neg)' : 'var(--gold)'}`, color: overBudget ? 'var(--neg)' : 'var(--gold)', fontWeight: 700, textAlign: 'center' }}
              />
              <span>coins that</span>
            </div>
            <label style={{ display: 'block', marginBottom: 14 }}>
              <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>
                What happens? (<span style={{ color: question.length > 140 ? 'var(--neg)' : 'var(--mute)' }}>{140 - question.length}</span> chars left, balance <span style={{ color: 'var(--gold-text)' }}>{balance?.toLocaleString() ?? '—'}</span> coins)
              </span>
              <textarea
                maxLength={140} value={question} onChange={e => setQuestion(e.target.value)}
                placeholder="Benfica beat Porto"
                rows={2}
                className="ffl-input"
              />
            </label>

            <button
              type="button" onClick={() => setShowMore(v => !v)} aria-expanded={showMore}
              style={{ minHeight: 'var(--tap)', padding: 0, marginBottom: 12, background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 'var(--fs-label)', fontWeight: 600, color: 'var(--accent)' }}
            >{showMore ? 'Fewer options −' : 'More options +'}</button>

            {showMore && (<>
            {/* Answer mode */}
            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>Answer type</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setAnswerMode('freeform_text')}
                  style={{
                    flex: 1, textAlign: 'left', padding: '10px 12px', borderRadius: 8, cursor: 'pointer',
                    background: !isMC ? 'var(--abg)' : 'var(--elev)',
                    border: `2px solid ${!isMC ? 'var(--accent)' : 'var(--rule)'}`,
                  }}
                >
                  <div style={{ fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--text)', marginBottom: 2 }}><Icon name="chat" /> Freeform</div>
                  <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Type any answer</div>
                </button>
                <button
                  onClick={() => setAnswerMode('multiple_choice')}
                  style={{
                    flex: 1, textAlign: 'left', padding: '10px 12px', borderRadius: 8, cursor: 'pointer',
                    background: isMC ? 'var(--gbg)' : 'var(--elev)',
                    border: `2px solid ${isMC ? 'var(--gold)' : 'var(--rule)'}`,
                  }}
                >
                  <div style={{ fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--text)', marginBottom: 2 }}><Icon name="list" /> Multi Choice</div>
                  <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Pick from a list</div>
                </button>
              </div>
            </div>

            {isMC && (
              <div style={{ marginBottom: 14 }}>
                <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>Options (2–8)</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                  {options.map((opt, i) => (
                    <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input
                        value={opt} onChange={e => updateOption(i, e.target.value)}
                        placeholder={`Option ${i + 1}`}
                        className="ffl-input" style={{ flex: 1 }}
                      />
                      {options.length > 2 && (
                        <button
                          onClick={() => removeOption(i)}
                          style={{ width: 'var(--tap)', height: 'var(--tap)', borderRadius: 'var(--radius)', border: '1px solid var(--rule)', background: 'transparent', cursor: 'pointer', color: 'var(--mute)', flexShrink: 0 }}
                        >×</button>
                      )}
                    </div>
                  ))}
                </div>
                {options.length < 8 && (
                  <button
                    onClick={addOption}
                    style={{ padding: '7px 12px', borderRadius: 'var(--radius)', border: '1px dashed var(--rule)', background: 'transparent', cursor: 'pointer', fontSize: 'var(--fs-label)', color: 'var(--mute)' }}
                  >+ Add option</button>
                )}
                <label role="checkbox" aria-checked={allowMultiple} tabIndex={0} onClick={() => setAllowMultiple(v => !v)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAllowMultiple(v => !v); } }} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, cursor: 'pointer' }}>
                  <CheckDot selected={allowMultiple} />
                  <span
                    style={{ fontSize: 'var(--fs-body)', color: 'var(--text2)' }}
                  >Allow participants to pick multiple answers</span>
                </label>
              </div>
            )}

            {/* Target mode */}
            {hasMembers && (
            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>Who can join</span>
              <div style={{ display: 'flex', gap: 8, marginBottom: targetMode !== 'whole_clubhouse' ? 10 : 0 }}>
                <button
                  onClick={() => { setTargetMode('one_person'); setTargetIds(ids => ids.slice(0, 1)); }}
                  style={{
                    flex: 1, padding: '9px 8px', borderRadius: 8, cursor: 'pointer',
                    background: targetMode === 'one_person' ? 'var(--gbg)' : 'var(--elev)',
                    border: `2px solid ${targetMode === 'one_person' ? 'var(--gold)' : 'var(--rule)'}`,
                    fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--text)',
                  }}
                >One Person</button>
                <button
                  onClick={() => setTargetMode('selected_users')}
                  style={{
                    flex: 1, padding: '9px 8px', borderRadius: 8, cursor: 'pointer',
                    background: targetMode === 'selected_users' ? 'var(--gbg)' : 'var(--elev)',
                    border: `2px solid ${targetMode === 'selected_users' ? 'var(--gold)' : 'var(--rule)'}`,
                    fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--text)',
                  }}
                >Select Members</button>
                <button
                  onClick={() => setTargetMode('whole_clubhouse')}
                  style={{
                    flex: 1, padding: '9px 8px', borderRadius: 8, cursor: 'pointer',
                    background: targetMode === 'whole_clubhouse' ? 'var(--gbg)' : 'var(--elev)',
                    border: `2px solid ${targetMode === 'whole_clubhouse' ? 'var(--gold)' : 'var(--rule)'}`,
                    fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--text)',
                  }}
                >Whole Clubhouse</button>
              </div>
              {(targetMode === 'selected_users' || targetMode === 'one_person') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(members ?? []).map((m, i) => (
                    <PickerRow key={m.user_id} selected={targetIds.includes(m.user_id)} onClick={() => toggleTarget(m.user_id)}>
                      <MemberAvatar username={m.username} index={i} />
                      <span style={{ flex: 1, fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>{m.username}</span>
                      {targetMode === 'one_person' ? <RadioDot selected={targetIds.includes(m.user_id)} /> : <CheckDot selected={targetIds.includes(m.user_id)} />}
                    </PickerRow>
                  ))}
                </div>
              )}
            </div>
            )}

            {/* Stake */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 6 }}>
                Stake per person (balance: <span style={{ color: 'var(--gold-text)' }}>{balance?.toLocaleString() ?? '—'} coins</span>)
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
                type="number" min={10} max={500} value={stakeCoins}
                onChange={e => setStakeCoins(Math.max(10, parseInt(e.target.value) || 0))}
                className="ffl-input" aria-invalid={overBudget || undefined} style={{ color: overBudget ? 'var(--neg)' : undefined }}
              />
            </div>

            {/* Timing */}
            <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
              <label style={{ flex: 1, display: 'block' }}>
                <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>Starts</span>
                <input
                  type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)}
                  className="ffl-input ffl-input--sm"
                />
              </label>
              <label style={{ flex: 1, display: 'block' }}>
                <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', display: 'block', marginBottom: 6 }}>Ends</span>
                <input
                  type="datetime-local" value={endsAt} disabled={noEnd} onChange={e => setEndsAt(e.target.value)}
                  className="ffl-input ffl-input--sm" style={{ color: noEnd ? 'var(--mute)' : 'var(--text)', opacity: noEnd ? 0.5 : 1 }}
                />
              </label>
            </div>
            <label role="checkbox" aria-checked={noEnd} tabIndex={0} onClick={() => setNoEnd(v => !v)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setNoEnd(v => !v); } }} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, marginTop: -8, cursor: 'pointer' }}>
              <CheckDot selected={noEnd} />
              <span style={{ fontSize: 'var(--fs-body)', color: 'var(--text2)' }}>No fixed end time</span>
            </label>

            </>)}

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
              {submitting ? 'Creating…' : <><Icon name="swords" /> Create bet</>}
            </button>
          </>
    </BetSheet>
  );
}
