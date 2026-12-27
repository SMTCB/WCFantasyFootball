import { useState } from 'react';
import { MONO } from './HubConstants';
import { Icon } from '../UiIcons';
import ErrorState from '../ui/ErrorState';
import AuctionCard from './trading/AuctionCard';
import PastAuction from './trading/PastAuction';
import TradeRow from './trading/TradeRow';
import TradingHeader from './trading/TradingHeader';
import WonAuction from './trading/WonAuction';
import { HistoryButton, Nothing, SectionHeader } from './trading/parts';

const small = { fontFamily: "'Archivo', sans-serif", fontSize: 'var(--fs-micro)', color: 'var(--mute)', opacity: 0.6 };

// The Trading tab of a draft league. `auctions` and `trades` are what useAuctions and useTradeProposals give.
export default function TradingView({ name, auctions, trades, mySquadId, myUserId, windowStatus, tradesAllowed, onToast }) {
  const [showAuctionHistory, setShowAuctionHistory] = useState(false);
  const [showTradeHistory, setShowTradeHistory] = useState(false);

  const { auctions: open, pendingAuctions: pending, closedAuctions: closed } = auctions;
  const { incoming, outgoing, leagueProposals: offers, history } = trades;
  const between = offers.filter(p => p.proposer_squad_id !== mySquadId && p.target_squad_id !== mySquadId);
  const myWins = pending.filter(a => a.highest_bidder_id === myUserId);
  const nothing = !auctions.loading && !auctions.failed && !trades.error && open.length + pending.length + offers.length === 0;

  const say = (work, done, kind) => async (...args) => {
    const res = await work(...args);
    if (res.ok) onToast(done, kind);
    return res;
  };
  const bid = say(auctions.placeBid, 'Bid placed!', 'success');
  const cancel = say(auctions.cancelListing, 'Listing cancelled.', 'info');
  const sell = say(auctions.sellNow, 'Player sold!', 'success');

  const won = listing => <WonAuction key={listing.id} listing={listing} myUserId={myUserId} windowStatus={windowStatus} onConfirm={auctions.confirmWin} onToast={onToast} />;
  const offer = p => (
    <TradeRow key={p.id} proposal={p} mySquadId={mySquadId} tradesAllowed={tradesAllowed} onToast={onToast}
      onAccept={trades.acceptProposal} onReject={trades.rejectProposal} onCancel={trades.cancelProposal} />
  );

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--bg)', overflow: 'hidden' }}>
      <TradingHeader name={name} counters={[
        ['AUCTIONS', open.length + pending.length, 'var(--gold)'],
        ['MY BIDS', open.filter(a => a.highest_bidder_id === myUserId).length, 'var(--danger)'],
        ['PROPOSALS', offers.length, 'var(--accent)'],
      ]} />

      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 80 }}>
        {myWins.length > 0 && <SectionHeader label="Action required" count={myWins.length} tone="var(--gold)" />}
        {myWins.map(won)}

        <SectionHeader label="Auctions" count={open.length} tone="var(--gold)" />
        {auctions.failed && <ErrorState title="The auctions could not be loaded." onRetry={auctions.reload} />}
        {auctions.loading && <div style={{ padding: '24px 16px', fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>SYNCING…</div>}
        {!auctions.loading && !auctions.failed && open.length + pending.length === 0 && (
          <div style={{ padding: '24px 16px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>No active auctions</div>
            <div style={small}>List a player for auction from your Squad screen to start bidding.</div>
          </div>
        )}
        {open.map(a => <AuctionCard key={a.id} auction={a} mySquadId={mySquadId} onBid={bid} onCancel={cancel} onSellNow={sell} />)}
        {pending.filter(a => a.highest_bidder_id !== myUserId).map(won)}
        {closed.length > 0 && (
          <div>
            <HistoryButton open={showAuctionHistory} onClick={() => setShowAuctionHistory(v => !v)}>RECENT AUCTIONS ({closed.length})</HistoryButton>
            {showAuctionHistory && closed.map(a => <PastAuction key={a.id} auction={a} />)}
          </div>
        )}

        {trades.error ? (
          <>
            <SectionHeader label="League proposals" count={0} tone="var(--accent)" />
            <ErrorState title="The trade offers could not be loaded." onRetry={() => trades.reload()} />
          </>
        ) : (
          <>
            <SectionHeader label="League proposals" count={offers.length} tone="var(--accent)" />
            {offers.length === 0 && <Nothing>No pending proposals</Nothing>}
            {between.map(offer)}
            {between.length < offers.length && (
              <div style={{ padding: '8px 16px', fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', borderBottom: '1px solid var(--rule)' }}>
                + YOUR PROPOSALS ARE SHOWN BELOW
              </div>
            )}

            <SectionHeader label="Incoming offers" count={incoming.length} tone="var(--accent)" />
            {incoming.length === 0 ? <Nothing>No pending offers</Nothing> : incoming.map(offer)}

            <SectionHeader label="Sent offers" count={outgoing.length} tone="var(--mute)" />
            {outgoing.length === 0 ? <Nothing>No outgoing offers</Nothing> : outgoing.map(offer)}

            {history.length > 0 && (
              <div>
                <HistoryButton open={showTradeHistory} onClick={() => setShowTradeHistory(v => !v)}>LEAGUE TRADE HISTORY ({history.length})</HistoryButton>
                {showTradeHistory && history.map(offer)}
              </div>
            )}
          </>
        )}

        {nothing && (
          <div style={{ padding: '40px 28px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div style={{ fontSize: 'var(--fs-title)', color: 'var(--mute)' }}><Icon name="swap" /></div>
            <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>No activity yet</div>
            <div style={{ ...small, maxWidth: 300, textAlign: 'center' }}>
              List a player for auction from your Squad screen, or propose a trade from the league leaderboard.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
