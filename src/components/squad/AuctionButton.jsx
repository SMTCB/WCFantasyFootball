// Puts one of my players up for auction, or takes the listing back (two taps, and only while
// nobody has bid). Draft leagues only: elsewhere managers can own the same player.
import { useEffect, useRef, useState } from 'react';

export default function AuctionButton({ player, listing, onList, onCancel, showToast, padding }) {
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const act = async (call, done, kind) => {
    setBusy(true);
    const res = await call();
    setBusy(false);
    showToast(res.ok ? done : res.error, res.ok ? kind : 'error');
  };
  const onClick = () => {
    if (!listing) return act(() => onList(player.id, parseFloat(player.price ?? 0)), `${player.name} listed for auction`, 'success');
    if (listing.highest_bidder_id) {
      return showToast('A bid has already been placed — this listing can no longer be cancelled here. Go to the Trading tab to Sell Now.', 'info');
    }
    clearTimeout(timer.current);
    setSure(!sure);
    if (sure) return act(() => onCancel(listing.id), 'Listing cancelled.', 'info');
    timer.current = setTimeout(() => setSure(false), 4000);
  };

  const label = !listing ? 'AUCTION' : sure ? 'Cancel?' : 'On auction';
  return (
    <button
      className="hit-44"
      disabled={busy}
      onClick={onClick}
      style={{
        fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', fontWeight: 800,
        padding, flexShrink: 0, whiteSpace: 'nowrap', cursor: 'pointer', opacity: busy ? 0.5 : 1,
        border: sure ? '1px solid rgba(185,28,28,0.6)' : '1px solid rgba(240,180,0,0.4)',
        color: sure ? 'var(--danger)' : listing ? 'var(--gold)' : 'var(--gold-text)',
        background: sure ? 'var(--neg-bg)' : listing ? 'rgba(240,180,0,0.1)' : 'rgba(240,180,0,0.06)',
      }}
    >
      {busy ? '…' : label}
    </button>
  );
}
