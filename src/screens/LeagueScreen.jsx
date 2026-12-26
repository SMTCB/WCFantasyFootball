import { useEffect, useState, lazy, Suspense } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { useOnboarding } from '../hooks/useOnboarding';
import { useLeague, useRoundNumber } from '../hooks/useLeague';
import { useNotifications } from '../hooks/useNotifications';
import { useTransferWindow } from '../hooks/useTransferWindow';
import { useAuctions } from '../hooks/useAuctions';
import { useTradeProposals } from '../hooks/useTradeProposals';
import { useTradeBuilder } from '../hooks/useTradeBuilder';
import { useCommissioner } from '../hooks/useCommissioner';
import { useLeagueStats } from '../hooks/useLeagueStats';
import { useBettingLeaderboard } from '../hooks/useBettingLeaderboard';
import { leagueTab, noticeTab } from '../lib/leagueTabs';
import { LoadingRows } from '../components/Skeleton';
import ErrorState from '../components/ui/ErrorState';
import ClubCrest from '../components/ClubCrest';
import H2HSheet from '../components/H2HSheet';
import TransferWindowBanner from '../components/TransferWindowBanner';
import { HubTabs, HubSubSwitch } from '../components/league/HubShared';
import LeagueHeader           from '../components/league/LeagueHeader';
import LeagueTours            from '../components/league/LeagueTours';
import LeagueStatusLine       from '../components/league/LeagueStatusLine';
import MyLeagues              from '../components/league/MyLeagues';
import { JoinGate, LeagueGone } from '../components/league/JoinLeague';
import ManagerTeam            from '../components/league/ManagerTeam';
import TradeBuilderSheet      from '../components/league/TradeBuilderSheet';
import MatchweekView          from '../components/league/MatchweekView';
import LeagueDetailView       from '../components/league/LeagueDetailView';
import H2HView                from '../components/league/H2HView';
import RecapView              from '../components/league/RecapView';
import MarketReportView       from '../components/league/MarketReportView';
import BetsTabHub             from '../components/league/BetsTabHub';
import BettingLeaderboardView from '../components/league/BettingLeaderboardView';
import TradingView            from '../components/league/TradingView';
import StatsView              from '../components/league/StatsView';
import CommissionerPanel      from '../components/league/CommissionerPanel';
// Lazy so HubShared (also imported by SquadScreen) is only reached at one depth
// in this chunk: the Rolldown TDZ rule in CLAUDE.md.
const SquadScreen = lazy(() => import('./SquadScreen'));

// /league shows my leagues, /league/:leagueId one of them.
export default function LeagueScreen() {
  const { user } = useAuth();
  const { show: showToast } = useToast();
  const { leagueId } = useParams();
  if (!leagueId) return <MyLeagues user={user} showToast={showToast} />;
  return <League key={leagueId} leagueId={leagueId} user={user} showToast={showToast} />;
}

