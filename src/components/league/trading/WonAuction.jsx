import { useState } from 'react';
import { MONO } from '../HubConstants';
import { Icon } from '../../UiIcons';
import { POS_COLOR } from './positionColor';

// An auction that is over: the winner still has to confirm, while the transfer window is open.
export default function WonAuction({ listing, myUserId, windowStatus, onConfirm, onToast }) {
  const [busy, setBusy] = useState(false);
  const isWinner    = listing.highest_bidder_id === myUserId;
  const isSeller    = listing.seller_id === myUserId; // unlikely since sellers can't bid, but guard
  const player      = listing.players;
  const posColor    = POS_COLOR[player?.position] ?? 'var(--mute)';
  const windowOpen  = windowStatus === 'open';

  const handleConfirm = async () => {
    setBusy(true);
    const res = await onConfirm(listing.id);
    setBusy(false);
    if (res.ok) {
      onToast(`${player?.name ?? 'Player'} signed for €${Number(listing.current_bid).toFixed(1)}M!`, 'success');
    } else if (res.code === 'SQUAD_FULL') {
      onToast('Your squad is full — sell a player first, then come back to confirm.', 'warning');
    } else if (res.code === 'INSUFFICIENT_BUDGET') {
      onToast('Not enough budget — sell a player to free up funds, then confirm again.', 'warning');
    } else if (res.code === 'WINDOW_CLOSED') {
      onToast('Transfer window is closed. Come back when it opens.', 'info');
    } else {
      onToast(res.error ?? 'Confirmation failed.', 'error');
    }
  };

  return (
    <div style={{
      margin: '12px 16px',
      border: isWinner ? '1px solid rgba(255,196,0,0.4)' : '1px solid var(--rule)',
      background: isWinner ? 'rgba(255,196,0,0.04)' : 'var(--card)',
    }}>
      {/* Header */}
      <div style={{
        padding: '8px 12px',
        borderBottom: '1px solid var(--rule)',
        display: 'flex', alignItems: 'center', gap: 8,
        background: isWinner ? 'rgba(255,196,0,0.06)' : 'transparent',
      }}>
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: isWinner ? 'var(--gold)' : 'var(--mute)' }}>
          {isWinner ? <><Icon name="trophy" /> YOU WON</> : isSeller ? <><Icon name="hourglass" /> AWAITING BUYER</> : <><Icon name="hourglass" /> PENDING</>}
        </span>
      </div>

      {/* Player row */}
      <div style={{ padding: '12px', display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{
          width: 36, height: 36, flexShrink: 0,
          border: `1px solid ${posColor}`, color: posColor, background: 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 900,
        }}>{player?.position ?? '?'}</div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "'Archivo Black', sans-serif", fontSize: 'var(--fs-body)', color: 'var(--paper)' }}>
            {player?.name ?? '—'}
          </div>
          <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginTop: 2, }}>
            {player?.club}
          </div>
        </div>

        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontFamily: "'Archivo Black', sans-serif", fontSize: 'var(--fs-heading)', color: 'var(--gold-text)', lineHeight: 1 }}>
            €{Number(listing.current_bid).toFixed(1)}M
          </div>
          <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginTop: 2 }}>winning bid</div>
          {listing.bidder_name && (
            <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--gold-text)', marginTop: 4, }}>
              {listing.bidder_name}
            </div>
          )}
        </div>
      </div>

      {/* Action area — winner only */}
      {isWinner && (
        <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!windowOpen ? (
            <div style={{
              padding: '8px 12px',
              background: 'rgba(120,120,120,0.08)', border: '1px solid var(--rule)',
              fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', lineHeight: 1.6,
            }}>
              <Icon name="hourglass" /> TRANSFER WINDOW CLOSED — your confirmation will be available when it reopens.
              The purchase will be void if you miss the next window.
            </div>
          ) : (
            <button
              onClick={handleConfirm}
              disabled={busy}
              style={{
                padding: '10px 16px',
                background: busy ? 'rgba(255,196,0,0.1)' : 'var(--gold)',
                color: busy ? 'var(--mute)' : 'var(--bg)',
                border: 'none', cursor: busy ? 'wait' : 'pointer',
                fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 900,
                opacity: busy ? 0.6 : 1,
              }}
            >
              {busy ? 'CONFIRMING…' : `CONFIRM PURCHASE · €${Number(listing.current_bid).toFixed(1)}M`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
