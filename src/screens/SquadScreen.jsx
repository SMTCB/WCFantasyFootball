// My team inside a league (S30). Since S32 (MD-13) that is the only place it is drawn. On a
// computer the pitch takes the left column and a side column holds Needs attention, Chips and
// `sideExtra` (the round's matches, passed in by the league's matchweek view).
//
//   lib/mySquad.js            the starting eleven and everyone's points, from the database rows
//   hooks/useMySquad.js       loads the squad and saves what the database does not know yet
//   hooks/useLineup.js        substitutions and the captain
//   hooks/useMyTransfers.js   the pending transfers and confirming them
//   components/squad/         what you see
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { getDangerZonePlayers } from '../lib/intelligence';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { useIsMobile, useIsDesktop } from '../hooks/useViewport';
import { useLeagueConfig } from '../hooks/useLeagueConfig';
import { useMySquad } from '../hooks/useMySquad';
import { useLineup } from '../hooks/useLineup';
import { useMyTransfers } from '../hooks/useMyTransfers';
import { useTransfer } from '../hooks/useTransfer';
import { useTransferWindow } from '../hooks/useTransferWindow';
import { useAuctions } from '../hooks/useAuctions';
import { useAvailabilityFlag } from '../hooks/useAvailabilityFlag';
import { usePlayerStats } from '../hooks/usePlayerStats';
import { usePlayerCards } from '../hooks/usePlayerCards';
import { useEliminatedClubs } from '../hooks/useEliminatedClubs';
import { useLeagueOwnership } from '../hooks/useLeagueOwnership';
import ConfirmModal from '../components/ConfirmModal';
import ScoringInfoModal from '../components/ScoringInfoModal';
import Skeleton from '../components/Skeleton';
import ErrorState from '../components/ui/ErrorState';
import PitchView from '../components/PitchView';
import PlayerPickerSheet from '../components/PlayerPickerSheet';
import PlayerStatsDashboard from '../components/player/PlayerStatsDashboard';
import ChipsPanel from '../components/chips/ChipsPanel';
import PlayerActionSheet from '../components/squad/PlayerActionSheet';
import ChipsRow from '../components/squad/ChipsRow';
import MarketPanel from '../components/squad/MarketPanel';
import MarketButton from '../components/squad/MarketButton';
import TransferBasket from '../components/squad/TransferBasket';
import AuctionButton from '../components/squad/AuctionButton';
import EmptySquad from '../components/squad/EmptySquad';
import IncompleteBanner from '../components/squad/IncompleteBanner';
import PhoneTop from '../components/squad/PhoneTop';
import PhonePitch from '../components/squad/PhonePitch';
import PhoneSquadList from '../components/squad/PhoneSquadList';
import PlayerStatusList from '../components/squad/PlayerStatusList';
import DesktopBench from '../components/squad/DesktopBench';
import DesktopSquadList from '../components/squad/DesktopSquadList';
import SideColumn from '../components/squad/SideColumn';
import SwapBanner from '../components/squad/SwapBanner';

const BLACK = 'Archivo Black, sans-serif';

function Loading() {
  return (
    <div style={{ padding: '16px 20px' }}>
      <div className="flex items-center justify-between mb-4">
        <Skeleton shape="line" variant="shimmer" className="w-32" style={{ height: 20, marginBottom: 0 }} />
        <Skeleton shape="line" variant="shimmer" className="w-16" style={{ height: 20, marginBottom: 0 }} />
      </div>
      <Skeleton shape="block" variant="shimmer" className="mb-4" style={{ height: 320 }} />
      <div className="space-y-2">
        <Skeleton shape="row" variant="shimmer" />
        <Skeleton shape="row" variant="shimmer" />
        <Skeleton shape="row" variant="shimmer" />
      </div>
    </div>
  );
}