function League({ leagueId, user, showToast }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tours = useOnboarding();
  const { status, league, members, membersLoading, mySquad, draft, reload } = useLeague(leagueId, user?.id);
  const round = useRoundNumber(league?.tournament_id);
  const ready = status === 'ready' ? leagueId : undefined;
  const transferWindow = useTransferWindow(ready);
  const auctions = useAuctions(ready, mySquad?.id ?? null);
  const trades = useTradeProposals(ready, mySquad?.id ?? null);
  const notices = useNotifications(ready);
  const trade = useTradeBuilder({ leagueId, userId: user?.id, submitProposal: trades.submitProposal, showToast });
  const [manager, setManager] = useState(null); // whose players are open
  const [rival, setRival] = useState(null);     // whom I compare myself with

  const isAdmin = !!user && league?.created_by === user.id;
  const h2h     = league?.h2h_enabled ?? false;
  const isDraft = league?.format === 'noduplicate';
  const tab     = leagueTab(searchParams.get('tab'), { isAdmin, h2h });

  const goTo = (place) => {
    if (place === 'draft' || place === 'wishlist') { navigate(`/league/${leagueId}/${place}`); return; }
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('tab', place === 'market' ? 'team' : place);
      if (place === 'market') next.set('market', '1'); // SquadScreen opens the sheet and clears this
      return next;
    }, { replace: true });
  };
  const openNotice = (n) => {
    if (!n.is_read) notices.markAsRead(n.id);
    goTo(noticeTab(n.notification_type));
  };

  // Looking at the bets is reading their notices.
  const { unreadCount, clearByType } = notices;
  useEffect(() => {
    if (ready && tab === 'bets' && unreadCount > 0) clearByType('bet');
  }, [ready, tab, unreadCount, clearByType]);

  if (status === 'join')   return <JoinGate league={league} onJoined={reload} />;
  if (status === 'gone')   return <LeagueGone />;
  if (status === 'failed') return <ErrorState title="Could not load this league" onRetry={reload} />;

  const iLead = a => a.highest_bidder_id === user?.id;
  const tabsBar = (
    <HubTabs
      active={tab}
      onTab={goTo}
      isCommissioner={isAdmin}
      notifyBets={notices.notifications.some(n => !n.is_read && n.notification_type.startsWith('bet'))}
      notifyTrading={(transferWindow.status === 'open' && (auctions.pendingAuctions ?? []).some(iLead)) || auctions.auctions.some(iLead) || trades.incoming.length > 0}
      h2hEnabled={h2h}
      isDraftLeague={isDraft}
    />
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', background: 'var(--bg)', color: 'var(--paper)', minHeight: '100vh', fontFamily: "'Archivo', sans-serif" }}>
      {ready && <LeagueTours tours={tours} tab={tab} isAdmin={isAdmin} isDraft={isDraft} />}
      <LeagueHeader
        league={league} members={members} round={round} userId={user?.id}
        isAdmin={isAdmin} onAdminPage={tab === 'admin'} onAdmin={() => goTo('admin')}
        notices={notices} onOpenNotice={openNotice}
        onReplayTour={tab === 'admin' ? tours.replayCommissionerTour : tours.replayLeagueTour}
        onBack={() => navigate('/clubhouse')}
      />
      <TransferWindowBanner {...transferWindow} />
      <LeagueStatusLine league={league} draft={draft} mySquad={mySquad} isAdmin={isAdmin} memberCount={members.length} onMyTeam={tab === 'team'} onGo={goTo} />
      <div className="hidden lg:block" data-tour="league-tabs">{tabsBar}</div>
      <div className="lg:hidden" data-tour="league-tabs">{tabsBar}</div>
      <HubSubSwitch active={tab} onTab={goTo} h2hEnabled={h2h} />

      {!ready && <LoadingRows />}
      {ready && (tab === 'team' || tab === 'week') && (
        <MatchweekView
          key={tab}
          part={tab === 'team' ? 'team' : 'table'}
          leagueId={leagueId} tournamentId={league.tournament_id} circleId={league.circle_id}
          meId={user?.id} members={members} h2hEnabled={h2h} ClubCrest={ClubCrest} onTab={goTo}
        >
          {tab === 'team' ? (sideMatches) => (
            <Suspense fallback={<LoadingRows />}><SquadScreen leagueId={leagueId} sideExtra={sideMatches} /></Suspense>
          ) : undefined}
        </MatchweekView>
      )}
      {ready && tab === 'table' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          {isDraft && <OpenTrades incoming={trades.incoming.length} sent={trades.outgoing.length} />}
          <LeagueDetailView
            leagueId={leagueId} members={members} currentUser={user} membersLoading={membersLoading} currentGW={round} h2hEnabled={h2h}
            onViewManager={m => setManager({ ...members.find(x => x.user_id === m.user_id), ...m })}
          />
        </div>
      )}
      {ready && tab === 'h2h' && <H2HView leagueId={leagueId} currentUser={user} members={members} />}
      {ready && tab === 'recap' && <RecapView leagueId={leagueId} tournamentId={league.tournament_id} members={members} currentUser={user} h2hEnabled={h2h} />}
      {ready && tab === 'market_report' && <MarketReportView leagueId={leagueId} members={members} currentUser={user} />}
      {ready && tab === 'bets' && <BetsTabHub leagueId={leagueId} squadId={mySquad?.id ?? null} currentGW={round} />}
      {ready && tab === 'betting' && <BettingTab leagueId={leagueId} user={user} />}
      {ready && tab === 'stats' && <StatsTab leagueId={leagueId} members={members} user={user} />}
      {ready && tab === 'admin' && <AdminTab league={league} windowType={transferWindow.windowType} replayTour={tours.replayCommissionerTour} memberCount={members.length} onChanged={reload} />}
      {ready && tab === 'trading' && (
        <TradingView
          auctions={auctions.auctions} pendingAuctions={auctions.pendingAuctions} closedAuctions={auctions.closedAuctions} auctionsLoading={auctions.loading}
          placeBid={auctions.placeBid} cancelListing={auctions.cancelListing} sellNow={auctions.sellNow} confirmWin={auctions.confirmWin}
          name={league.name} mySquadId={mySquad?.id ?? null} myUserId={user?.id} myBudget={mySquad?.budget ?? null}
          windowStatus={transferWindow.status} tradesAllowed={!!transferWindow.tradesAllowed}
          incoming={trades.incoming} outgoing={trades.outgoing} leagueProposals={trades.leagueProposals} history={trades.history}
          acceptProposal={trades.acceptProposal} rejectProposal={trades.rejectProposal} cancelProposal={trades.cancelProposal}
          onToast={showToast}
        />
      )}

      {manager && (
        <ManagerTeam
          leagueId={leagueId}
          manager={manager}
          canCompare={h2h && manager.user_id !== user?.id}
          onCompare={() => { setRival(manager); setManager(null); }}
          canTrade={isDraft && manager.user_id !== user?.id}
          onTrade={player => { trade.open(manager, player); setManager(null); }}
          onClose={() => setManager(null)}
        />
      )}
      {trade.sheet && (
        <TradeBuilderSheet
          {...trade.sheet}
          showToast={showToast}
          incomingTrades={trades.incoming} outgoingTrades={trades.outgoing}
          acceptProposal={trades.acceptProposal} rejectProposal={trades.rejectProposal} cancelProposal={trades.cancelProposal}
        />
      )}
      {rival && <H2HSheet leagueId={leagueId} myId={user?.id || '0'} rival={rival} myName={user?.username || 'You'} onClose={() => setRival(null)} />}
    </div>
  );
}

