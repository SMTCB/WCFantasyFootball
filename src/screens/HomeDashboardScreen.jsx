import { LoadingRows } from '../components/Skeleton';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useClubhouseContext } from '../context/ClubhouseContext';
import { useSport } from '../context/SportContext';
import { useShowArchived } from '../hooks/useShowArchived';
import usePullToRefresh from '../hooks/usePullToRefresh';
import { useYourMove } from '../hooks/useYourMove';
import { YourMoveList } from '../components/YourMove';
import PullToRefreshIndicator from '../components/motion/PullToRefreshIndicator';
import { useViewport } from '../hooks/useViewport';
import { useLivePoints } from '../hooks/useLivePoints';
import { useMyLeaguePositions, summarisePositions } from '../hooks/useMyLeaguePositions';
import { ScoreTicker, HomeHeadline, LiveHero, NextDeadlineCard, WhereYouStand, AcrossYourClubhouses } from '../components/home/Matchday';
import { useRoomAcross, useRoomLatestByCircle, useUserNames } from '../hooks/useRoomPulse';
import { useCircleMembersAcross } from '../hooks/useCircleMembersAcross';
import { useHomeCompetitions } from '../hooks/useHomeCompetitions';
import FindOrCreatePanel from '../components/home/FindOrCreatePanel';
import HomeClubhouses from '../components/home/HomeClubhouses';
import { useHereNowAcross } from '../hooks/useHereNow';
import { useAuth } from '../hooks/useAuth';