/** Give it `key={leagueId}`: another league is another team, with nothing left over. */
export default function SquadScreen({ leagueId, sideExtra = null }) {
  const { user } = useAuth();
  const { show: showToast } = useToast();
  const navigate = useNavigate();
  const isMobile  = useIsMobile();
  const isDesktop = useIsDesktop();
  const [searchParams, setSearchParams] = useSearchParams();

  const [mobileTab,  setMobileTab]  = useState('pitch'); // 'pitch' | 'squad' | 'status' | 'chips' | 'joker'
  const [desktopTab, setDesktopTab] = useState('pitch'); // 'pitch' | 'list'
  const [confirm,    setConfirm]    = useState(null);    // the question on screen
  const [market,     setMarket]     = useState(null);    // { pos } while the market is open
  const [signingPos, setSigningPos] = useState(null);    // signing into an empty place
  const [replacing,  setReplacing]  = useState(null);    // the player who leaves
  const [statsOf,    setStatsOf]    = useState(null);
  const [showRules,  setShowRules]  = useState(false);
  const openMarket  = () => setMarket({ pos: null });
  const closeMarket = useCallback(() => setMarket(null), []); // stable: the sheet locks scrolling once per opening

  const cfg = useLeagueConfig(leagueId);
  const { tournamentId } = cfg;
  const isDraft = cfg.format === 'noduplicate';

  // Before the draft has run there is no team yet, only a wish list.
  useEffect(() => {
    if (cfg.loading || !user?.id || !isDraft) return;
    let cancelled = false;
    (async () => {
      const { count } = await supabase
        .from('draft_allocations').select('id', { count: 'exact', head: true })
        .eq('league_id', leagueId).not('allocated_players', 'is', null);
      if (!cancelled && !count) navigate(`/league/${leagueId}/draft`);
    })();
    return () => { cancelled = true; };
  }, [cfg.loading, isDraft, user?.id, leagueId, navigate]);

  // /market and the league's Market tab land here with ?market=1 (optionally &pos=MID).
  useEffect(() => {
    if (searchParams.get('market') !== '1') return;
    setMarket({ pos: searchParams.get('pos') || null });
    const next = new URLSearchParams(searchParams);
    next.delete('market');
    next.delete('pos');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // Red cards and knocked-out clubs are looked up on their own and may arrive after the squad.
  const suspended = usePlayerCards(tournamentId);
  const knockedOut = useEliminatedClubs(leagueId, tournamentId);
  const { squad: loaded, loading, failed, reload, setSquad } = useMySquad(user?.id, leagueId, cfg);
  const marked = p => ({
    ...p,
    intel: p.intel.status === 'fit' ? { ...p.intel, ...suspended.get(p.id) } : p.intel,
    clubEliminated: knockedOut.has(p.club),
  });
  const squad = loaded && { ...loaded, players: loaded.players.map(marked), bench: loaded.bench.map(marked) };

  const { statsMap: form } = usePlayerStats(tournamentId);
  const { ownershipMap } = useLeagueOwnership(leagueId);
  const { flagMap, toggleFlag } = useAvailabilityFlag(leagueId);
  const { auctions, listPlayer, cancelListing } = useAuctions(leagueId, squad?.squadId);
  const transferWindow = useTransferWindow(leagueId);
  const { confirm: confirmTransfers, takenMap, isOwnedBy } = useTransfer(leagueId);
  const transfers = useMyTransfers({ leagueId, squad, budgetTotal: cfg.budgetTotal, reload, confirmTransfers, showToast });
  const lineup = useLineup({ squad, setSquad, minFormation: cfg.minFormation, showToast, setConfirm });
  const { selected, swapMode } = lineup;

  // Taking someone off on a computer: bring the bench into view above the swap banner.
  const benchRef = useRef(null);
  useEffect(() => {
    if (swapMode && isDesktop) benchRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [swapMode, isDesktop]);

  if (loading) return <Loading />;
  if (failed)  return <ErrorState title="Could not load your squad" onRetry={() => reload()} />;

  const basketProps = {
    basket: transfers.basket, moneyLeft: transfers.moneyLeft, busy: transfers.busy,
    onConfirm: transfers.confirm, onRemove: transfers.remove, onClear: transfers.clear,
  };
  // Also for a manager without players, who signs and confirms the first ones here.
  const marketSheet = market && (
    <MarketPanel
      leagueId={leagueId}
      initialPos={market.pos}
      pendingCount={transfers.count}
      isMobile={isMobile}
      onClose={closeMarket}
      footer={<TransferBasket variant="footer" defaultOpen {...basketProps} />}
    />
  );
  const budgetLeft = Number((squad?.budget.current ?? cfg.budgetTotal).toFixed(1));
  const budgetLow  = budgetLeft < 5;
  const everyone   = squad ? [...squad.players, ...squad.bench] : [];
  if (everyone.length === 0) {
    return <EmptySquad budgetLeft={budgetLeft} budgetLow={budgetLow} onOpenMarket={openMarket}>{marketSheet}</EmptySquad>;
  }

  // What the pitch shows: incoming players stand where the outgoing ones stood.
  const team = {
    players:         squad.players.map(transfers.asIncoming),
    bench:           squad.bench.map(transfers.asIncoming),
    captainId:       transfers.captainId,
    isTripleCaptain: squad.isTripleCaptain,
  };
  const captain    = everyone.find(p => p.id === squad.captainId);
  const atRisk     = getDangerZonePlayers(everyone);
  const isOnBench  = p => squad.bench.some(b => b.id === p?.id);
  // "426-r2" means nothing to a player. Not roundLabel() from lib/chips: ChipsPanel imports that (TDZ rule).
  const roundLabel = (squad.matchdayId ?? '').replace(/^.*-r(\d+)$/, 'Round $1');
  // Draft leagues (S32): no free signings while the market waits for the wishlist draft.
  const canReplace = ['open', 'no_window'].includes(transferWindow.status)
    && !(isDraft && transferWindow.windowType?.startsWith('wishlist'));

  // Tapping an incoming player offers to undo that change; everyone else opens the usual sheet.
  const tapOnPitch = (p) => {
    if (!p.pendingFor) { lineup.tap(p); return; }
    if (swapMode) { showToast('Confirm or undo your pending transfers before swapping.', 'info'); return; }
    setConfirm({
      title:        `Undo ${p.name}?`,
      body:         `${p.pendingFor.name} stays in your squad and ${p.name} is not signed.`,
      confirmLabel: 'Undo change',
      onConfirm:    async () => transfers.remove([p.id, p.pendingFor.id]),
    });
  };
  const pickReplacement = (incoming) => {
    transfers.replace(replacing, incoming);
    setReplacing(null);
    showToast(`${incoming.name} in for ${replacing.name}. Confirm when you are ready.`, 'info');
  };
  const replaceViaMarket = () => {
    transfers.sell(replacing);
    setReplacing(null);
    setMarket({ pos: replacing.position });
  };
  const openForTrade = async (player) => {
    const res = await toggleFlag(squad.squadId, player.id);
    if (!res.ok) showToast(`${player.name} could not be ${flagMap[player.id] ? 'taken off the trade list' : 'opened for trade'}. Please try again.`, 'error');
  };
  const auctionButton = isDraft && ((player, padding) => (
    <AuctionButton
      player={player}
      padding={padding}
      listing={auctions.find(a => a.player_id === player.id)}
      onList={listPlayer}
      onCancel={cancelListing}
      showToast={showToast}
    />
  ));
  // On My team itself, one per layout; hidden while the market shows the same basket in its footer.
  const pendingCard = !market && !swapMode && (
    <TransferBasket {...basketProps} onOpenMarket={pos => setMarket({ pos })} />
  );
  const chipsPanel = (forJoker) => (
    <ChipsPanel
      key={forJoker ? 'joker' : 'chips'}
      leagueId={leagueId}
      userId={user?.id}
      tournamentId={tournamentId}
      ownedIds={everyone.map(p => p.id)}
      hasCaptain={!!squad.captainId}
      setConfirm={setConfirm}
      showToast={showToast}
      startPicking={forJoker}
    />
  );
  const onSquad = mobileTab === 'pitch' || mobileTab === 'squad';

  return (
    <div className="overflow-x-hidden">
      {confirm && <ConfirmModal {...confirm} onCancel={() => setConfirm(null)} />}
      {showRules && <ScoringInfoModal onClose={() => setShowRules(false)} />}

      {/* ── Phone ── */}
      <div className="lg:hidden">
        <PhoneTop
          tab={mobileTab} onTab={setMobileTab} size={everyone.length} budgetLeft={budgetLeft} budgetLow={budgetLow}
          pendingCount={transfers.count} onOpenMarket={openMarket} atRisk={atRisk}
        />
        {isMobile && onSquad && pendingCard}
        <IncompleteBanner size={everyone.length} onOpenMarket={openMarket} />
        {mobileTab === 'pitch' && (
          <PhonePitch
            team={team} marks={transfers.marks} captainName={captain?.name} round={squad.matchdayId} roundLabel={roundLabel}
            selectedId={selected?.id} swapMode={swapMode} onTap={tapOnPitch} onRules={() => setShowRules(true)}
          >
            {!isDesktop && (
              <ChipsRow leagueId={leagueId} userId={user?.id} onOpen={() => setMobileTab('chips')} onJoker={() => setMobileTab('joker')} />
            )}
          </PhonePitch>
        )}
        {mobileTab === 'squad' && (
          <PhoneSquadList
            squad={squad} limits={cfg.positionLimits} form={form}
            onTap={lineup.tap} onStats={setStatsOf} onSign={setSigningPos} auctionButton={auctionButton}
          />
        )}
        {(mobileTab === 'chips' || mobileTab === 'joker') && <div className="pb-24">{chipsPanel(mobileTab === 'joker')}</div>}
        {mobileTab === 'status' && (
          <div className="pb-24"><PlayerStatusList players={atRisk} onTap={lineup.tap} /></div>
        )}
      </div>

      {/* ── Computer ── the market opens over the side column. The fixed height keeps the pitch
          whole; while swapping, the bottom margin lets the bench scroll clear of the banner. */}
      <div className="hidden lg:flex" style={{ height: 'calc(100vh - 88px)', minHeight: 640, marginBottom: swapMode ? 80 : 0 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div className="flex shrink-0 items-center" style={{ borderBottom: '1px solid var(--rule)', background: 'var(--card)' }}>
            {[{ id: 'pitch', label: 'Pitch' }, { id: 'list', label: 'List' }].map(tab => (
              <button
                key={tab.id}
                onClick={() => setDesktopTab(tab.id)}
                className="relative px-6 py-3 text-[11px] font-black uppercase tracking-widest transition-all"
                style={{ fontFamily: BLACK, color: desktopTab === tab.id ? 'var(--accent)' : 'var(--mute)', background: 'transparent' }}
              >
                {tab.label}
                {desktopTab === tab.id && <div className="absolute bottom-0 left-0 right-0 h-[2px]" style={{ background: 'var(--accent)' }} />}
              </button>
            ))}
            <div data-testid="squad-budget-desktop" data-tour="squad-budget" style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 18, padding: '0 20px' }}>
              <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
                Squad <span style={{ fontFamily: BLACK, fontSize: 'var(--fs-body)', color: 'var(--text)' }}>{everyone.length}</span>/15
              </span>
              <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
                Budget <span style={{ fontFamily: BLACK, fontSize: 'var(--fs-body)', color: budgetLow ? 'var(--danger)' : 'var(--accent)' }}>€{budgetLeft}M</span>
              </span>
              <MarketButton testId="squad-market-btn-desktop" pendingCount={transfers.count} onClick={openMarket} style={{ alignSelf: 'center', margin: '8px 0 6px', minHeight: 38 }} />
            </div>
          </div>
          {!isMobile && pendingCard}
          <IncompleteBanner wide size={everyone.length} onOpenMarket={openMarket} />

          <div data-tour="my-team-pitch" className="flex-1 overflow-hidden flex">
            {desktopTab === 'pitch' ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  <PitchView
                    variant="desktop"
                    squad={team}
                    onPlayerClick={tapOnPitch}
                    pendingMarks={transfers.marks}
                    selectedPlayerId={selected?.id}
                    matchdayLabel={roundLabel}
                  />
                </div>
                {team.bench.length > 0 && <DesktopBench players={team.bench} selectedId={selected?.id} onTap={tapOnPitch} stripRef={benchRef} />}
              </div>
            ) : (
              <div className="flex-1 min-w-0 overflow-y-auto">
                <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid var(--rule)' }}>
                  <div style={{ fontFamily: BLACK, fontSize: 'var(--fs-body)', color: 'var(--paper)' }}>Squad List</div>
                  <button onClick={() => setShowRules(true)} title="Scoring & game rules" style={{ background: 'none', border: '1px solid var(--rule)', color: 'var(--mute)', fontFamily: BLACK, fontSize: 'var(--fs-micro)', width: 18, height: 18, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>?</button>
                </div>
                <DesktopSquadList
                  squad={squad} limits={cfg.positionLimits} squadSize={cfg.squadSize} selectedId={selected?.id} swapMode={swapMode}
                  onTap={lineup.tap} onStats={setStatsOf} onSign={setSigningPos}
                  flagMap={flagMap} onFlag={openForTrade} auctionButton={auctionButton}
                />
              </div>
            )}
          </div>
        </div>
        {isDesktop && (
          <SideColumn
            leagueId={leagueId} userId={user?.id} atRisk={atRisk} captain={captain} isPending={transfers.isPending}
            onTap={lineup.tap} onReplace={canReplace ? setReplacing : undefined} chipsPanel={chipsPanel}
          >
            {sideExtra}
          </SideColumn>
        )}
      </div>

      {/* ── What opens over it ── */}
      {selected && !swapMode && (
        <PlayerActionSheet
          selectedPlayer={selected}
          captainId={squad.captainId}
          selectedIsBench={isOnBench(selected)}
          saving={lineup.saving}
          squadStatsMap={form}
          benchCount={squad.bench.length}
          onClose={() => lineup.setSelected(null)}
          onOpenStats={setStatsOf}
          onMakeCaptain={lineup.makeCaptain}
          onSwap={lineup.startSwap}
          onReplace={canReplace && !transfers.isPending(selected.id) ? () => { setReplacing(selected); lineup.setSelected(null); } : undefined}
        />
      )}
      {statsOf && <PlayerStatsDashboard player={statsOf} ownershipPct={ownershipMap[statsOf.id]} onClose={() => setStatsOf(null)} />}
      {signingPos && (
        <PlayerPickerSheet
          position={signingPos}
          budget={squad.budget.current}
          takenMap={takenMap}
          isOwnedBy={isOwnedBy}
          onSelect={transfers.sign}
          onClose={() => setSigningPos(null)}
          tournamentId={tournamentId}
        />
      )}
      {replacing && (
        <PlayerPickerSheet
          position={replacing.position}
          budget={transfers.moneyLeft + Number(replacing.price)}
          takenMap={takenMap}
          isOwnedBy={isOwnedBy}
          onSelect={pickReplacement}
          onClose={() => setReplacing(null)}
          tournamentId={tournamentId}
          title={`Replace ${replacing.name}`}
          actionLabel="Pick"
          formMap={form}
          onlyAvailable
          excludeIds={transfers.basket.filter(i => i.type === 'buy').map(i => i.player.id)}
          blockReason={p => (transfers.clubIsFull(p, replacing) ? 'CLUB LIMIT' : null)}
          onBrowseMarket={replaceViaMarket}
        />
      )}
      {marketSheet}
      {swapMode && <SwapBanner player={selected} fromBench={isOnBench(selected)} onCancel={lineup.stopSwap} />}
    </div>
  );
}
