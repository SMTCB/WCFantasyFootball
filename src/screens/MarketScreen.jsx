import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/UiIcons';
import { buildFixtureInfo, formatFixtureStatus } from '../lib/players';
import { teamAfter, whyNot, transferCost } from '../lib/marketRules';
import { marketList } from '../lib/marketFilters';
import { useTransferBasket, moneyAfter } from '../lib/transferBasket';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { useMarket } from '../hooks/useMarket';
import { useMarketFilters } from '../hooks/useMarketFilters';
import { useAutoFill } from '../hooks/useAutoFill';
import { useTransfer } from '../hooks/useTransfer';
import { useTransferWindow } from '../hooks/useTransferWindow';
import { useRelaxationState } from '../hooks/useRelaxationState';
import { useEliminatedClubs } from '../hooks/useEliminatedClubs';
import { useLeagueOwnership } from '../hooks/useLeagueOwnership';
import { usePlayerCards } from '../hooks/usePlayerCards';
import { usePlayerStats } from '../hooks/usePlayerStats';
import { usePlayerScoreDetail } from '../hooks/usePlayerScoreDetail';
import ErrorState from '../components/ui/ErrorState';
import ConfirmModal from '../components/ConfirmModal';
import ScoringInfoModal from '../components/ScoringInfoModal';
import TransferWindowBanner from '../components/TransferWindowBanner';
import RelaxationBanner from '../components/RelaxationBanner';
import WishlistDraftBanner from '../components/WishlistDraftBanner';
import PlayerStatsDashboard from '../components/player/PlayerStatsDashboard';
import MarketTop from '../components/market/MarketTop';
import MarketFilters from '../components/market/MarketFilters';
import MarketRow from '../components/market/MarketRow';

/**
 * The market: a sheet over My team (S31, MD-12), opened by MarketPanel; `/market` leads there
 * (S32, MD-13). Nothing is saved here: signings and sales go to the shared basket, which the
 * manager confirms.
 */
export default function MarketScreen({ leagueId, initialPos = null }) {
  const [attempt, setAttempt] = useState(0);
  return <Market key={`${leagueId}-${attempt}`} leagueId={leagueId} initialPos={initialPos} onRetry={() => setAttempt(n => n + 1)} />;
}

function Market({ leagueId, initialPos, onRetry }) {
  const market = useMarket(leagueId);
  if (market.status === 'loading') return <Loading />;
  if (market.status === 'failed') return <ErrorState title="Could not load the market" onRetry={onRetry} />;
  return <OpenMarket leagueId={leagueId} initialPos={initialPos} market={market} />;
}

