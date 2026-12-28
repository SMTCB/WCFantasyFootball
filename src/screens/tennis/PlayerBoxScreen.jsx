import { LoadingRows } from '../../components/Skeleton';
import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { usePlayerBox } from '../../hooks/tennis/usePlayerBox';
import { useSeason } from '../../hooks/useSeason';
import { useTennisCalendar } from '../../hooks/tennis/useTennisCalendar';
import { supabase } from '../../lib/supabase';
import { useShowArchived } from '../../hooks/useShowArchived';
import CompetitionSettingsModal from '../../components/shared/CompetitionSettingsModal';
import {
  TenHeader, Countdown, GearIcon, ChevronRight, CheckIcon, PlusIcon,
} from '../../components/tennis/TennisKit';
import { initials, picksOpen, tournamentCode, useNow } from '../../lib/tennis/tennis-data';

// "Player's Box" is the code name for a tennis league. On screen it is always a league.
export default function PlayerBoxScreen() {
  const navigate = useNavigate();
  const now = useNow();
  const { here, activeCircleId, loading, createPlayerBox, joinByCode, setActivePlayerBoxId, refresh: refreshBoxes } = usePlayerBox();
  const season = useSeason('tennis');
  const { activeOrNext } = useTennisCalendar(season);

  const newSeason = useLocation().state?.newSeason; // the name for the league of the next season
  const [tab, setTab] = useState(newSeason ? 'create' : 'my');
  const [name, setName] = useState(newSeason ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(null);
  const [myCircles, setMyCircles] = useState([]);
  const [chosenCircleId, setSelectedCircleId] = useState(null);
  const selectedCircleId = chosenCircleId ?? (myCircles.find(c => c.id === activeCircleId) ?? myCircles[0])?.id ?? null;
  const [showArchived, setShowArchived] = useShowArchived('ffl_show_archived_player_boxes');
  const [settingsBox, setSettingsBox] = useState(null);

  const archivedCount = here.filter(b => b.archived).length;
  const visibleBoxes = showArchived ? here : here.filter(b => !b.archived);

  useEffect(() => {
    supabase.rpc('get_my_circles').then(({ data }) => {
      if (data?.length) {
        setMyCircles(data);
      }
    });
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    if (!name.trim() || !selectedCircleId) return;
    setBusy(true); setErr('');
    try {
      const id = await createPlayerBox(name.trim(), selectedCircleId);
      navigate(`/tennis?box=${id}`);
    } catch (e) {
      setErr(e.message === 'TENNIS_SPORT_NOT_FOUND' ? 'Tennis is not set up yet. Ask an admin.' : e.message);
    } finally { setBusy(false); }
  }

  async function handleJoin(e) {
    e.preventDefault();
    if (code.trim().length < 6) return;
    setBusy(true); setErr('');
    try {
      const id = await joinByCode(code.trim());
      navigate(`/tennis?box=${id}`);
    } catch (e) {
      setErr(e.message === 'PLAYER_BOX_NOT_FOUND' ? 'Invite code not found. Check the code and try again.' : e.message);
    } finally { setBusy(false); }
  }

  function enterBox(id) {
    setActivePlayerBoxId(id);
    navigate('/tennis');
  }

  function copyCode(c) {
    navigator.clipboard?.writeText(c);
    setCopied(c);
    setTimeout(() => setCopied(null), 2000);
  }

  const SEG = [
    { key: 'my', label: 'My leagues' },
    { key: 'create', label: 'Create' },
    { key: 'join', label: 'Join' },
  ];

  const locking = picksOpen(activeOrNext, now) && activeOrNext.roster_lock_at;

  return (
    <div className="ten-screen">
      <div className="sport-col ten-body">
        <TenHeader eyebrow={`Tennis${season ? ` · ${season} season` : ''}`} title="Your leagues" />
        <div className="ten-seg" role="tablist" aria-label="Leagues" style={{ maxWidth: 480 }}>
          {SEG.map(t => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key}
              className={tab === t.key ? 'on' : ''}
              onClick={() => { setTab(t.key); setErr(''); }}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'my' && (
          loading ? <LoadingRows rows={3} /> : here.length === 0 ? (
            <div className="ten-card" style={{ padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
              <h2 className="ten-h" style={{ fontSize: 'var(--fs-heading)' }}>No leagues yet</h2>
              <p className="ten-sub" style={{ margin: 0 }}>Create a league for your friends, or join one with an invite code.</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="ten-btn auto" onClick={() => setTab('create')}>Create a league</button>
                <button type="button" className="ten-btn2" onClick={() => setTab('join')}>Join with a code</button>
              </div>
            </div>
          ) : (
            <>
              <div className="ten-col ten-lgs">
                {visibleBoxes.map(b => (
                  <div key={b.player_box_id} className="ten-card ten-lg" style={b.archived ? { opacity: 0.75 } : undefined}>
                    {activeOrNext && (
                      <div className="strip">
                        <span className="ten-eb">
                          {tournamentCode(activeOrNext.name)} · {locking ? 'Squad locks in' : activeOrNext.status === 'upcoming' ? 'Next up' : 'In play'}
                        </span>
                        {locking && <Countdown lockAt={activeOrNext.roster_lock_at} now={now} size="sm" />}
                      </div>
                    )}
                    <button type="button" className="main" onClick={() => enterBox(b.player_box_id)}
                      aria-label={`Open ${b.name}`}>
                      <span className="ten-av" aria-hidden="true">{initials(b.name)}</span>
                      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                        <span className="nm ten-clip">{b.name}</span>
                        <span className="meta">{b.member_count} {b.member_count === 1 ? 'member' : 'members'}{b.is_owner ? ' · You run it' : ''}</span>
                      </span>
                      {b.archived && <span className="ten-pill out">Archived</span>}
                      <ChevronRight size={14} />
                    </button>
                    <div className="acts">
                      <button type="button" className="ten-pill out" style={{ minHeight: 32, border: 0, cursor: 'pointer', gap: 8 }}
                        onClick={() => copyCode(b.invite_code)} aria-label={`Copy invite code ${b.invite_code}`}>
                        <span style={{ color: 'var(--paper)', letterSpacing: '.16em' }}>{b.invite_code}</span>
                        {copied === b.invite_code ? <span style={{ color: 'var(--ten)', display: 'inline-flex', gap: 4, alignItems: 'center' }}><CheckIcon size={12} /> Copied</span> : 'Copy'}
                      </button>
                      <span style={{ flex: 1 }} />
                      {b.is_owner && (
                        <button type="button" className="ten-ib" aria-label={`${b.name} settings`} onClick={() => setSettingsBox(b)}>
                          <GearIcon />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="ten-btn2" onClick={() => setTab('create')}><PlusIcon size={14} /> Create another league</button>
                {archivedCount > 0 && (
                  <button type="button" className="ten-link" onClick={() => setShowArchived(v => !v)}>
                    {showArchived ? 'Hide archived' : `Show archived (${archivedCount})`}
                  </button>
                )}
              </div>
            </>
          )
        )}

        {settingsBox && (
          <CompetitionSettingsModal
            competitionType="player_box"
            competitionId={settingsBox.player_box_id}
            name={settingsBox.name}
            archived={settingsBox.archived}
            archivedAt={settingsBox.archived_at}
            onUpdated={refreshBoxes}
            onClose={() => setSettingsBox(null)}
          />
        )}

        {tab === 'create' && (
          myCircles.length === 0 ? (
            <div className="ten-note mute" style={{ maxWidth: 480 }}>
              You need a Clubhouse before you can create a league. Create or join one from the Clubhouse tab first.
            </div>
          ) : (
            <form onSubmit={handleCreate} className="ten-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 480 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="ten-eb">Clubhouse</span>
                <select value={selectedCircleId ?? ''} onChange={e => setSelectedCircleId(e.target.value || null)} className="ten-select">
                  {myCircles.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="ten-eb">League name</span>
                <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. The Baseline Crew"
                  maxLength={40} className="ten-input" />
              </label>
              {err && <div className="ten-note red">{err}</div>}
              <button type="submit" className="ten-btn" disabled={busy || !name.trim() || !selectedCircleId}>
                {busy ? 'Creating…' : 'Create league'}
              </button>
            </form>
          )
        )}

        {tab === 'join' && (
          <form onSubmit={handleJoin} className="ten-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 480 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="ten-eb">Invite code</span>
              <input value={code} onChange={e => setCode(e.target.value.toUpperCase())}
                placeholder="8-CHARACTER CODE" maxLength={8} className="ten-input code" autoCapitalize="characters" />
            </label>
            {err && <div className="ten-note red">{err}</div>}
            <button type="submit" className="ten-btn" disabled={busy || code.trim().length < 6}>
              {busy ? 'Joining…' : 'Join league'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
