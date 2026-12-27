import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useClubhouseContext } from '../context/ClubhouseContext';
import { useSport } from '../context/SportContext';
import { useAuth } from '../hooks/useAuth';
import { useBetRecords } from '../hooks/useBetRecords';
import { useHereNow } from '../hooks/useHereNow';
import { useMyLeaguePositions, summarisePositions } from '../hooks/useMyLeaguePositions';
import { useRoomPulse } from '../hooks/useRoomPulse';
import { useIsDesktop } from '../hooks/useViewport';
import { useWallet } from '../hooks/useWallet';
import { useYourMove } from '../hooks/useYourMove';
import { clubhouseLine, noticeText } from '../lib/clubhouseText';
import ClubhouseRoom from '../components/clubhouse/ClubhouseRoom';
import ClubhousePaper from '../components/clubhouse/ClubhousePaper';
import ClubhouseInviteModal from '../components/ClubhouseInviteModal';
import NotificationBell from '../components/NotificationBell';
import { LoadingRows } from '../components/Skeleton';
import { YourMoveLine } from '../components/YourMove';
import ClubhouseHeader from '../components/clubhouse/ClubhouseHeader';
import ClubhouseLeagues from '../components/clubhouse/ClubhouseLeagues';
import ClubhouseLobby from '../components/clubhouse/ClubhouseLobby';
import ClubhousePeople from '../components/clubhouse/ClubhousePeople';
import ClubhouseSettings from '../components/clubhouse/ClubhouseSettings';
import TabStrip from '../components/shared/TabStrip';
import ErrorState from '../components/ui/ErrorState';

const BODY = { fontFamily: 'Archivo, sans-serif' };
const MAIN_TABS = [
  { key: 'room',    label: 'The Room' },
  { key: 'leagues', label: 'Leagues' },
  { key: 'people',  label: 'People' },
];
// Old links still land on the right tab. The paper ('frontrow') and 'settings' are not in the strip.
const TAB_OF = { room: 'room', chat: 'room', people: 'people', members: 'people', frontrow: 'frontrow', settings: 'settings' };

/** Opens the Clubhouse in the address, and joins the one of an invite link (?circleCode=). Returns what to tell. */
function useClubhouseAddress(club) {
  const { circleId } = useParams();
  const [searchParams] = useSearchParams();
  const code = searchParams.get('circleCode');
  const navigate = useNavigate();
  const [said, setSaid] = useState(null); // { text, bad }
  const handledCode = useRef(null);
  const { myCircles, loading, activeCircleId, setActiveCircleId, joinCircleByCode } = club;

  // JoinClubhouseRoute (App.jsx) brings a shared link here, however many Clubhouses I am in.
  useEffect(() => {
    if (!code || handledCode.current === code) return;
    handledCode.current = code;
    setSaid({ text: 'Joining Clubhouse…' });
    joinCircleByCode(code)
      .then(id => { setSaid(null); navigate(`/clubhouse/${id}`, { replace: true }); })
      .catch(err => {
        setSaid({ bad: true, text: err.message === 'INVALID_CODE' ? 'That invite code was not found — check and try again.' : err.message });
        navigate('/clubhouse', { replace: true });
      });
  }, [code, joinCircleByCode, navigate]);

  useEffect(() => {
    if (code) return;
    if (!circleId) {
      if (activeCircleId) navigate(`/clubhouse/${activeCircleId}`, { replace: true });
    } else if (circleId !== activeCircleId) {
      const known = !loading && myCircles.length > 0;
      if (!known || myCircles.some(c => c.id === circleId)) setActiveCircleId(circleId);
      else {
        setSaid({ bad: true, text: 'You are not in that Clubhouse. Ask for an invite to get in.' });
        navigate(`/clubhouse/${activeCircleId}`, { replace: true });
      }
    }
  }, [code, circleId, activeCircleId, myCircles, loading, setActiveCircleId, navigate]);

  return [said, () => setSaid(null)];
}