// Above the table, so that managers know where the offers they sent or got are.
function OpenTrades({ incoming, sent }) {
  if (!incoming && !sent) return null;
  const small = { fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 16px', background: 'rgba(224,168,0,0.07)', borderBottom: '1px solid rgba(224,168,0,0.25)', flexShrink: 0 }}>
      <span style={{ ...small, color: 'var(--gold-text)' }}>⇄ Trade proposals</span>
      {incoming > 0 && <span style={{ ...small, color: 'var(--positive)' }}>{incoming} INCOMING</span>}
      {sent > 0 && <span style={{ ...small, color: 'var(--mute)' }}>{sent} SENT</span>}
      <span style={{ ...small, color: 'var(--mute)', flex: 1 }}>· Tap a manager&apos;s card to accept, decline or cancel</span>
    </div>
  );
}

// These load what they show only when their tab is open.
function StatsTab({ leagueId, members, user }) {
  const { loading, ...stats } = useLeagueStats(leagueId);
  return <StatsView {...stats} statsLoading={loading} members={members} currentUser={user} />;
}

function BettingTab({ leagueId, user }) {
  const { leaderboard, myBetsByType, loading } = useBettingLeaderboard(leagueId, user?.id);
  return <BettingLeaderboardView leaderboard={leaderboard} myBetsByType={myBetsByType} currentUser={user} betLoading={loading} />;
}

function AdminTab({ league, windowType, replayTour, memberCount, onChanged }) {
  const commissioner = useCommissioner(league.id, league.tournament_id, onChanged);
  const { fetchOpenBets } = commissioner;
  // Once: fetchOpenBets is a new function on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchOpenBets(); }, [league.id]);
  return (
    <CommissionerPanel
      commissioner={commissioner} league={league} leagueId={league.id} leagueName={league.name || 'LEAGUE'} tournamentId={league.tournament_id}
      windowType={windowType} replayCommissionerTour={replayTour} memberCount={memberCount}
    />
  );
}
