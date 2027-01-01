import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useBetActions } from '../hooks/useBetActions';
import { useBetsScreen } from '../hooks/useBetsScreen';
import { useP2PStreak } from '../hooks/useP2PStreak';
import { useWallet } from '../hooks/useWallet';
import { useIsMobile } from '../hooks/useViewport';
import { LoadingRows } from '../components/Skeleton';
import BetThread from '../components/BetThread';
import ErrorState from '../components/ui/ErrorState';
import { BetRows, MoveCard } from '../components/bets/BetCards';
import BetComposer from '../components/bets/BetComposer';
import BetForms from '../components/bets/BetForms';
import BetsHeader from '../components/bets/BetsHeader';
import CoinsCard from '../components/bets/CoinsCard';
import { HEAD } from '../components/bets/look';
import { Btn, Empty, ScoreLine, SectionHead } from '../components/bets/pieces';

const NEWEST = 6; // settled bets shown at first

// The Bets screen (MD-8): every bet across every clubhouse, in four plain groups:
// waiting on you, live now, waiting for a result, settled. A sentence composer on
// top, the bet's conversation on the right (full screen on phone).
export default function BetsScreen() {
  const { user } = useAuth();
  const userId = user?.id;
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const bets = useBetsScreen(user);
  const { circles, bettingIds, lists, clubName, totals } = bets;
  const { wallet, refetch: refetchWallet } = useWallet(userId);
  const { streak } = useP2PStreak(userId);
  const actions = useBetActions({ duels: bets.duels, groups: bets.groups, userId, clubName, refetchWallet: () => refetchWallet(true) });
  const { busy, act, openNew } = actions;

  // Other pages can ask for one clubhouse (?circle=), one person (?opponent=), a new bet for everyone (?new=1)
  // or, after a bet link, the question of the bet just taken (?bet=).
  const [params, setParams] = useSearchParams();
  const [asked] = useState(() => Object.fromEntries(params));
  const newBetIn = asked.new === '1' ? [asked.circle, bets.activeCircleId].find(id => bettingIds.includes(id)) ?? bettingIds[0] : null;
  useEffect(() => {
    if (newBetIn) openNew('group', { circleId: newBetIn });
  }, [newBetIn, openNew]);
  useEffect(() => {
    if (params.size) setParams({}, { replace: true }); // so going back or reloading does not ask again
  }, [params, setParams]);

  const toAnswer = useRef(asked.bet);
  useEffect(() => {
    const taken = toAnswer.current && lists.live.find(e => e.key === `b-${toAnswer.current}`);
    if (!taken) return;
    toAnswer.current = null;
    act('answer', taken.item);
  }, [lists.live, act]);

  const [picked, setFilter] = useState(asked.circle ?? 'all');
  const [allSettled, setAllSettled] = useState(false);
  const [selectedKey, setSelectedKey] = useState(null);
  const [threadOpen, setThreadOpen] = useState(false); // phone: full-screen thread
  const composerRef = useRef(null);

  const page = { background: 'var(--bg)', minHeight: '100%', padding: isMobile ? '14px 16px 96px' : '22px 26px 40px', boxSizing: 'border-box' };
  if (circles.length === 0) {
    return (
      <div style={page}>
        <h1 style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--paper)', margin: '0 0 8px' }}>Bets</h1>
        {bets.clubs.loading ? <LoadingRows rows={4} />
          : bets.clubs.failed ? <ErrorState title="Could not load your Clubhouses" onRetry={bets.clubs.retry} />
          : (
            <Empty>
              Bets happen inside a clubhouse. Join one or start your own, then bet your friends from here.
              <div style={{ marginTop: 10 }}><Btn kind="gold" onClick={() => navigate('/clubhouse')}>Find a clubhouse</Btn></div>
            </Empty>
          )}
      </div>
    );
  }

  const filter = circles.some(c => c.id === picked) ? picked : 'all';
  const [waiting, live, result, settled] = [lists.waiting, lists.live, lists.result, lists.settled].map(l => (filter === 'all' ? l : l.filter(e => e.circleId === filter)));
  const open = [...lists.waiting, ...lists.live, ...lists.result];
  const everyEntry = [...open, ...lists.settled];

  // Desktop shows a thread beside the lists: the first open bet, until I pick another.
  const first = isMobile ? null : waiting[0] ?? live[0] ?? result[0];
  const selected = everyEntry.find(e => e.key === selectedKey) ?? first ?? null;
  const openThread = entry => {
    setSelectedKey(entry.key);
    if (isMobile) setThreadOpen(true);
  };

  const duel = selected?.kind === 'challenge' ? selected : null;
  const thread = selected && {
    circleId: selected.circleId, userId, betRef: selected.thread,
    header: duel && (
      <>
        {duel.item.bet_type === 'gw_total' && <ScoreLine totals={duel.totals ?? totals.get(duel.item.id)} theirName={duel.other} />}
        <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginTop: 6 }}>
          {duel.stake} from {duel.other} · {duel.stake} from you · winner gets {duel.stake * 2}
        </div>
      </>
    ),
    actions: selected.actions?.length
      ? selected.actions.map(a => <Btn key={a.label} kind={a.kind} onClick={() => act(a.does, selected.item, a.chosen)} disabled={busy}>{a.label}</Btn>)
      : null,
  };

  const each = { showCircle: circles.length > 1 && filter === 'all', busy, onAct: act };
  const rows = { ...each, circleName: clubName, activeKey: isMobile ? null : selected?.key, onOpen: openThread };
  const nothing = text => (bets.failed ? null : text); // an unread list is not an empty one

  return (
    <div style={page}>
      <BetsHeader circles={circles} waiting={lists.waiting.length} inPlay={lists.live.length} record={bets.record} streak={streak} wallet={wallet}
        ready={!bets.loading && !bets.failed} openIn={id => open.filter(e => e.circleId === id).length}
        filter={filter} onFilter={setFilter} onWallet={() => navigate('/wallet')} isMobile={isMobile} />

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1fr) 340px', gap: 20, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
          {!bets.oneTapReady ? <LoadingRows rows={2} /> : <BetComposer circles={circles} defaultCircleId={filter !== 'all' ? filter : bets.activeCircleId} defaultOpponentId={asked.opponent} userId={userId}
            balance={wallet?.balance} busy={busy} inputRef={composerRef} onPut={actions.put} oneTap={bets.oneTap} onTable={actions.putOnTable} onRound={actions.putRound}
            onTemplate={(key, { circleId, opponentId, stakeCoins }) => (key === 'gw'
              ? openNew('duel', { betType: 'gw_total', circleId, opponentId, stakeCoins })
              : openNew('group', { circleId }))} />}

          {bets.failed && !bets.loading && <ErrorState title="Could not load all your bets" onRetry={bets.retry} />}
          {bets.loading ? <LoadingRows rows={4} /> : (
            <>
              <section aria-label="Waiting on you">
                <SectionHead title="Waiting on you" count={waiting.length} />
                {waiting.length === 0 ? !bets.failed && <Empty>Nothing needs you right now.</Empty> : (
                  <div style={isMobile
                    ? { display: 'grid', gridAutoFlow: 'column', gridAutoColumns: waiting.length > 1 ? '86%' : '100%', gap: 10, overflowX: 'auto', scrollSnapType: 'x mandatory', paddingBottom: 4 }
                    : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
                    {waiting.map(e => <MoveCard key={e.key} entry={e} circleName={clubName(e.circleId)} onTalk={() => openThread(e)} {...each} />)}
                  </div>
                )}
              </section>

              <section aria-label="Live now">
                <SectionHead title="Live now" count={live.length} tone="live" />
                <BetRows entries={live} empty={nothing('Nothing in play.')} {...rows} />
              </section>

              <section aria-label="Waiting for a result">
                <SectionHead title="Waiting for a result" count={result.length} />
                <BetRows entries={result} empty={nothing('Nothing waiting for a result.')} {...rows} />
              </section>

              <section aria-label="Settled">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <SectionHead title="Settled" />
                  <Btn kind="link" small onClick={() => navigate('/my-bets')}>All history →</Btn>
                </div>
                <BetRows entries={allSettled ? settled : settled.slice(0, NEWEST)} empty={nothing('Nothing settled yet.')} {...rows} />
                {!allSettled && settled.length > NEWEST && <Btn kind="link" small onClick={() => setAllSettled(true)}>Show all {settled.length}</Btn>}
              </section>

              <div style={{ border: '1px dashed var(--rule)', borderRadius: 'var(--radius)', padding: '12px 14px', fontSize: 'var(--fs-label)', color: 'var(--text2)', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ flex: 1, minWidth: 200 }}>League bets stay inside each league until the season ends. You'll find them on the league's Bets tab.</span>
                <Btn kind="link" small onClick={() => navigate('/league')}>Open it →</Btn>
              </div>
            </>
          )}
        </div>

        {!isMobile && (
          <aside style={{ position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {thread ? <div style={{ height: 460 }}><BetThread key={selected.key} variant="panel" {...thread} /></div> : <Empty>Pick a bet to talk about it.</Empty>}
            <CoinsCard wallet={wallet} onHistory={() => navigate('/wallet')} />
          </aside>
        )}
      </div>

      {isMobile && createPortal(
        <button type="button"
          onClick={() => {
            composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            composerRef.current?.focus({ preventScroll: true });
          }}
          style={{ position: 'fixed', right: 16, bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))', zIndex: 40, minHeight: 48, padding: '0 18px', borderRadius: 100, border: 'none', background: 'var(--gold)', color: 'var(--on-accent)', fontWeight: 700, fontSize: 'var(--fs-body)', boxShadow: '0 6px 20px rgba(0,0,0,.18)', cursor: 'pointer' }}>
          + New bet
        </button>, document.body,
      )}
      {isMobile && threadOpen && thread && <BetThread key={selected.key} {...thread} onClose={() => setThreadOpen(false)} />}

      <BetForms actions={actions} duels={bets.duels} groups={bets.groups} userId={userId} wallet={wallet} clubName={clubName} oneTap={bets.oneTap} />
    </div>
  );
}
