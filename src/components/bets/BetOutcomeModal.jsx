// The result of a group bet: the person who asked gives it, or the Clubhouse owner decides.
import { LoadingRows } from '../Skeleton';
import { useState, useEffect } from 'react';
import { Icon } from '../UiIcons';
import { HEAD } from './look';
import { betError } from '../../lib/betText';
import { BetSheet, CheckDot, MemberAvatar, RadioDot, PickerRow } from './parts';

// ── Declare / Arbitrate outcome drawer (shared body, two entry points) ────────
export function BetOutcomeModal({ bet, mode, onClose, onSubmit, fetchParticipants, fetchAnswers }) {
  const isMC = bet.answer_mode === 'multiple_choice';
  const isArbitrate = mode === 'arbitrate';
  const [participants, setParticipants] = useState([]);
  const [answersById, setAnswersById]   = useState({});
  const [loadingDetail, setLoadingDetail] = useState(!isMC);
  const [selectedOptionIds, setSelectedOptionIds] = useState([]);
  const [selectedUserIds, setSelectedUserIds]     = useState([]);
  const [submitting, setSubmitting]     = useState(false);
  const [error, setError]               = useState(null);

  useEffect(() => {
    if (isMC) return;
    let cancelled = false;
    (async () => {
      const [{ data: parts }, { data: answers }] = await Promise.all([
        fetchParticipants(bet.id),
        fetchAnswers(bet.id),
      ]);
      if (cancelled) return;
      setParticipants(parts ?? []);
      const map = {};
      (answers ?? []).forEach(a => { map[a.user_id] = a.answer_text; });
      setAnswersById(map);
      setLoadingDetail(false);
    })();
    return () => { cancelled = true; };
  }, [bet.id, isMC, fetchParticipants, fetchAnswers]);

  function toggleOption(id) {
    if (bet.allow_multiple_answers) {
      setSelectedOptionIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
    } else {
      setSelectedOptionIds([id]);
    }
  }
  function toggleUser(id) {
    setSelectedUserIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  }

  async function handleSubmit() {
    if (isMC && selectedOptionIds.length === 0) { setError('Select the winning option(s)'); return; }
    if (!isMC && selectedUserIds.length === 0) { setError('Select the winner(s)'); return; }
    setSubmitting(true); setError(null);
    try {
      await onSubmit(bet.id, {
        winningOptionIds: isMC ? selectedOptionIds : null,
        winningUserIds: isMC ? null : selectedUserIds,
      });
      onClose();
    } catch (e) {
      setError(betError(e.message));
      setSubmitting(false);
    }
  }

  const eyebrow = isArbitrate ? <><Icon name="scales" /> Owner Arbitration</> : 'Declare Outcome';
  const eyebrowColor = isArbitrate ? 'var(--purple)' : 'var(--mute)';

  return (
    <BetSheet onClose={onClose} maxWidth={500} padBottom={18}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 'var(--fs-label)', color: eyebrowColor, marginBottom: 5 }}>{eyebrow}</div>
            <div style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--text)', lineHeight: 1.3 }}>{bet.question}</div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 'var(--tap)', height: 'var(--tap)', borderRadius: '50%', border: '1.5px solid var(--rule)', background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', fontSize: 'var(--fs-body-lg)', color: 'var(--text2)', flexShrink: 0 }}
          >×</button>
        </div>

        <div style={{
          background: isArbitrate ? 'rgba(140,73,201,.09)' : 'var(--gbg)',
          border: `1px solid ${isArbitrate ? 'rgba(140,73,201,.32)' : 'rgba(184,114,14,.18)'}`,
          borderRadius: 'var(--radius)', padding: '10px 12px', fontSize: 'var(--fs-label)',
          color: isArbitrate ? 'var(--purple)' : 'var(--gold)', lineHeight: 1.5, marginBottom: 14,
        }}>
          {isArbitrate
            ? 'This pays out immediately and cannot be undone.'
            : 'Participants have 24 hours to object to this outcome.'}
        </div>

        {isMC ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
            {(bet.options ?? []).map(opt => (
              <PickerRow key={opt.id} selected={selectedOptionIds.includes(opt.id)} onClick={() => toggleOption(opt.id)}>
                <span style={{ flex: 1, fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>{opt.label}</span>
                {bet.allow_multiple_answers ? <CheckDot selected={selectedOptionIds.includes(opt.id)} /> : <RadioDot selected={selectedOptionIds.includes(opt.id)} />}
              </PickerRow>
            ))}
          </div>
        ) : loadingDetail ? (
          <LoadingRows rows={3} />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14, maxHeight: 260, overflowY: 'auto' }}>
            {participants.map((p, i) => (
              <PickerRow key={p.user_id} selected={selectedUserIds.includes(p.user_id)} onClick={() => toggleUser(p.user_id)}>
                <MemberAvatar username={p.username} index={i} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>{p.username ?? 'Member'}</div>
                  {answersById[p.user_id] && (
                    <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>&ldquo;{answersById[p.user_id]}&rdquo;</div>
                  )}
                </div>
                <CheckDot selected={selectedUserIds.includes(p.user_id)} />
              </PickerRow>
            ))}
          </div>
        )}

        {error && <div style={{ fontSize: 'var(--fs-label)', color: 'var(--neg)', marginBottom: 12 }}>{error}</div>}

        <button
          onClick={handleSubmit} disabled={submitting}
          style={{
            width: '100%', padding: '12px', borderRadius: 'var(--radius)', border: 'none', cursor: submitting ? 'not-allowed' : 'pointer',
            background: isArbitrate ? 'var(--purple)' : 'var(--gold)', color: 'var(--on-accent)',
            fontSize: 'var(--fs-label)', fontWeight: 600,
            opacity: submitting ? 0.7 : 1,
          }}
        >
          {submitting ? 'Submitting…' : isArbitrate ? 'Arbitrate & Pay Out' : 'Declare Outcome'}
        </button>
    </BetSheet>
  );
}

export function DeclareOutcomeModal(props) {
  return <BetOutcomeModal {...props} mode="declare" />;
}

export function ArbitrateOutcomeModal(props) {
  return <BetOutcomeModal {...props} mode="arbitrate" />;
}
