import { LoadingRows } from '../../components/Skeleton';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTennisCalendar } from '../../hooks/tennis/useTennisCalendar';
import { usePlayerBox } from '../../hooks/tennis/usePlayerBox';
import { useSeason } from '../../hooks/useSeason';
import { useTennisLeaderboard } from '../../hooks/tennis/useTennisLeaderboard';
import { useTennisTournament } from '../../hooks/tennis/useTennisTournament';
import { useShowArchived } from '../../hooks/useShowArchived';
import CompetitionSettingsModal from '../../components/shared/CompetitionSettingsModal';
import JoinGroup from '../../components/shared/JoinGroup';
import NextSeason from '../../components/shared/NextSeason';
import {
  TenHeader, Countdown, SquadSlots, StandRow, GearIcon, ChevronRight,
} from '../../components/tennis/TennisKit';
import {
  SLOT_KEYS, droppedMasters, formatDay, formatRange, formatWhen, playerPoints,
  picksOpen, surfaceColor, surfaceLabel, tournamentCode, typeLabel, typeShort, useNow,
} from '../../lib/tennis/tennis-data';

const OPEN = new Set(['roster_open', 'qf_captain_open', 'in_progress']);

export default function TennisHomeScreen() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const now = useNow();
  const { myBoxes, here, toJoin, activeBox, setActivePlayerBoxId, loading: boxLoading, refresh: refreshBoxes } = usePlayerBox({ joinable: true });
  const season = useSeason('tennis', activeBox?.season_year, boxLoading);
  const current = useSeason('tennis');
  const { tournaments, activeOrNext, loading: calLoading } = useTennisCalendar(season);
  const { standings, seasonSummary, loading: lbLoading } = useTennisLeaderboard(activeBox?.player_box_id);
  const [showArchived, setShowArchived] = useShowArchived('ffl_show_archived_player_boxes');
  const [showSettings, setShowSettings] = useState(false);
  const [showSelector, setShowSelector] = useState(false);

  if (toJoin) return <JoinGroup sport="tennis" id={toJoin.player_box_id} circleId={toJoin.circle_id} onJoined={refreshBoxes} />;

  const noBox = !boxLoading && myBoxes.length === 0;
  const archivedBoxCount = here.filter(b => b.archived).length;
  const visibleBoxes = showArchived ? here : here.filter(b => !b.archived);

  const myRow = standings.find(r => r.user_id === user?.id);
  const myRank = myRow ? standings.indexOf(myRow) + 1 : null;
  const leader = standings[0];
  const gap = myRow && leader && leader.user_id !== myRow.user_id ? leader.season_total - myRow.season_total : null;

  // My points per tournament, and which Masters fall outside the best four.
  const mine = seasonSummary.find(r => r.user_id === user?.id);
  const myPts = new Map((mine?.tournament_scores ?? []).map(s => [s.tournament_id, s.total_points]));
  const dropped = droppedMasters(tournaments
    .filter(t => t.status === 'completed')
    .map(t => ({ id: t.tournament_id, type: t.tournament_type, points: myPts.get(t.tournament_id) ?? null })));

  const headerRight = activeBox?.is_owner ? (
    <button type="button" className="ten-ib" aria-label="League settings" onClick={() => setShowSettings(true)}>
      <GearIcon />
    </button>
  ) : null;

  const openTournament = t => navigate(t.tournament_type === 'atp_finals' ? '/tennis/finals' : `/tennis/tournament/${t.tournament_id ?? t.id}`);

  return (
    <div className="ten-screen">
      <div className="sport-col ten-body">
        <TenHeader
          eyebrow={activeBox ? `Tennis · ${activeBox.season_year} · ${activeBox.member_count} ${activeBox.member_count === 1 ? 'member' : 'members'}` : `Tennis${season ? ` · ${season} season` : ''}`}
          title={<>{activeBox?.name ?? 'Tennis'}{activeBox?.archived ? ' (archived)' : ''}</>}
          onTitleClick={myBoxes.length > 0 ? () => setShowSelector(s => !s) : undefined}
          titleLabel="Switch league"
          right={headerRight}
        />

        {showSelector && (
          <div className="ten-menu" role="menu">
            {visibleBoxes.map(b => (
              <button key={b.player_box_id} type="button" role="menuitem"
                className={b.player_box_id === activeBox?.player_box_id ? 'on' : ''}
                onClick={() => { setActivePlayerBoxId(b.player_box_id); setShowSelector(false); }}>
                <span style={{ flex: 1 }}>{b.name}{b.archived ? ' (archived)' : ''}</span>
                <span className="ten-mono" style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{b.member_count} {b.member_count === 1 ? 'MEMBER' : 'MEMBERS'}</span>
              </button>
            ))}
            {archivedBoxCount > 0 && (
              <button type="button" role="menuitem" className="sub" onClick={() => setShowArchived(v => !v)}>
                {showArchived ? 'Hide' : 'Show'} archived ({archivedBoxCount})
              </button>
            )}
            <button type="button" role="menuitem" className="sub" onClick={() => navigate('/tennis/box')}>
              + Join or create a league
            </button>
          </div>
        )}

        {activeBox?.archived && (
          <div className="ten-note mute">Archived. This league is inactive.</div>
        )}
        {activeBox && (
          <div className="ten-eb">Invite code <span style={{ color: 'var(--paper)' }}>{activeBox.invite_code}</span></div>
        )}

        {showSettings && activeBox && (
          <CompetitionSettingsModal
            competitionType="player_box"
            competitionId={activeBox.player_box_id}
            name={activeBox.name}
            archived={activeBox.archived}
            archivedAt={activeBox.archived_at}
            onUpdated={refreshBoxes}
            onClose={() => setShowSettings(false)}
          />
        )}

        {noBox && (
          <div className="ten-card" style={{ padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
            <h2 className="ten-h" style={{ fontSize: 'var(--fs-heading)' }}>Join a league to start competing</h2>
            <p className="ten-sub" style={{ margin: 0 }}>Create a league for your friends, or join one with an invite code.</p>
            <button type="button" className="ten-btn auto" onClick={() => navigate('/tennis/box')}>Create or join a league</button>
          </div>
        )}

        <div className="sport-split ten-home">
          <div className="sport-main ten-col">
            {calLoading ? <LoadingRows rows={2} /> : (
              <Hero season={season} t={activeOrNext} now={now} onOpen={openTournament} nextSeason={
                <NextSeason
                  group={activeBox && { name: activeBox.name, season: activeBox.season_year, mine: activeBox.is_owner }}
                  current={current}
                  next={here.filter(b => !b.archived && b.season_year === current).map(b => ({ id: b.player_box_id, name: b.name }))[0]}
                  onOpen={setActivePlayerBoxId}
                  onStart={newSeason => navigate('/tennis/box', { state: { newSeason } })}
                  className="ten-btn"
                />
              } />
            )}
          </div>

          {activeBox && (
            <div className="sport-aside ten-col">
              <div className="ten-card">
                <div className="ten-stats">
                  <div><span className="ten-eb">Season</span><span className="v">{myRow ? myRow.season_total.toLocaleString() : '—'}</span></div>
                  <div><span className="ten-eb">Rank</span><span className="v">{myRank ?? '—'}<small>/{standings.length || '—'}</small></span></div>
                  <div><span className="ten-eb">To 1st</span><span className="v">{gap == null ? '—' : gap === 0 ? '0' : `−${gap}`}</span></div>
                </div>
              </div>

              <div className="ten-card">
                <div className="ten-card-head">
                  <span className="ten-eb">Standings</span>
                </div>
                {lbLoading ? <div style={{ padding: 12 }}><LoadingRows rows={3} /></div>
                  : standings.length === 0 ? (
                    <p className="ten-sub" style={{ margin: 0, padding: '4px 16px 16px' }}>No scores yet. The table fills in after each tournament.</p>
                  ) : standings.slice(0, 5).map((row, i) => (
                    <StandRow key={row.user_id} rank={i + 1} name={row.username}
                      value={row.season_total.toLocaleString()} me={row.user_id === user?.id} first={i === 0} />
                  ))}
                <button type="button" className="ten-more" onClick={() => navigate('/tennis/leaderboard')}>
                  Full table <ChevronRight />
                </button>
              </div>
            </div>
          )}

          <div className="sport-main ten-col">
            <Calendar season={season} tournaments={tournaments} loading={calLoading} myPts={myPts} dropped={dropped} onOpen={openTournament} />
          </div>
        </div>
      </div>
    </div>
  );
}

// The next or current tournament on the dark green board.
function Hero({ season, t, now, onOpen, nextSeason }) {
  const id = t?.tournament_id;
  const { roster, players, captain } = useTennisTournament(id);

  if (!t) {
    return (
      <section className="ten-bd ten-hero" aria-label="Season">
        <span className="ten-eb">{season} season</span>
        <h2 className="ten-h nm">Season complete</h2>
        <p className="ten-sub" style={{ margin: 0 }}>Every tournament this season is finished. The final table is under Standings.</p>
        {nextSeason}
      </section>
    );
  }

  const byId = new Map(players.map(p => [p.id, p]));
  const squad = roster ? SLOT_KEYS.map(k => byId.get(roster[`${k}_player_id`]) ?? null) : null;
  const names = squad ? squad.map(p => p?.player_name ?? null) : Array(7).fill(null);
  const capId = captain?.captain_player_id;
  const live = squad ? squad.reduce((s, p) => s + (p ? playerPoints(p, p.id === capId) : 0), 0) : null;

  const s = t.status === 'roster_open' && !picksOpen(t, now) ? 'locked' : t.status;
  const head = s === 'roster_open' ? 'Squad picks open'
    : s === 'qf_captain_open' ? 'Captain window open'
    : s === 'locked' ? 'Squads locked'
    : s === 'in_progress' ? 'In play'
    : 'Next up';
  const action = s === 'roster_open' ? (roster ? 'Edit squad' : 'Pick squad')
    : s === 'qf_captain_open' ? 'Pick captain'
    : s === 'locked' ? 'View squad'
    : s === 'in_progress' ? 'View scoreboard'
    : null;
  const note = s === 'roster_open'
    ? (t.roster_lock_at ? `Locks ${formatWhen(t.roster_lock_at)}` : 'Squad picks close soon')
    : s === 'locked' ? 'Waiting for the first results.'
    : s === 'qf_captain_open' ? "Choose a player still in. Your captain's points count double."
    : s === 'in_progress' ? `${live ?? 0} points so far`
    : t.roster_lock_at ? `Squad picks open before ${formatDay(t.roster_lock_at)}` : 'Squad picks open closer to the start';

  return (
    <section className="ten-bd ten-hero" aria-label={`${t.name}, ${head}`}>
      <div className="hd">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <span className="ten-eb">{typeLabel(t.tournament_type)} · {surfaceLabel(t.surface)}{t.draw_size ? ` · ${t.draw_size} draw` : ''}</span>
          <h2 className="ten-h nm">{t.name}</h2>
          <span className="ten-sub">{formatRange(t.start_date, t.end_date)}</span>
        </div>
        {s === 'roster_open' && (
          <div className="cd-d"><Countdown lockAt={t.roster_lock_at} now={now} /></div>
        )}
      </div>

      <span className="ten-amb">{head}</span>
      {s === 'roster_open' && (
        <div className="cd-p"><Countdown lockAt={t.roster_lock_at} now={now} /></div>
      )}
      {OPEN.has(t.status) && <SquadSlots names={names} />}

      <div className="acts">
        {action && (
          <button type="button" className="ten-btnc" onClick={() => onOpen(t)}>
            {action} <ChevronRight size={14} />
          </button>
        )}
        <span className="ten-sub">{note}</span>
      </div>
    </section>
  );
}

function Calendar({ season, tournaments, loading, myPts, dropped, onOpen }) {
  if (loading) return <LoadingRows rows={4} />;
  if (tournaments.length === 0) {
    return <div className="ten-card" style={{ padding: 16 }}><p className="ten-sub" style={{ margin: 0 }}>The {season} calendar is not published yet.</p></div>;
  }
  const clickable = t => t.status !== 'upcoming';
  const value = t => {
    if (t.status === 'completed') return myPts.has(t.tournament_id) ? myPts.get(t.tournament_id) : '—';
    if (OPEN.has(t.status)) return picksOpen(t) ? (t.has_my_roster ? 'Picked' : 'Open') : 'Live';
    return formatDay(t.start_date);
  };

  return (
    <>
      <div className="ten-card ten-phone">
        <div className="ten-card-head"><span className="ten-eb">{season} calendar</span><span className="ten-eb">Your pts</span></div>
        {tournaments.map((t, i) => {
          const isDrop = dropped.has(t.tournament_id);
          const done = t.status === 'completed';
          return (
            <button key={t.tournament_id} type="button" disabled={!clickable(t)}
              className={`ten-tr ten-cal${OPEN.has(t.status) ? ' open' : ''}${i === 0 ? ' first' : ''}`}
              onClick={() => onOpen(t)}
              aria-label={`${t.name}, ${typeLabel(t.tournament_type)}, ${surfaceLabel(t.surface)}`}>
              <span style={{ width: 8, height: 28, borderRadius: 3, background: surfaceColor(t.surface) }} aria-hidden="true" />
              <span className="n"><span className="ten-clip">{t.name}</span></span>
              <span className="t">{typeShort(t.tournament_type)}</span>
              <span className={`ten-num v${isDrop ? ' drop' : ''}${!done ? ' when' : ''}`} style={{ textAlign: 'right' }}>
                {value(t)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="ten-card ten-desk" style={{ padding: 16 }}>
        <div className="ten-card-head" style={{ padding: '0 0 12px' }}>
          <span className="ten-eb">{season} season board</span>
          <span className="ten-eb">Best 4 Masters count · struck-through scores are dropped</span>
        </div>
        <div className="ten-board">
          {tournaments.map(t => {
            const isDrop = dropped.has(t.tournament_id);
            const done = t.status === 'completed';
            return (
              <button key={t.tournament_id} type="button" disabled={!clickable(t)}
                className={`ten-tile${done ? ' done' : ''}${OPEN.has(t.status) ? ' open' : ''}`}
                onClick={() => onOpen(t)} title={t.name}
                aria-label={`${t.name}, ${typeLabel(t.tournament_type)}`}>
                <span className="bar" style={{ background: surfaceColor(t.surface) }} aria-hidden="true" />
                <span className="k">{tournamentCode(t.name)} · {typeShort(t.tournament_type)}</span>
                <span className={`v${isDrop ? ' drop' : ''}`} style={!done ? { fontSize: 'var(--fs-body)' } : undefined}>{value(t)}</span>
                <span className="d">{formatDay(t.start_date)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