// ── Main screen: the Matchday Home (MD-1) ────────────────────────────────────
// Headline across all your leagues, a live hero while one of your matches is on
// (else the next deadline), Your move labelled by clubhouse, "Where you stand",
// then the clubhouse cards and find/create. Beside "Where you stand", the latest
// Room lines from every clubhouse and who is in one right now (MD-10).
export default function HomeDashboardScreen() {
  const { myCircles, setActiveCircleId, searchClubhouses, joinCircleByCode, createCircle, loading, refresh } = useClubhouseContext();
  const { setActivePaddockId, setActivePlayerBoxId } = useSport();
  const navigate = useNavigate();
  const move = useYourMove();
  const { isMobile, isDesktop } = useViewport();
  const twoColumns = isDesktop;

  const [creatingClubhouse, setCreatingClubhouse] = useState(false);
  const findOrCreateRef = useRef(null);
  const { byCircle: compsByCircle, failed: compsFailed, loaded: compsLoaded, refresh: refreshCompetitions } = useHomeCompetitions(myCircles.map(c => c.id));
  const [showArchived, setShowArchived] = useShowArchived('ffl_show_archived_clubhouses');
  const archivedCount = myCircles.filter(c => c.archived).length;
  const visibleCircles = showArchived ? myCircles : myCircles.filter(c => !c.archived);
  const activeCircles = useMemo(() => myCircles.filter(c => !c.archived), [myCircles]);

  const live = useLivePoints();
  const refreshLive = live.refresh;
  const { positions, loading: positionsLoading, refresh: refreshPositions } = useMyLeaguePositions(activeCircles, compsByCircle);
  const summary = useMemo(() => summarisePositions(positions), [positions]);

  const { user } = useAuth();
  const activeIds = useMemo(() => activeCircles.map(c => c.id), [activeCircles]);
  const roomAcross = useRoomAcross(activeIds, { limit: 6 });
  const refreshAcross = roomAcross.refresh;
  const hereByCircle = useHereNowAcross(activeIds);
  const friendIdsHere = useMemo(() => {
    const ids = new Set();
    hereByCircle.forEach(set => set.forEach(id => { if (id !== user?.id) ids.add(id); }));
    return [...ids];
  }, [hereByCircle, user?.id]);
  const friendNames = useUserNames(friendIdsHere);
  const visibleIds = useMemo(() => visibleCircles.map(c => c.id), [visibleCircles]);
  const membersAcross = useCircleMembersAcross(visibleIds);
  const refreshMembers = membersAcross.refresh;
  const latestByCircle = useRoomLatestByCircle(visibleIds);
  const refreshLatest = latestByCircle.refresh;

  function openCreateClubhouse() {
    setCreatingClubhouse(true);
    findOrCreateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Pull-to-refresh reads/writes the shared #main-content scroll container
  // (AppLayout's mainRef) — this screen renders no scroll pane of its own.
  // The ref-population effect must commit before usePullToRefresh's effect
  // runs, so it's declared first.
  const mainContentRef = useRef(null);
  useEffect(() => { mainContentRef.current = document.getElementById('main-content'); }, []);

  const refreshDashboard = useCallback(async () => {
    await refresh();
    await Promise.all([
      refreshCompetitions(),
      refreshLive(),
      refreshPositions(),
    ]);
    refreshAcross();
    refreshMembers();
    refreshLatest();
  }, [refresh, refreshCompetitions, refreshLive, refreshPositions, refreshAcross, refreshMembers, refreshLatest]);

  const pullToRefresh = usePullToRefresh(mainContentRef, refreshDashboard);

  function enterClubhouse(circle) {
    setActiveCircleId(circle.id);
    navigate(`/clubhouse/${circle.id}`);
  }

  function enterCompetition(circle, item, sport) {
    setActiveCircleId(circle.id);
    if (sport === 'football') navigate(`/league/${item.id}`);
    else if (sport === 'f1') { setActivePaddockId(item.id); navigate(`/f1/${item.id}`); }
    // get_clubhouse_competitions returns player_boxes.id for tennis entries — a Player Box
    // is a container of tournaments, not a single tournament, so it routes through /tennis
    // (which reads the active box from SportContext), never directly to /tennis/tournament/:id.
    else { setActivePlayerBoxId(item.id); navigate('/tennis'); }
  }

  function openPosition(p) {
    enterCompetition({ id: p.circleId }, { id: p.leagueId }, p.sport);
  }

  const circleNames = useMemo(() => Object.fromEntries(myCircles.map(c => [c.id, c.name])), [myCircles]);
  // Football league id → clubhouse name, for the live hero's league chips.
  const circleByLeague = useMemo(() => {
    const out = {};
    for (const c of myCircles) for (const l of (compsByCircle[c.id]?.football ?? [])) out[l.id] = c.name;
    return out;
  }, [myCircles, compsByCircle]);
  const positionByLeague = useMemo(
    () => Object.fromEntries(positions.filter(p => p.sport === 'football').map(p => [p.leagueId, p])),
    [positions],
  );

  const liveLeagues = useMemo(
    () => live.leagues.filter(l => l.hasLive).sort((a, b) => b.liveCount - a.liveCount),
    [live.leagues],
  );
  const liveLeagueIds = useMemo(() => new Set(liveLeagues.map(l => l.leagueId)), [liveLeagues]);
  const liveByLeague = useMemo(() => Object.fromEntries(live.leagues.map(l => [l.leagueId, l])), [live.leagues]);
  const deadlineLeagues = useMemo(() => {
    const ids = new Set(live.nextDeadline?.leagueIds ?? []);
    return positions.filter(p => p.sport === 'football' && ids.has(p.leagueId));
  }, [live.nextDeadline, positions]);

  const headlineReady = compsLoaded && !positionsLoading && !(compsFailed.size > 0 && positions.length === 0);
  const gutter = isMobile ? 16 : 24;

  const hero = liveLeagues.length > 0 ? (
    <LiveHero
      leagues={liveLeagues}
      fixtures={live.liveFixtures}
      positionByLeague={positionByLeague}
      circleByLeague={circleByLeague}
      isMobile={isMobile}
    />
  ) : live.nextDeadline ? (
    <NextDeadlineCard nextDeadline={live.nextDeadline} leagues={deadlineLeagues} onOpen={openPosition} />
  ) : null;

  const standings = (
    <WhereYouStand positions={positions} liveLeagueIds={liveLeagueIds} onOpen={openPosition} />
  );

  const hereNow = activeCircles
    .map(c => ({
      circleId: c.id,
      circleName: c.name,
      names: [...(hereByCircle.get(c.id) ?? [])].filter(id => id !== user?.id).map(id => friendNames.get(id)).filter(Boolean),
    }))
    .filter(h => h.names.length > 0);
  const hasAcross = roomAcross.items.length > 0 || hereNow.length > 0;
  const across = hasAcross && (
    <AcrossYourClubhouses
      items={roomAcross.items}
      here={hereNow}
      circleNames={circleNames}
      onOpen={(circleId, msgId) => {
        setActiveCircleId(circleId);
        navigate(`/clubhouse/${circleId}?tab=room${msgId ? `&msg=${msgId}` : ''}`);
      }}
    />
  );

  const clubhouses = myCircles.length > 0 && (
    <HomeClubhouses
      circles={visibleCircles}
      archived={archivedCount}
      showArchived={showArchived}
      onShowArchived={() => setShowArchived(v => !v)}
      isMobile={isMobile}
      onStartOrJoin={openCreateClubhouse}
      card={circle => ({
        comps: compsByCircle[circle.id],
        onRetry: compsFailed.has(circle.id) && !compsByCircle[circle.id] ? refreshCompetitions : null,
        members: membersAcross.byCircle ? (membersAcross.byCircle.get(circle.id) ?? []) : null,
        meId: user?.id,
        hereIds: hereByCircle.get(circle.id),
        latest: latestByCircle.byCircle.get(circle.id) ?? null,
        positions: positions.filter(p => p.circleId === circle.id),
        liveByLeague,
        onEnter: () => enterClubhouse(circle),
        onEnterCompetition: enterCompetition,
        onOpenRoom: (msgId, line) => {
          setActiveCircleId(circle.id);
          // A new-edition line opens the Paper itself; its back button returns to The Room.
          if (line?.betRef?.event === 'edition') { navigate(`/clubhouse/${circle.id}?tab=frontrow&from=room`); return; }
          navigate(`/clubhouse/${circle.id}?tab=room${msgId ? `&msg=${msgId}` : ''}`);
        },
      })}
    />
  );

  const findPanel = (
    <div ref={findOrCreateRef} style={{ marginBottom: 28, scrollMarginTop: 20 }}>
      <h2 style={{ margin: '0 0 12px', fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--paper)' }}>
        {myCircles.length > 0 ? 'Find another Clubhouse' : 'Get started'}
      </h2>
      <FindOrCreatePanel
        searchClubhouses={searchClubhouses}
        joinCircleByCode={joinCircleByCode}
        createCircle={createCircle}
        creating={creatingClubhouse}
        setCreating={setCreatingClubhouse}
      />
    </div>
  );

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', paddingBottom: 40 }}>
      <PullToRefreshIndicator progress={pullToRefresh.progress} refreshing={pullToRefresh.refreshing} />
      <ScoreTicker fixtures={live.liveFixtures} />

      <div style={{ maxWidth: 1180, margin: '0 auto', padding: `${isMobile ? 4 : 24}px ${gutter}px 0` }}>
        {loading && myCircles.length === 0 ? (
          <div style={{ padding: '24px 0' }}><LoadingRows rows={4} /></div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0, minHeight: isMobile ? 120 : 160 }}>
                {headlineReady && (
                  <HomeHeadline
                    summary={summary}
                    clubhouseCount={activeCircles.length}
                    liveLeagueCount={liveLeagues.length}
                    isMobile={isMobile}
                  />
                )}
              </div>
              <button
                onClick={openCreateClubhouse}
                title="Create a Clubhouse"
                aria-label="Create a Clubhouse"
                style={{
                  flexShrink: 0, marginTop: isMobile ? 14 : 0, width: 'var(--tap)', height: 'var(--tap)', borderRadius: '50%',
                  background: 'var(--accent-soft)', border: '1px solid var(--rule)',
                  color: 'var(--accent)', fontSize: 'var(--fs-heading)', fontWeight: 700, lineHeight: 1,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                +
              </button>
            </div>

            {twoColumns && (positions.length > 0 || hasAcross) ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 340px', gap: 28, alignItems: 'start', marginTop: 20 }}>
                <div style={{ minWidth: 0 }}>
                  {hero && <div style={{ marginBottom: 28 }}>{hero}</div>}
                  <YourMoveList move={move} circleNames={circleNames} />
                  {clubhouses}
                  {findPanel}
                </div>
                <aside style={{ position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {positions.length > 0 && standings}
                  {across}
                </aside>
              </div>
            ) : (
              <div style={{ marginTop: 16 }}>
                {hero && <div style={{ marginBottom: 24 }}>{hero}</div>}
                <YourMoveList move={move} circleNames={circleNames} />
                {positions.length > 0 && <div style={{ marginBottom: 28 }}>{standings}</div>}
                {across && <div style={{ marginBottom: 28 }}>{across}</div>}
                {clubhouses}
                {findPanel}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
