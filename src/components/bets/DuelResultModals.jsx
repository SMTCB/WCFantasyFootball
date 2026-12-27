// The result of a duel: one of the two gives it, or the Clubhouse owner decides.
import { useState } from 'react';
import { Icon } from '../UiIcons';
import { HEAD } from './look';
import { betError } from '../../lib/betText';
import { BetSheet, RadioDot, PickerRow } from './parts';

// ── Declare Result drawer (S09) ────────────────────────────────────────────────
export function DeclareResultModal({ challenge, userId, onClose, onSubmit }) {
  const oppName = challenge.challenger_id === userId ? challenge.opponent_username : challenge.challenger_username;
  const [pick, setPick]           = useState(null); // 'me' | 'opponent' | 'push'
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]         = useState(null);

  async function handleSubmit() {
    if (!pick) { setError('Choose an outcome'); return; }
    const winnerId = pick === 'me' ? userId : pick === 'opponent'
      ? (challenge.challenger_id === userId ? challenge.opponent_id : challenge.challenger_id)
      : null;
    setSubmitting(true); setError(null);
    try { await onSubmit(winnerId); onClose(); }
    catch (e) { setError(betError(e.message)); setSubmitting(false); }
  }

  return (
    <BetSheet onClose={onClose} maxWidth={480} padBottom={18}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 5 }}>Declare Result</div>
            <div style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--text)', lineHeight: 1.3 }}>{challenge.question}</div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 'var(--tap)', height: 'var(--tap)', borderRadius: '50%', border: '1.5px solid var(--rule)', background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', fontSize: 'var(--fs-body-lg)', color: 'var(--text2)', flexShrink: 0 }}
          >×</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
          <PickerRow selected={pick === 'me'} onClick={() => setPick('me')}>
            <span style={{ flex: 1, fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>You won</span>
            <RadioDot selected={pick === 'me'} />
          </PickerRow>
          <PickerRow selected={pick === 'opponent'} onClick={() => setPick('opponent')}>
            <span style={{ flex: 1, fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>{oppName} won</span>
            <RadioDot selected={pick === 'opponent'} />
          </PickerRow>
          <PickerRow selected={pick === 'push'} onClick={() => setPick('push')}>
            <span style={{ flex: 1, fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>Push — no winner</span>
            <RadioDot selected={pick === 'push'} />
          </PickerRow>
        </div>

        <div style={{ background: 'var(--gbg)', border: '1px solid rgba(184,114,14,.18)', borderRadius: 'var(--radius)', padding: '10px 12px', fontSize: 'var(--fs-label)', color: 'var(--gold-text)', lineHeight: 1.5, marginBottom: 14 }}>
          <Icon name="warning" /> Real coins move once {oppName} confirms — choose carefully. If they disagree, the Clubhouse owner will settle it.
        </div>

        {error && <div style={{ fontSize: 'var(--fs-label)', color: 'var(--neg)', marginBottom: 12 }}>{error}</div>}

        <button
          onClick={handleSubmit} disabled={submitting || !pick}
          style={{
            width: '100%', padding: '12px', borderRadius: 'var(--radius)', border: 'none', cursor: (submitting || !pick) ? 'not-allowed' : 'pointer',
            background: pick ? 'var(--accent)' : 'var(--elev)', color: pick ? 'var(--on-accent)' : 'var(--mute)',
            fontSize: 'var(--fs-label)', fontWeight: 600,
            opacity: submitting ? 0.7 : 1,
          }}
        >
          {submitting ? 'Submitting…' : 'Declare Result'}
        </button>
    </BetSheet>
  );
}

// ── Owner Arbitration drawer (S10) ─────────────────────────────────────────────
export function ArbitrationModal({ challenge, onClose, onSubmit }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState(null);
  const proposerName = challenge.proposed_by === challenge.challenger_id ? challenge.challenger_username : challenge.opponent_username;
  const proposedWinnerLabel = challenge.proposed_winner_id == null
    ? 'a push'
    : challenge.proposed_winner_id === challenge.challenger_id ? challenge.challenger_username : challenge.opponent_username;

  async function handle(winnerId) {
    setSubmitting(true); setError(null);
    try { await onSubmit(winnerId); onClose(); }
    catch (e) { setError(betError(e.message)); setSubmitting(false); }
  }

  return (
    <BetSheet onClose={onClose} maxWidth={500} padBottom={18}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--purple)', marginBottom: 5 }}><Icon name="scales" /> Owner Arbitration</div>
            <div style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--text)', lineHeight: 1.3 }}>{challenge.question}</div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 'var(--tap)', height: 'var(--tap)', borderRadius: '50%', border: '1.5px solid var(--rule)', background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', fontSize: 'var(--fs-body-lg)', color: 'var(--text2)', flexShrink: 0 }}
          >×</button>
        </div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
          <div style={{ flex: 1, background: 'var(--elev)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)', padding: '10px 12px' }}>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 4 }}>Challenger</div>
            <div style={{ fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--text)' }}>{challenge.challenger_username}</div>
          </div>
          <div style={{ flex: 1, background: 'var(--elev)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)', padding: '10px 12px' }}>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 4 }}>Opponent</div>
            <div style={{ fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--text)' }}>{challenge.opponent_username}</div>
          </div>
        </div>

        <div style={{ background: 'rgba(140,73,201,.09)', border: '1px solid rgba(140,73,201,.32)', borderRadius: 'var(--radius)', padding: '10px 12px', fontSize: 'var(--fs-label)', color: 'var(--text2)', lineHeight: 1.5, marginBottom: 16 }}>
          <strong style={{ color: 'var(--text)' }}>{proposerName}</strong> declared <strong style={{ color: 'var(--text)' }}>{proposedWinnerLabel}</strong>{challenge.proposed_winner_id == null ? '' : ' the winner'}, and the other party disputed it. Stakes (<strong style={{ color: 'var(--text)' }}>{challenge.stake_coins}</strong> coins each) are on the table until you decide.
        </div>

        {error && <div style={{ fontSize: 'var(--fs-label)', color: 'var(--neg)', marginBottom: 12 }}>{error}</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            onClick={() => handle(challenge.challenger_id)} disabled={submitting}
            style={{ minHeight: 'var(--tap)', padding: '11px', borderRadius: 'var(--radius)', border: '1.5px solid var(--accent)', background: 'transparent', color: 'var(--accent)', cursor: submitting ? 'not-allowed' : 'pointer', fontSize: 'var(--fs-label)', fontWeight: 600, opacity: submitting ? 0.6 : 1 }}
          >Award {challenge.challenger_username}</button>
          <button
            onClick={() => handle(challenge.opponent_id)} disabled={submitting}
            style={{ minHeight: 'var(--tap)', padding: '11px', borderRadius: 'var(--radius)', border: '1.5px solid var(--accent)', background: 'transparent', color: 'var(--accent)', cursor: submitting ? 'not-allowed' : 'pointer', fontSize: 'var(--fs-label)', fontWeight: 600, opacity: submitting ? 0.6 : 1 }}
          >Award {challenge.opponent_username}</button>
          <button
            onClick={() => handle(null)} disabled={submitting}
            style={{ minHeight: 'var(--tap)', padding: '11px', borderRadius: 'var(--radius)', border: '1.5px solid var(--mute)', background: 'transparent', color: 'var(--mute)', cursor: submitting ? 'not-allowed' : 'pointer', fontSize: 'var(--fs-label)', fontWeight: 600, opacity: submitting ? 0.6 : 1 }}
          >Void — return stakes</button>
        </div>
    </BetSheet>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Group Bets (multi-participant P2P bets)
// ═══════════════════════════════════════════════════════════════════════════
