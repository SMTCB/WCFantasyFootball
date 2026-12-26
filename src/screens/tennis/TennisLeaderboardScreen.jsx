import { LoadingRows } from '../../components/Skeleton';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { usePlayerBox } from '../../hooks/tennis/usePlayerBox';
import { useTennisLeaderboard } from '../../hooks/tennis/useTennisLeaderboard';
import { TenHeader, StandRow } from '../../components/tennis/TennisKit';
import { TIER_PTS, droppedMasters, initials, tournamentCode, typeShort } from '../../lib/tennis/tennis-data';

export default function TennisLeaderboardScreen() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { myBoxes, activeBox, setActivePlayerBoxId, loading: boxLoading } = usePlayerBox();
  const { standings, seasonSummary, loading, error } = useTennisLeaderboard(activeBox?.player_box_id);
  const [showSelector, setShowSelector] = useState(false);

  const tournaments = seasonSummary[0]?.tournament_scores ?? [];
  // Which of each manager's Masters scores fall outside the best four.
  const dropFor = row => droppedMasters((row.tournament_scores ?? [])
    .filter(s => s.total_points > 0)
    .map(s => ({ id: s.tournament_id, type: s.tournament_type, points: s.total_points })));

  const mine = seasonSummary.find(r => r.user_id === user?.id);
  const myDrops = mine ? dropFor(mine) : new Set();

  return (
    <div className="ten-screen">
      <div className="sport-col ten-body">
        <TenHeader
          eyebrow={`Tennis${activeBox ? ` · ${activeBox.season_year}` : ''} standings`}
          title={<>{activeBox?.name ?? 'Standings'}{activeBox?.archived ? ' (archived)' : ''}</>}
          onTitleClick={myBoxes.length > 1 ? () => setShowSelector(s => !s) : undefined}
          titleLabel="Switch league"
        />

        {showSelector && (
          <div className="ten-menu" role="menu">
            {myBoxes.map(b => (
              <button key={b.player_box_id} type="button" role="menuitem"
                className={b.player_box_id === activeBox?.player_box_id ? 'on' : ''}
                onClick={() => { setActivePlayerBoxId(b.player_box_id); setShowSelector(false); }}>
                <span style={{ flex: 1 }}>{b.name}{b.archived ? ' (archived)' : ''}</span>
                <span className="ten-mono" style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{b.member_count} MEMBERS</span>
              </button>
            ))}
          </div>
        )}

        {activeBox?.archived && <div className="ten-note mute">Archived. This league is inactive.</div>}

        {boxLoading || loading ? (
          <LoadingRows rows={4} />
        ) : !activeBox ? (
          <div className="ten-card" style={{ padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
            <h2 className="ten-h" style={{ fontSize: 'var(--fs-heading)' }}>Join a league to see standings</h2>
            <button type="button" className="ten-btn auto" onClick={() => navigate('/tennis/box')}>Create or join a league</button>
          </div>
        ) : error ? (
          <div className="ten-note red">{error}</div>
        ) : (
          <div className="sport-split">
            <div className="sport-main ten-col">
              <div className="ten-card">
                <div className="ten-tr ten-st hd">
                  <span>#</span><span className="ten-av-gap" /><span>Manager</span>
                  <span style={{ textAlign: 'right' }}>Played</span>
                  <span style={{ textAlign: 'right' }}>Total</span>
                </div>
                {standings.length === 0 ? (
                  <p className="ten-sub" style={{ margin: 0, padding: '12px 16px 16px' }}>No scores yet. The table fills in after each tournament.</p>
                ) : standings.map((row, i) => (
                  <StandRow key={row.user_id} rank={i + 1} name={row.username}
                    sub={row.tournaments_scored || '—'}
                    value={row.season_total.toLocaleString()}
                    me={row.user_id === user?.id} />
                ))}
              </div>

              {seasonSummary.length > 0 && tournaments.length > 0 && (
                <>
                  {/* Phone: your own season, tournament by tournament */}
                  {mine && (
                    <div className="ten-card ten-phone">
                      <div className="ten-card-head"><span className="ten-eb">Your tournaments</span><span className="ten-eb">Pts</span></div>
                      {mine.tournament_scores.filter(s => s.total_points > 0).map((s, i) => (
                        <div key={s.tournament_id} className={`ten-tr${i === 0 ? ' first' : ''}`} style={{ gridTemplateColumns: 'minmax(0,1fr) 56px 64px' }}>
                          <span className="ten-clip" style={{ fontWeight: 700 }}>{s.tournament_name}</span>
                          <span className="ten-mono" style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{typeShort(s.tournament_type)}</span>
                          <span className="ten-num" style={{ textAlign: 'right', ...(myDrops.has(s.tournament_id) ? { textDecoration: 'line-through', color: 'var(--mute)' } : {}) }}>
                            {s.total_points}
                          </span>
                        </div>
                      ))}
                      {!mine.tournament_scores.some(s => s.total_points > 0) && (
                        <p className="ten-sub" style={{ margin: 0, padding: '4px 16px 16px' }}>No scores yet.</p>
                      )}
                    </div>
                  )}

                  {/* Desktop: everyone, every tournament */}
                  <div className="ten-card ten-desk" style={{ overflowX: 'auto' }}>
                    <div className="ten-card-head"><span className="ten-eb">Tournament by tournament</span></div>
                    <div style={{ minWidth: 120 + tournaments.length * 52 }}>
                      <div className="ten-tr hd" style={{ gridTemplateColumns: `minmax(120px,1fr) repeat(${tournaments.length}, 44px)`, gap: 8 }}>
                        <span>Manager</span>
                        {tournaments.map(t => <span key={t.tournament_id} title={t.tournament_name} style={{ textAlign: 'right' }}>{tournamentCode(t.tournament_name)}</span>)}
                      </div>
                      {seasonSummary.map(row => {
                        const drops = dropFor(row);
                        const me = row.user_id === user?.id;
                        return (
                          <div key={row.user_id} className={`ten-tr${me ? ' me' : ''}`}
                            style={{ gridTemplateColumns: `minmax(120px,1fr) repeat(${tournaments.length}, 44px)`, gap: 8 }}>
                            <span style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0 }}>
                              <span className="ten-av" aria-hidden="true">{initials(row.username)}</span>
                              <span className="ten-clip" style={{ fontWeight: 700 }}>{row.username}</span>
                            </span>
                            {row.tournament_scores.map(s => (
                              <span key={s.tournament_id} className="ten-num"
                                style={{ textAlign: 'right', color: s.total_points > 0 ? 'var(--paper)' : 'var(--mute)', ...(drops.has(s.tournament_id) ? { textDecoration: 'line-through', color: 'var(--mute)' } : {}) }}>
                                {s.total_points > 0 ? s.total_points : '—'}
                              </span>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="sport-aside ten-col">
              <div className="ten-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="ten-eb">What counts</span>
                <p className="ten-sub" style={{ margin: 0, color: 'var(--text-2)' }}>
                  Every Grand Slam, your best 4 Masters 1000 scores and the ATP Finals. Once you have played 5 or more Masters, the lowest are dropped and shown struck through.
                </p>
              </div>
              <div className="ten-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span className="ten-eb">Points per round won</span>
                <div className="ten-stats" style={{ margin: '0 -12px' }}>
                  {[1, 2, 3, 4].map(t => (
                    <div key={t}><span className="ten-eb">Tier {t}</span><span className="v">{TIER_PTS[t]}</span></div>
                  ))}
                </div>
                <p className="ten-sub" style={{ margin: 0, color: 'var(--text-2)' }}>Your captain's points count double.</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
