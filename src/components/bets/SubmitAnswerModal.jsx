// Give or change your answer in a group bet.
import { useState, useEffect } from 'react';
import { HEAD } from './look';
import { betError } from '../../lib/betText';
import { BetSheet, CheckDot, RadioDot, PickerRow } from './parts';

// ── Submit answer drawer ───────────────────────────────────────────────────────
export function SubmitAnswerModal({ bet, onClose, onSubmit, fetchAnswers, userId }) {
  const isMC = bet.answer_mode === 'multiple_choice';
  const [answerText, setAnswerText]   = useState('');
  const [optionIds, setOptionIds]     = useState([]);
  const [submitting, setSubmitting]   = useState(false);
  const [error, setError]             = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await fetchAnswers(bet.id);
      if (cancelled || !data) return;
      const mine = data.find(a => a.user_id === userId);
      if (!mine) return;
      if (mine.answer_text) setAnswerText(mine.answer_text);
      if (mine.option_ids.length) setOptionIds(mine.option_ids);
    })();
    return () => { cancelled = true; };
  }, [bet.id, fetchAnswers, userId]);

  function toggleOption(id) {
    if (bet.allow_multiple_answers) {
      setOptionIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
    } else {
      setOptionIds([id]);
    }
  }

  async function handleSubmit() {
    if (isMC && optionIds.length === 0) { setError('Pick an answer'); return; }
    if (!isMC && !answerText.trim()) { setError('Enter an answer'); return; }
    setSubmitting(true); setError(null);
    try {
      await onSubmit(bet.id, { answerText: isMC ? null : answerText.trim(), optionIds: isMC ? optionIds : null });
      onClose();
    } catch (e) {
      setError(betError(e.message));
      setSubmitting(false);
    }
  }

  return (
    <BetSheet onClose={onClose} maxWidth={480} padBottom={18}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 5 }}>Your Answer</div>
            <div style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--text)', lineHeight: 1.3 }}>{bet.question}</div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 'var(--tap)', height: 'var(--tap)', borderRadius: '50%', border: '1.5px solid var(--rule)', background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', fontSize: 'var(--fs-body-lg)', color: 'var(--text2)', flexShrink: 0 }}
          >×</button>
        </div>

        {isMC ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
            {(bet.options ?? []).map(opt => (
              <PickerRow key={opt.id} selected={optionIds.includes(opt.id)} onClick={() => toggleOption(opt.id)}>
                <span style={{ flex: 1, fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>{opt.label}</span>
                {bet.allow_multiple_answers ? <CheckDot selected={optionIds.includes(opt.id)} /> : <RadioDot selected={optionIds.includes(opt.id)} />}
              </PickerRow>
            ))}
          </div>
        ) : (
          <textarea
            value={answerText} onChange={e => setAnswerText(e.target.value)}
            placeholder="Your answer…" rows={3}
            className="ffl-input" style={{ marginBottom: 14 }}
          />
        )}

        {error && <div style={{ fontSize: 'var(--fs-label)', color: 'var(--neg)', marginBottom: 12 }}>{error}</div>}

        <button
          onClick={handleSubmit} disabled={submitting}
          style={{
            width: '100%', padding: '12px', borderRadius: 'var(--radius)', border: 'none', cursor: submitting ? 'not-allowed' : 'pointer',
            background: 'var(--gold-text)', color: 'var(--on-accent)',
            fontSize: 'var(--fs-label)', fontWeight: 600,
            opacity: submitting ? 0.7 : 1,
          }}
        >
          {submitting ? 'Submitting…' : 'Submit Answer'}
        </button>
    </BetSheet>
  );
}
