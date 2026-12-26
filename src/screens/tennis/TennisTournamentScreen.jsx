import { LoadingRows } from '../../components/Skeleton';
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTennisTournament } from '../../hooks/tennis/useTennisTournament';
import { supabase } from '../../lib/supabase';
import { Icon } from '../../components/UiIcons';
import {
  TenHeader, Countdown, SquadSlots, Scoreboard, Cap, CheckIcon, LockIcon,
} from '../../components/tennis/TennisKit';
import {
  ACE_CARD_INFO, ACE_ORDER, ROUND_LABEL, SLOT_KEYS, TIERS, TIER_PTS,
  formatRange, formatWhen, picksOpen, playerPoints, surfaceLabel, typeLabel, useNow,
} from '../../lib/tennis/tennis-data';

const rosterToPicks = roster => roster
  ? Object.fromEntries(SLOT_KEYS.map(k => [k, roster[`${k}_player_id`] ?? null]))
  : {};

export default function TennisTournamentScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const now = useNow();
  const {
    tournament, players, roster, captain, aceCards, survivingPlayers,
    loading, error, submitRoster, setQfCaptain,
  } = useTennisTournament(id);

  // null until the manager taps a player, then their working squad.
  const [draft, setDraft] = useState(null);
  const [aceDraft, setAceDraft] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const [captainBusy, setCaptainBusy] = useState(false);
  const [score, setScore] = useState(null);

  const status = tournament?.status;
  useEffect(() => {
    if (!user?.id || !id || !status || status === 'upcoming' || status === 'roster_open') return;
    let gone = false;
    supabase.from('tennis_tournament_scores')
      .select('total_points, base_points, ace_card_bonus, captain_bonus')
      .eq('tournament_id', id).eq('user_id', user.id).maybeSingle()
      .then(({ data }) => { if (!gone) setScore(data ?? null); });
    return () => { gone = true; };
  }, [id, user?.id, status]);

  const back = () => navigate('/tennis');

  if (loading) {
    return <div className="ten-screen"><div className="sport-col ten-body"><LoadingRows rows={5} /></div></div>;
  }
  if (error || !tournament) {
    return (
      <div className="ten-screen">
        <div className="sport-col ten-body">
          <TenHeader eyebrow="Tennis" title="Tournament" onBack={back} backLabel="Back to calendar" />
          <div className="ten-note red">{error || 'Tournament not found.'}</div>
        </div>
      </div>
    );
  }

  const t = tournament;
  const isAtp = t.tournament_type === 'atp_finals';
  const byId = new Map(players.map(p => [p.id, p]));
  const picks = draft ?? rosterToPicks(roster);
  const pickedIds = new Set(Object.values(picks).filter(Boolean));
  const usedHere = aceCards.find(c => c.used_tournament_id === id)?.card_type ?? roster?.ace_card_type ?? null;
  const ace = aceDraft === undefined ? usedHere : aceDraft;
  const capId = captain?.captain_player_id ?? null;

  const eyebrow = [typeLabel(t.tournament_type), surfaceLabel(t.surface)]
    .filter(Boolean).join(' · ');

  function toggle(tierInfo, playerId) {
    setSaved(false); setErr('');
    setDraft(prev => {
      const next = { ...(prev ?? rosterToPicks(roster)) };
      const hit = tierInfo.keys.find(k => next[k] === playerId);
      if (hit) { next[hit] = null; return next; }
      if (tierInfo.keys.length === 1) { next[tierInfo.keys[0]] = playerId; return next; }
      const free = tierInfo.keys.find(k => !next[k]);
      if (free) next[free] = playerId;
      return next;
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (SLOT_KEYS.some(k => !picks[k])) { setErr('Pick a player for every place in your squad.'); return; }
    setBusy(true); setErr('');
    try {
      await submitRoster(picks, ace);
      setDraft(null); setAceDraft(undefined); setSaved(true);
    } catch (e2) {
      setErr(e2.message === 'ACE_CARD_UNAVAILABLE' ? 'That Ace Card has already been played this season.'
        : e2.message === 'ROSTER_LOCKED' ? 'Squads are locked. Your changes were not saved.' : e2.message);
    } finally { setBusy(false); }
  }

  async function handleCaptain(playerId) {
    if (playerId === capId) return;
    setCaptainBusy(true); setErr('');
    try { await setQfCaptain(playerId); } catch (e2) { setErr(e2.message); } finally { setCaptainBusy(false); }
  }

  const header = (
    <TenHeader eyebrow={eyebrow} title={t.name} onBack={back} backLabel="Back to calendar" />
  );

  // ── ATP Finals has its own group-stage screen ──────────────────────────────
  if (isAtp && t.status !== 'upcoming') {
    return (
      <div className="ten-screen">
        <div className="sport-col ten-body">
          {header}
          <div className="ten-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
            <p className="ten-sub" style={{ margin: 0 }}>The ATP Finals use group-stage picks instead of a seven-player squad.</p>
            <button type="button" className="ten-btn auto" onClick={() => navigate('/tennis/finals')}>Open ATP Finals picks</button>
          </div>
        </div>
      </div>
    );
  }

  // ── Not open yet ───────────────────────────────────────────────────────────
  if (t.status === 'upcoming') {
    return (
      <div className="ten-screen">
        <div className="sport-col ten-body">
          {header}
          <section className="ten-bd ten-hero" aria-label="Not open yet">
            <span className="ten-amb">Next up</span>
            <h2 className="ten-h nm">Squad picks are not open yet</h2>
            <p className="ten-sub" style={{ margin: 0 }}>
              {formatRange(t.start_date, t.end_date)}. The player list goes up once the draw is made. Check back closer to the start.
            </p>
          </section>
        </div>
      </div>
    );
  }

  // ── Squad pick ─────────────────────────────────────────────────────────────
  if (picksOpen(t, now)) {
    const names = SLOT_KEYS.map(k => byId.get(picks[k])?.player_name ?? null);
    const filled = names.filter(Boolean).length;
    const dirty = draft !== null || aceDraft !== undefined;
    const tierList = tierInfo => {
      const list = players.filter(p => p.tier === tierInfo.tier)
        .sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999) || a.player_name.localeCompare(b.player_name));
      const mine = tierInfo.keys.filter(k => picks[k]).length;
      const full = tierInfo.keys.length > 1 && mine >= tierInfo.keys.length;
      return (
        <div key={tierInfo.tier} className="ten-card" role="group" aria-label={`${tierInfo.name}, pick ${tierInfo.keys.length}`}>
          <div className="ten-thd">
            <span>{tierInfo.name} · {tierInfo.seeds}</span>
            <b>{mine}/{tierInfo.keys.length} · {TIER_PTS[tierInfo.tier]} pts/round</b>
          </div>
          {list.length === 0 && <p className="ten-sub" style={{ margin: 0, padding: '12px 14px' }}>No players in this tier yet.</p>}
          {list.map(p => {
            const on = pickedIds.has(p.id);
            const dim = full && !on;
            return (
              <button key={p.id} type="button" role="checkbox" aria-checked={on}
                className={`ten-prow${dim ? ' dim' : ''}`} disabled={dim}
                onClick={() => toggle(tierInfo, p.id)}>
                <span className={`sc${p.seed ? '' : ' u'}`}>{p.seed ?? 'U'}</span>
                <span className="nm ten-clip">{p.player_name}</span>
                <span className="cc">{p.nationality ?? ''}</span>
                <span className="ten-cb" aria-hidden="true">{on && <CheckIcon size={13} />}</span>
              </button>
            );
          })}
        </div>
      );
    };

    return (
      <div className="ten-screen">
        <div className="sport-col ten-body">
          {header}
          <form onSubmit={handleSubmit} className="sport-split">
            <div className="sport-main ten-col">
              <section className="ten-bd ten-hero" aria-label="Your squad">
                <div className="hd">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                    <span className="ten-amb">Squad picks open</span>
                    <span className="ten-sub">
                      {t.roster_lock_at ? `Locks ${formatWhen(t.roster_lock_at)}` : 'Locks before the first match'}
                    </span>
                  </div>
                  <div className="cd-d"><Countdown lockAt={t.roster_lock_at} now={now} /></div>
                </div>
                <div className="cd-p"><Countdown lockAt={t.roster_lock_at} now={now} /></div>
                <SquadSlots names={names} />
                <span className="ten-sub">{filled} of 7 picked. One from Tier 1, two from each of Tiers 2, 3 and 4.</span>
              </section>

              <div className="ten-tiers grid">
                <div className="ten-col">{tierList(TIERS[0])}{tierList(TIERS[1])}</div>
                <div className="ten-col">{tierList(TIERS[2])}{tierList(TIERS[3])}</div>
              </div>
            </div>

            <div className="sport-aside ten-col">
              {aceCards.length > 0 && (
                <div className="ten-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="ten-eb">Ace Card · optional</span>
                    <p className="ten-sub" style={{ margin: 0 }}>Play one card per tournament. Each card works once a season.</p>
                  </div>
                  <div className="ten-aces" role="radiogroup" aria-label="Ace Card">
                    {ACE_ORDER.map(type => {
                      const info = ACE_CARD_INFO[type];
                      const card = aceCards.find(c => c.card_type === type);
                      const usedElsewhere = !card || (card.used_tournament_id && card.used_tournament_id !== id);
                      const on = ace === type;
                      return (
                        <button key={type} type="button" role="radio" aria-checked={on}
                          className={`ten-ace${usedElsewhere ? ' used' : ''}`} disabled={usedElsewhere}
                          onClick={() => { setAceDraft(on ? null : type); setSaved(false); }}>
                          <span className="top">
                            <span className="ai" aria-hidden="true"><Icon name={info.icon} /></span>
                            {usedElsewhere ? <span className="us">{card ? 'Used' : 'None'}</span> : <span className="ten-rd" aria-hidden="true" />}
                          </span>
                          <span className="an">{info.label}</span>
                          <span className="ad">{info.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button type="button" role="radio" aria-checked={!ace} className="ten-opt"
                    onClick={() => { setAceDraft(null); setSaved(false); }}>
                    <span className="ten-rd" aria-hidden="true" />
                    <span className="tx">No card this tournament</span>
                  </button>
                </div>
              )}

              {err && <div className="ten-note red" role="alert">{err}</div>}
              {saved && !dirty && <div className="ten-note green" role="status">Squad saved. You can change it until it locks.</div>}
              <button type="submit" className="ten-btn" disabled={busy || filled < 7 || (roster && !dirty)}>
                <LockIcon size={16} />
                {busy ? 'Locking squad…' : roster ? 'Update squad' : 'Lock squad'}
              </button>
              {roster && !dirty && !saved && (
                <p className="ten-sub" style={{ margin: 0, textAlign: 'center' }}>Your squad is in. Tap players to change it.</p>
              )}
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ── Captain window, in play, finished ──────────────────────────────────────
  const squad = roster ? SLOT_KEYS.map(k => byId.get(roster[`${k}_player_id`])).filter(Boolean) : [];
  const rows = squad.map(p => ({
    id: p.id, name: p.player_name, tier: p.tier, seed: p.seed,
    rounds_won: p.rounds_won, eliminated: p.eliminated,
    captain: p.id === capId, points: playerPoints(p, p.id === capId),
  }));
  const live = rows.reduce((s, r) => s + r.points, 0);
  const isQf = t.status === 'qf_captain_open';
  const isDone = t.status === 'completed';
  const total = score?.total_points ?? live;
  const stillIn = rows.filter(r => !r.eliminated).length;
  const aceInfo = usedHere ? ACE_CARD_INFO[usedHere] : null;
  const head = isQf ? 'Captain window open' : isDone ? 'Final' : t.status === 'roster_open' ? 'Squads locked' : 'In play';
  const surviving = survivingPlayers.map(pid => byId.get(pid)).filter(Boolean);

  return (
    <div className="ten-screen">
      <div className="sport-col ten-body">
        {header}

        {!roster ? (
          <div className="ten-card" style={{ padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2 className="ten-h" style={{ fontSize: 'var(--fs-heading)' }}>No squad for this tournament</h2>
            <p className="ten-sub" style={{ margin: 0 }}>Squad picks closed before you picked. The next tournament opens on the calendar.</p>
          </div>
        ) : (
          <div className="sport-split">
            <div className="sport-main ten-col">
              <section className="ten-bd ten-hero" aria-label={`${head}, ${total} points`}>
                <div className="hd">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                    <span className="ten-amb">{head}</span>
                    <span className="ten-sub">
                      {isDone ? formatRange(t.start_date, t.end_date) : `${stillIn} of 7 still in`}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                    <span className="ten-num ten-big">{total}</span>
                    <span className="ten-eb">{isDone ? 'Points' : 'Points so far'}</span>
                  </div>
                </div>
                {isQf && t.qf_window_closes_at && (
                  <Countdown lockAt={t.qf_window_closes_at} now={now} size="lg" label="Captain locks in" />
                )}
              </section>

              {isQf && (
                <div className="ten-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="ten-eb">Pick your captain</span>
                    <p className="ten-sub" style={{ margin: 0 }}>Choose a player still in. Your captain's points count double.</p>
                  </div>
                  {surviving.length === 0 ? (
                    <div className="ten-note mute">None of your players is still in, so there is no captain to pick.</div>
                  ) : (
                    <div className="ten-caps grid" role="radiogroup" aria-label="Captain">
                      {surviving.map(p => (
                        <button key={p.id} type="button" role="radio" aria-checked={p.id === capId}
                          className="ten-opt cap" disabled={captainBusy}
                          onClick={() => handleCaptain(p.id)}>
                          <span className="ten-rd" aria-hidden="true" />
                          <span className="tx">
                            <span className="ten-clip">{p.player_name}</span>
                            <span className="d">TIER {p.tier}{p.seed ? ` · SEED ${p.seed}` : ''}</span>
                          </span>
                          {p.id === capId && <Cap size={20} />}
                        </button>
                      ))}
                    </div>
                  )}
                  {err && <div className="ten-note red" role="alert">{err}</div>}
                </div>
              )}

              <Scoreboard drawSize={t.draw_size} rows={rows} final={t.status === 'completed'} />
            </div>

            <div className="sport-aside ten-col">
              <div className="ten-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <span className="ten-eb">{isDone ? 'Your score' : 'Score so far'}</span>
                <div className="ten-bk">
                  <div><span className="ten-eb">Base</span><span className="v">{score?.base_points ?? rows.reduce((s, r) => s + playerPoints(r, false), 0)}</span></div>
                  <div><span className="ten-eb">Ace Card</span><span className="v">{score ? `+${score.ace_card_bonus ?? 0}` : '—'}</span></div>
                  <div><span className="ten-eb">Captain</span><span className="v">{score ? `+${score.captain_bonus ?? 0}` : `+${rows.filter(r => r.captain).reduce((s, r) => s + r.points / 2, 0)}`}</span></div>
                </div>
                {!isDone && <p className="ten-sub" style={{ margin: 0 }}>Ace Card bonuses are added when the tournament is scored.</p>}
              </div>

              <div className="ten-card">
                <div className="ten-card-head"><span className="ten-eb">Your squad</span><span className="ten-eb">Reached</span></div>
                {squad.map((p, i) => (
                  <div key={p.id} className={`ten-tr${i === 0 ? ' first' : ''}`} style={{ gridTemplateColumns: '28px minmax(0,1fr) auto' }}>
                    <span className="ten-mono" style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>T{p.tier}</span>
                    <span style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
                      <span className="ten-clip" style={{ fontWeight: 700 }}>{p.player_name}</span>
                      {p.id === capId && <Cap size={18} />}
                    </span>
                    {p.eliminated
                      ? <span className="ten-pill out">{ROUND_LABEL[p.round_reached] ?? p.round_reached ?? 'Out'}</span>
                      : <span className="ten-pill in">{isDone ? (ROUND_LABEL[p.round_reached] ?? 'Champion') : 'Still in'}</span>}
                  </div>
                ))}
              </div>

              {aceInfo && (
                <div className="ten-card" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center' }}>
                  <span className="ten-ace" style={{ padding: 0, border: 0, background: 'none', cursor: 'default' }}>
                    <span className="ai" aria-hidden="true"><Icon name={aceInfo.icon} /></span>
                  </span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    <span className="ten-eb">Ace Card played</span>
                    <span style={{ fontWeight: 800 }}>{aceInfo.label}</span>
                  </span>
                </div>
              )}

              {!isQf && !isDone && (
                <div className="ten-note mute">Your squad is locked. The captain window opens when eight players are left in the draw.</div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
