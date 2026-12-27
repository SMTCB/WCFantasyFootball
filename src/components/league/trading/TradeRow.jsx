import { useState } from 'react';
import { MONO } from '../HubConstants';
import { Icon } from '../../UiIcons';
import { POS_COLOR } from './positionColor';

// One trade offer, with what I can do about it.
export default function TradeRow({ proposal, mySquadId, tradesAllowed, onAccept, onReject, onCancel, onToast }) {
  const [busy, setBusy] = useState(false);
  const isIncoming  = proposal.target_squad_id   === mySquadId;
  const isProposer  = proposal.proposer_squad_id === mySquadId;
  const isPending   = proposal.status === 'pending';

  const statusLabel = {
    pending:   null,
    accepted:  '✓ ACCEPTED',
    rejected:  '✗ DECLINED',
    cancelled: '— CANCELLED',
  }[proposal.status];

  const statusColor = {
    accepted:  'var(--positive)',
    rejected:  'var(--danger)',
    cancelled: 'var(--mute)',
  }[proposal.status];

  const posColor = POS_COLOR[proposal.proposer_player?.position] ?? 'var(--mute)';

  const handleAction = async (fn, label, successMsg) => {
    setBusy(true);
    try {
      await fn(proposal.id);
      if (successMsg && onToast) onToast(successMsg, 'success');
    } catch (e) {
      if (onToast) onToast(e.message, 'error');
      else console.error(`[TradingView] ${label}:`, e.message);
    } finally { setBusy(false); }
  };

  return (
    <div data-testid="trade" style={{
      padding: '12px 16px',
      borderBottom: '1px solid var(--rule)',
      background: isIncoming && isPending ? 'rgba(255,196,0,0.03)' : 'transparent',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: isPending ? 10 : 0 }}>
        <div style={{
          flexShrink: 0, width: 36, height: 36,
          border: `1px solid ${posColor}`, color: posColor, background: 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 900,
        }}>
          {isIncoming ? 'IN' : 'OUT'}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "'Archivo Black', sans-serif", fontSize: 'var(--fs-body)', color: 'var(--paper)', lineHeight: 1.2 }}>
            {proposal.proposer_player?.name ?? '—'}
            <span style={{ color: 'var(--mute)', fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 400 }}> ⇄ </span>
            {proposal.target_player?.name ?? '—'}
          </div>
          <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginTop: 3, }}>
            <span style={{ color: 'var(--paper)' }}>{proposal.proposer_name ?? '?'}</span>
            <span style={{ color: 'var(--mute)' }}> → </span>
            <span style={{ color: 'var(--paper)' }}>{proposal.target_name ?? '?'}</span>
            {(proposal.cash_sweetener !== 0 || proposal.points_sweetener > 0) && ' · '}
            {proposal.cash_sweetener > 0 && <span style={{ color: 'var(--positive)' }}>+€{proposal.cash_sweetener}M </span>}
            {proposal.cash_sweetener < 0 && <span style={{ color: 'var(--danger)' }}>-€{Math.abs(proposal.cash_sweetener)}M </span>}
            {proposal.points_sweetener > 0 && <span style={{ color: 'var(--gold-text)' }}>+{proposal.points_sweetener}pts</span>}
          </div>
        </div>

        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          {statusLabel ? (
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: statusColor }}>{statusLabel}</span>
          ) : (
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', }}>
              {new Date(proposal.created_at).toLocaleDateString()}
            </span>
          )}
        </div>
      </div>

      {isPending && isIncoming && (
        tradesAllowed ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="hit-44" disabled={busy} onClick={() => handleAction(onAccept, 'accept', 'Trade accepted! Squads updated.')}
              style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 900, padding: '6px 14px', border: 'none', cursor: busy ? 'wait' : 'pointer', background: 'var(--positive)', color: '#000', opacity: busy ? 0.5 : 1 }}>
              ACCEPT
            </button>
            <button className="hit-44" disabled={busy} onClick={() => handleAction(onReject, 'reject', 'Trade declined.')}
              style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 900, padding: '6px 14px', border: '1px solid var(--rule)', cursor: busy ? 'wait' : 'pointer', background: 'transparent', color: 'var(--mute)', opacity: busy ? 0.5 : 1 }}>
              DECLINE
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{
              fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)',
              padding: '5px 10px', border: '1px solid var(--rule)', background: 'var(--elev)',
            }}>
              <Icon name="hourglass" /> WINDOW CLOSED — accept when transfer window reopens
            </div>
            <button className="hit-44" disabled={busy} onClick={() => handleAction(onReject, 'reject', 'Trade declined.')}
              style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 900, padding: '5px 10px', border: '1px solid var(--rule)', cursor: busy ? 'wait' : 'pointer', background: 'transparent', color: 'var(--mute)', opacity: busy ? 0.5 : 1, flexShrink: 0 }}>
              DECLINE
            </button>
          </div>
        )
      )}
      {isPending && isProposer && !isIncoming && (
        <button className="hit-44" disabled={busy} onClick={() => handleAction(onCancel, 'cancel', 'Offer cancelled.')}
          style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 900, padding: '5px 12px', border: '1px solid rgba(239,68,68,0.35)', cursor: busy ? 'wait' : 'pointer', background: 'transparent', color: 'var(--danger)', opacity: busy ? 0.5 : 1 }}>
          CANCEL OFFER
        </button>
      )}
    </div>
  );
}