function OpenMarket({ leagueId, initialPos, market }) {
  const { players, squad, round, cfg } = market;
  const { tournamentId } = cfg;
  const isDraft = cfg.format === 'noduplicate';
  const { user } = useAuth();
  const { show: showToast } = useToast();
  const [basket, setBasket] = useTransferBasket(leagueId);
  const { filters, change, showEveryone } = useMarketFilters(initialPos);
  const [confirm,  setConfirm]  = useState(null);
  const [rules,    setRules]    = useState(false);
  const [numbersOf, setNumbersOf] = useState(null); // whose full numbers are open

  const transferWindow = useTransferWindow(leagueId);
  const { takenMap, takenMapError, takenByAll, isTaken } = useTransfer(leagueId);
  const relaxation   = useRelaxationState(leagueId);
  const knockedOut   = useEliminatedClubs(leagueId, tournamentId);
  const cards        = usePlayerCards(tournamentId);
  const { ownershipMap } = useLeagueOwnership(leagueId);
  const { statsMap, minutesMap } = usePlayerStats(tournamentId);
  const { expandedPlayerId, playerDetails, togglePanel } = usePlayerScoreDetail();

  // Like process-transfer: who never had a complete team may go on building it, also when the
  // market is closed, and pays no points.
  const building = !squad?.initial_build_complete;
  const locked   = transferWindow.status === 'upcoming' && !!squad && squad.initial_build_complete !== false;

  // My team as it will be once the pending changes are confirmed.
  const mine  = useMemo(() => new Set(squad?.players), [squad]);
  const team  = useMemo(() => teamAfter(mine, basket, players), [mine, basket, players]);
  const money = moneyAfter(basket, squad?.budget_remaining ?? cfg.budgetTotal);
  const pendingOf = id => basket.find(b => b.player.id === id)?.type;

  const othersWith = id => takenByAll(id).filter(o => o.userId !== user?.id);
  // A draft league shares a player only while the rule is relaxed. null: with everyone.
  const mayShare = relaxation.repeatsAllowed ?? Infinity;
  const limits = {
    team, money, knockedOut, limits: cfg.positionLimits, squadSize: cfg.squadSize, clubCap: market.clubCap,
    takenFrom: id => isDraft && othersWith(id).length > mayShare,
  };

  const shown = marketList(players, filters, {
    mine, knockedOut, isTaken, statsMap, minutesMap,
    canSign: p => team.ids.has(p.id) || [null, 'full'].includes(whyNot(p, limits)),
  });
  const clubs = useMemo(() => [...new Set(players.map(p => p.club).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [players]);

  const unlimited = isDraft || building || !!market.freeBecause || transferWindow.windowType === 'unlimited';
  const buys = basket.filter(b => b.type === 'buy').length;
  const cost = transferCost({
    used: squad?.round_transfers?.[round] ?? 0, paid: squad?.penalty_transfers?.[round] ?? 0,
    buys, perRound: market.perRound, penalty: market.penalty,
  });

  const add  = useCallback((type, player) => setBasket(prev => (prev.some(b => b.player.id === player.id) ? prev : [...prev, { type, player }])), [setBasket]);
  const undo = id => setBasket(prev => prev.filter(b => b.player.id !== id));
  const sell = (player) => {
    if (squad.captain_id !== player.id) { add('sell', player); return; }
    setConfirm({
      title:        `Add ${player.name} to basket?`,
      body:         `€${player.price}M will be credited when transfers are confirmed.`,
      warning:      'This player is your captain — selling them removes the armband.',
      confirmLabel: 'Add to basket',
      danger:       true,
      onConfirm:    () => add('sell', player),
    });
  };

  const addBuy = useCallback(player => add('buy', player), [add]);
  const { handleAutoFill, autoFilling, autoFillMsg } = useAutoFill(leagueId, squad, takenMap, addBuy, cfg, basket, relaxation);
  useEffect(() => {
    if (autoFillMsg) showToast(autoFillMsg, autoFillMsg.startsWith('Added') ? 'success' : 'warning', 6000);
  }, [autoFillMsg, showToast]);

  return (
    <div className="bg-bg">
      {confirm && <ConfirmModal {...confirm} onCancel={() => setConfirm(null)} />}
      {takenMapError && (
        <div className="flex items-center gap-3 px-5 py-3" style={{ background: 'rgba(240,58,58,0.10)', borderBottom: '1px solid rgba(240,58,58,0.25)' }}>
          <span style={{ color: 'var(--danger)', fontSize: 'var(--fs-body)' }}><Icon name="warning" /> {takenMapError}</span>
        </div>
      )}
      <TransferWindowBanner
        {...transferWindow}
        isDraftLeague={isDraft}
        noPenaltyReason={building ? 'Unlimited transfers · squad still building' : market.freeBecause && `Unlimited transfers · ${market.freeBecause}`}
      />
      <RelaxationBanner show={isDraft && !relaxation.loading && relaxation.repeatsAllowed === 1} />
      <WishlistDraftBanner leagueId={leagueId} icon={Icon} />

      <div style={{ position: 'relative', zIndex: 60, background: 'var(--card)', borderLeft: '4px solid var(--sport-marker, var(--accent))', borderBottom: '1px solid var(--rule)' }}>
        <MarketTop
          team={team}
          squadSize={cfg.squadSize}
          limits={cfg.positionLimits}
          transfers={round && !locked ? { ...cost, unlimited, points: unlimited ? 0 : cost.points, estimate: !unlimited && buys > 0 } : null}
          money={money}
          pending={basket.length > 0}
          locked={locked}
          filling={autoFilling}
          fillMsg={autoFillMsg}
          onFill={handleAutoFill}
          onRules={() => setRules(true)}
        />
        <MarketFilters
          filters={filters}
          change={change}
          clubs={clubs}
          has={{ knockedOut: knockedOut.size > 0, owners: isDraft, stats: Object.keys(statsMap).length > 0 }}
          team={team}
          limits={cfg.positionLimits}
        />
      </div>

      <div data-tour="market-player-list" className="pb-24 lg:pb-6">
        {shown.map(p => (
          <MarketRow
            key={p.id}
            player={p}
            owned={mine.has(p.id)}
            pending={pendingOf(p.id)}
            why={mine.has(p.id) ? null : whyNot(p, limits)}
            owners={isDraft ? othersWith(p.id) : []}
            locked={locked}
            knockedOut={knockedOut.has(p.club)}
            tooExpensive={p.price > money}
            isDraft={isDraft}
            isCaptain={squad?.captain_id === p.id}
            isJoker={market.jokerId === p.id}
            intel={p.intel.status === 'fit' ? { ...p.intel, ...cards.get(p.id) } : p.intel}
            match={formatFixtureStatus(buildFixtureInfo(p, market.fixtures))}
            rounds={statsMap[p.id]}
            open={expandedPlayerId === p.id}
            detail={playerDetails[p.id]}
            onToggle={() => togglePanel(p.id)}
            onBuy={() => add('buy', p)}
            onSell={() => sell(p)}
            onUndo={() => undo(p.id)}
            onStats={() => setNumbersOf(p)}
          />
        ))}
        {shown.length === 0 && (
          <div className="p-12 text-center">
            <div className="fk-mono mb-3" style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>No results</div>
            <p className="text-sm font-medium mb-4" style={{ color: 'var(--mute)' }}>No player fits your search and filters.</p>
            <button type="button" className="ffl-btn ffl-btn--primary ffl-btn--md" onClick={showEveryone}>Show all players</button>
          </div>
        )}
      </div>

      <div className="px-5 py-3 text-center" style={{ borderTop: '1px solid var(--rule)' }}>
        <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--mute)', fontFamily: 'Archivo, sans-serif' }}>
          Max {market.clubCap} per club · Max {cfg.squadSize} players · €{cfg.budgetTotal}M budget
        </span>
      </div>
      {rules && <ScoringInfoModal onClose={() => setRules(false)} />}
      {numbersOf && <PlayerStatsDashboard player={numbersOf} ownershipPct={ownershipMap[numbersOf.id]} onClose={() => setNumbersOf(null)} />}
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading market" className="divide-y divide-border">
      {[1, 2, 3, 4, 5].map(i => (
        <div key={i} className="flex items-center gap-3 px-5 py-4">
          <div className="w-11 h-11 rounded-full animate-shimmer shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-32 rounded animate-shimmer" />
            <div className="h-2.5 w-20 rounded animate-shimmer" />
          </div>
          <div className="w-16 h-8 rounded animate-shimmer" />
        </div>
      ))}
    </div>
  );
}