export default function ClubhouseScreen() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { setActivePaddockId, setActivePlayerBoxId } = useSport();
  const club = useClubhouseContext();
  const { activeCircle, activeCircleId, competitions, members } = club;
  const isDesktop = useIsDesktop();
  const isOwner = activeCircle?.role === 'owner';
  const [addressSaid, closeSaid] = useClubhouseAddress(club);

  const { wallet } = useWallet(user?.id);
  const move = useYourMove(activeCircleId);
  const records = useBetRecords(activeCircleId);

  // MD-5: being on this screen marks you as here now; everyone's dot comes from the same channel.
  const presentIds = useHereNow(activeCircleId, { track: true });
  const hereIds = useMemo(() => new Set([...presentIds, user?.id].filter(Boolean)), [presentIds, user?.id]);
  // MD-4: the newest Room line (not a bet notice) pops up over its sender on the table.
  const latest = useRoomPulse(activeCircleId, { limit: 4 }).messages.find(m => m.kind !== 'bet_activity') ?? null;
  const { positions } = useMyLeaguePositions(
    useMemo(() => (activeCircle ? [activeCircle] : []), [activeCircle]),
    useMemo(() => (activeCircleId ? { [activeCircleId]: competitions } : {}), [activeCircleId, competitions]),
  );

  const [picked, setTab] = useState(() => TAB_OF[searchParams.get('tab')] ?? 'leagues');
  const tab = picked === 'settings' && !isOwner ? 'leagues' : picked;
  // The paper goes back to where it was opened from.
  const [paper, setPaper] = useState({ from: searchParams.get('from') === 'room' ? 'room' : 'leagues', date: null });
  const openPaper = (from, date = null) => { setPaper({ from, date }); setTab('frontrow'); };
  // A notice about a friend opens the Room on that exact message.
  const [focusMsg, setFocusMsg] = useState(() => searchParams.get('msg'));
  const clearFocus = useCallback(() => setFocusMsg(null), []);
  const [showInvite, setShowInvite] = useState(false);
  // The Room lines up under these tabs when it opens (owner 2026-11-21)
  const tabsRef = useRef(null);

  const openNotice = n => {
    if (n.type === 'frontpage_edition') openPaper('leagues', n.payload?.edition_date);
    else if (n.payload?.message_id) { setFocusMsg(n.payload.message_id); setTab('room'); }
    else navigate(n.source_type?.startsWith('p2p_') ? '/bets' : `/league/${n.source_id}`);
  };
  const enter = league => {
    if (league.sport === 'f1') { setActivePaddockId(league.id); navigate(`/f1/${league.id}`); }
    // A Player's Box holds many tournaments, so it opens /tennis, which reads the box from SportContext.
    else if (league.sport === 'tennis') { setActivePlayerBoxId(league.id); navigate('/tennis'); }
    else navigate(`/league/${league.id}`);
  };

  const chat = { circleId: activeCircleId, members, activeCircle, feed: club.feed, onEnterLeague: enter };
  const yourMove = <YourMoveLine move={move} coinsOnTable={wallet?.escrow ?? 0} onWallet={() => navigate('/wallet')} />;
  const back = tab === 'frontrow' && paper.from === 'room' ? ['room', '← Back to The Room'] : ['leagues', '← Back to Leagues'];

  let body;
  if (club.loading) body = <div style={{ padding: '24px 0' }}><LoadingRows rows={4} /></div>;
  else if (club.error && !club.myCircles.length) body = <ErrorState title="Could not load your Clubhouses" onRetry={club.refresh} />;
  else if (!club.myCircles.length) body = <ClubhouseLobby createCircle={club.createCircle} joinCircleByCode={club.joinCircleByCode} />;
  else body = (
    <>
      <div ref={tabsRef}><TabStrip variant="underline" tabs={MAIN_TABS} active={tab} onTab={setTab} /></div>

      {(tab === 'frontrow' || tab === 'settings') && (
        <div style={{ padding: '10px 16px 0' }}>
          <button onClick={() => setTab(back[0])} style={{ minHeight: 'var(--tap)', background: 'transparent', border: 'none', color: 'var(--accent)', ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer' }}>{back[1]}</button>
        </div>
      )}
      {tab === 'frontrow' && <ClubhousePaper circleId={activeCircleId} circleName={activeCircle?.name} isOwner={isOwner} members={members} date={paper.date} />}

      {tab === 'room' && (
        <>
          {yourMove}
          <ClubhouseRoom {...chat} layout="full" onOpenPaper={() => openPaper('room')} anchorRef={tabsRef} focusMessageId={focusMsg} onFocusDone={clearFocus} />
        </>
      )}

      {tab === 'leagues' && (
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          <ClubhouseLeagues
            circleId={activeCircleId} status={club.circleStatus} leagues={competitions} members={members} positions={positions}
            onRetry={club.refreshCompetitions}
            onEnter={enter}
            onBet={() => navigate(`/bets?new=1&circle=${activeCircleId}`)}
            onInvite={() => setShowInvite(true)}
            onRoom={() => setTab('room')}
            onCreate={club.openNewCompetitionFlow}
            onPaper={() => openPaper('leagues')}
            onDigest={() => navigate('/recap')}
          >
            {yourMove}
          </ClubhouseLeagues>
          {/* On a computer the Room stays beside the leagues; a phone has its tab. */}
          {isDesktop && (
            <div style={{ width: 330, flexShrink: 0, borderLeft: '1px solid var(--rule)' }}>
              <ClubhouseRoom {...chat} layout="rail" onOpenPaper={() => openPaper('leagues')} onExpand={() => setTab('room')} />
            </div>
          )}
        </div>
      )}

      {(tab === 'people' || tab === 'settings') && (
        <div style={{ padding: '20px 16px', maxWidth: 640, margin: '0 auto' }}>
          {tab === 'people' ? (
            club.circleStatus === 'loading' ? <LoadingRows rows={4} />
              : club.circleStatus === 'failed' ? <ErrorState title="Could not load this Clubhouse" onRetry={club.refreshCompetitions} />
                : (
                  <ClubhousePeople
                    members={members} isOwner={isOwner} meId={user?.id} metaStandings={club.metaStandings} records={records}
                    onChallenge={userId => navigate(`/bets?circle=${activeCircleId}&opponent=${userId}`)}
                    onRemove={userId => club.kickMember(activeCircleId, userId)}
                  />
                )
          ) : <ClubhouseSettings key={activeCircleId} circle={activeCircle} members={members} club={club} />}
        </div>
      )}
    </>
  );

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', paddingBottom: 32 }}>
      <ClubhouseHeader
        circle={activeCircle}
        leagueCount={['football', 'f1', 'tennis'].reduce((n, sport) => n + (competitions[sport]?.length ?? 0), 0)}
        line={clubhouseLine(summarisePositions(positions))}
        members={members} meId={user?.id} hereIds={hereIds} latest={latest}
        inSettings={tab === 'settings'}
        onSettings={isOwner ? () => setTab('settings') : null}
        onInvite={() => setShowInvite(true)}
        bell={(
          <NotificationBell
            notifications={club.notifications} unreadCount={club.unreadCount} isDesktop={isDesktop}
            onMarkRead={club.markRead} onMarkAll={() => club.markAllRead(activeCircleId)}
            describe={n => noticeText(n, members)} onNavigate={openNotice}
          />
        )}
      />

      {addressSaid && !addressSaid.bad && (
        <div role="status" style={{ padding: '10px 16px', background: 'var(--accent-soft)', borderBottom: '1px solid var(--rule)', ...BODY, fontSize: 'var(--fs-label)', color: 'var(--accent)', textAlign: 'center' }}>
          {addressSaid.text}
        </div>
      )}
      {addressSaid?.bad && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 16px', background: 'var(--crit-soft)', borderBottom: '1px solid var(--rule)', ...BODY, fontSize: 'var(--fs-label)', color: 'var(--crit)' }}>
          <span>{addressSaid.text}</span>
          <button onClick={closeSaid} aria-label="Close" style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', ...BODY, fontSize: 'var(--fs-label)' }}>✕</button>
        </div>
      )}

      {body}

      {showInvite && activeCircle && <ClubhouseInviteModal circle={activeCircle} onClose={() => setShowInvite(false)} />}
    </div>
  );
}
