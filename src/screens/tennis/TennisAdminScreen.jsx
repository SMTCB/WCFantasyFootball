import { LoadingRows } from '../../components/Skeleton';
import { IconLock } from '../../components/UiIcons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTennisCalendar } from '../../hooks/tennis/useTennisCalendar';
import { supabase } from '../../lib/supabase';
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin';
import { useSeason } from '../../hooks/useSeason';
import Card from '../../components/ui/Card';
import { toLocalInput } from '../../lib/wishlistDraft';

const STATUS_ORDER = ['upcoming', 'roster_open', 'in_progress', 'qf_captain_open', 'completed'];
const ROUND_REACHED_OPTIONS = ['r128', 'r64', 'r32', 'r16', 'qf', 'sf', 'runner_up', 'champion'];

export default function TennisAdminScreen() {
  const navigate = useNavigate();
  const season = useSeason('tennis');
  const { tournaments, loading, refresh } = useTennisCalendar(season);

  const isAdmin = useIsAppAdmin();
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Lock time and feed number, null until the admin types
  const [lockAt, setLockAt] = useState(null);
  const [feedId, setFeedId] = useState('');
  // Seed players textarea
  const [playersJson, setPlayersJson] = useState('');
  // Eliminated player IDs (multi-select)
  const [eliminatedIds, setEliminatedIds] = useState([]);
  const [eliminatedRound, setEliminatedRound] = useState(ROUND_REACHED_OPTIONS[0]);
  const [eliminatedRoundsWon, setEliminatedRoundsWon] = useState(0);
  const [entries, setEntries] = useState(0);
  // ATP Finals specific
  const [atpMatchNumber, setAtpMatchNumber] = useState('');
  const [atpWinnerId, setAtpWinnerId] = useState('');
  // Score trigger
  const [scoringBusy, setScoringBusy] = useState(false);

  const t = tournaments.find(x => (x.tournament_id ?? x.id) === selected);
  const isAtp = t?.tournament_type === 'atp_finals';
  const locks = lockAt ?? toLocalInput(t?.roster_lock_at ?? (t && `${t.start_date}T00:00:00Z`));

  async function rpc(fn, params) {
    setBusy(true); setMsg(''); setErr('');
    try {
      const { data, error: e } = await supabase.rpc(fn, params);
      if (e) throw e;
      setMsg(`✓ ${fn} succeeded`);
      refresh();
      return data;
    } catch (e) {
      setErr(e.message);
    } finally { setBusy(false); }
  }

  async function openTournament() {
    await rpc('admin_open_tournament', { p_tournament_id: selected, p_roster_lock_at: new Date(locks).toISOString(), p_external_id: Number(feedId) || null });
  }
  async function checkFeed() {
    setBusy(true); setMsg(''); setErr('');
    const { data, error } = await supabase.functions.invoke('sync-tennis-results', { body: { tournament_id: selected } });
    const [result] = data?.results ?? [];
    if (error || result?.error) setErr(result?.error ?? error.message);
    else setMsg(`✓ ${feedSays(result)}`);
    refresh();
    setBusy(false);
  }
  async function startTournament() { await rpc('admin_start_tournament', { p_tournament_id: selected }); }
  async function completeTournament() { await rpc('admin_complete_tournament', { p_tournament_id: selected }); }
  async function openQfWindow() {
    const opensAt = new Date();
    const closesAt = new Date(opensAt.getTime() + 48 * 60 * 60 * 1000);
    await rpc('admin_open_qf_window', { p_tournament_id: selected, p_opens_at: opensAt.toISOString(), p_closes_at: closesAt.toISOString() });
  }

  async function seedPlayers() {
    let parsed;
    try { parsed = JSON.parse(playersJson); } catch { setErr('Invalid JSON — paste an array of {player_name, seed, tier, nationality} objects.'); return; }
    await rpc('admin_seed_tournament_players', { p_tournament_id: selected, p_players: parsed }) && setPlayersJson('');
  }

  async function enterResults() {
    if (eliminatedIds.length === 0) { setErr('Select at least one eliminated player.'); return; }
    const p_eliminations = eliminatedIds.map(player_id => ({
      player_id,
      round_reached: eliminatedRound,
      rounds_won: Number(eliminatedRoundsWon) || 0,
    }));
    if (!await rpc('admin_enter_round_results', { p_tournament_id: selected, p_eliminations })) return;
    setEliminatedIds([]);
    setEntries(n => n + 1);
  }

  async function enterAtpResult() {
    if (!atpMatchNumber || !atpWinnerId) { setErr('Enter match number and winner ID.'); return; }
    await rpc('admin_enter_atp_finals_result', { p_season_year: season, p_match_number: parseInt(atpMatchNumber, 10), p_winner_player_id: atpWinnerId });
    setAtpMatchNumber(''); setAtpWinnerId('');
  }

  async function triggerScoring() {
    if (!selected) return;
    setScoringBusy(true); setMsg(''); setErr('');
    try {
      const fnName = isAtp ? 'score-atp-finals' : 'score-tennis-tournament';
      const body = isAtp ? { season_year: season } : { tournament_id: selected };
      const { error: e } = await supabase.functions.invoke(fnName, { body });
      if (e) throw e;
      setMsg(`✓ Scoring triggered for ${t?.name ?? selected}`);
    } catch (e) {
      setErr(e.message);
    } finally { setScoringBusy(false); }
  }

  if (!isAdmin) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 'var(--fs-title)', marginBottom: 12 }}><IconLock size={28} /></div>
          <p style={{ fontFamily: 'Archivo, sans-serif', color: 'var(--mute)', fontSize: 'var(--fs-label)' }}>Admin access required</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh', paddingBottom: 40 }}>
      {/* Header */}
      <div style={{ background: 'var(--card)', borderBottom: '1px solid var(--rule)', borderLeft: '4px solid var(--ten)', padding: '20px 16px' }}>
        <div className="sport-col">
        <button onClick={() => navigate('/tennis')} style={{ background: 'none', border: 'none', color: 'var(--mute)', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-body)', cursor: 'pointer', padding: 0, marginBottom: 10 }}>
          ← Tennis
        </button>
        <div style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 4 }}>
          Admin
        </div>
        <h1 style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-title)', color: 'var(--text)', margin: 0 }}>
          Tennis Admin Panel
        </h1>
        </div>
      </div>

      <div className="sport-col" style={{ padding: '16px' }}>

        {/* Tournament selector */}
        <Card padded={false} style={{ padding: '16px', marginBottom: 16 }}>
          <label htmlFor="tennis-admin-tournament" style={{ display: 'block', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 8 }}>
            Select tournament
          </label>
          {loading ? (
            <LoadingRows rows={3} />
          ) : (
            <select
              id="tennis-admin-tournament"
              value={selected ?? ''}
              onChange={e => { setSelected(e.target.value || null); setMsg(''); setErr(''); setEliminatedIds([]); setLockAt(null); setFeedId(''); }}
              className="ffl-input"
            >
              <option value="">— Choose —</option>
              {tournaments.map(x => (
                <option key={x.tournament_id ?? x.id} value={x.tournament_id ?? x.id}>
                  {x.name} [{x.status}]
                </option>
              ))}
            </select>
          )}
        </Card>

        {selected && t && (
          <>
            <div className="sport-cards sport-tight">
            {/* Status + phase controls */}
            <Section title="Phase Controls">
              {!isAtp && <p style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)', margin: 0 }}>
                All of this happens by itself for a tournament that is in the results feed. The buttons are for when it does not.
              </p>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {t.status === 'upcoming' && (
                  <>
                    <Field label="Squads lock"><input type="datetime-local" value={locks} onChange={e => setLockAt(e.target.value)} className="ffl-input ffl-input--sm" /></Field>
                    <Field label="Number in the results feed"><input type="number" value={feedId} onChange={e => setFeedId(e.target.value)} placeholder="Only to change it" className="ffl-input ffl-input--sm" /></Field>
                    <AdminBtn label="Open Roster" onClick={openTournament} disabled={busy || !locks} />
                  </>
                )}
                {t.status !== 'completed' && !isAtp && (
                  <AdminBtn label="Check the feed now" onClick={checkFeed} disabled={busy} />
                )}
                {t.status === 'roster_open' && !isAtp && (
                  <AdminBtn label="Start Tournament (lock rosters)" onClick={startTournament} disabled={busy} />
                )}
                {t.status === 'in_progress' && !isAtp && (
                  <AdminBtn label="Open QF Window" onClick={openQfWindow} disabled={busy} />
                )}
                {(t.status === 'qf_captain_open' || t.status === 'in_progress') && !isAtp && (
                  <AdminBtn label="Mark Complete" onClick={completeTournament} disabled={busy} />
                )}
                {t.status === 'completed' && (
                  <AdminBtn label={scoringBusy ? 'Scoring…' : 'Trigger Scoring'} onClick={triggerScoring} disabled={busy || scoringBusy} accent />
                )}
              </div>
            </Section>

            {/* Seed players (non-ATP) */}
            {!isAtp && ['upcoming', 'roster_open'].includes(t.status) && (
              <Section title="Seed Player List">
                <p style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)', margin: '0 0 10px' }}>
                  Paste a JSON array: <code style={{ fontSize: 'var(--fs-label)' }}>[{`{"player_name":"Djokovic","seed":1,"tier":1,"nationality":"SRB"}`}, …]</code>
                </p>
                <textarea
                  aria-label="Players"
                  value={playersJson}
                  onChange={e => setPlayersJson(e.target.value)}
                  rows={5}
                  placeholder='[{"player_name":"Djokovic","seed":1,"tier":1,"nationality":"SRB"}]'
                  className="ffl-input ffl-input--sm"
                />
                <AdminBtn label="Seed Players" onClick={seedPlayers} disabled={busy || !playersJson.trim()} />
              </Section>
            )}

            {/* Enter round results (non-ATP, in_progress / qf_captain_open) */}
            {!isAtp && ['in_progress', 'qf_captain_open'].includes(t.status) && (
              <Section title="Enter Round Results">
                <p style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)', margin: '0 0 10px' }}>
                  Select the players who went out in the same round, set that round and how many rounds they won. After the final, enter the winner too: champion, with every round won. Players left out get no points.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
                    Round reached
                    <select
                      value={eliminatedRound}
                      onChange={e => setEliminatedRound(e.target.value)}
                      className="ffl-input ffl-input--sm"
                    >
                      {ROUND_REACHED_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
                    Rounds won
                    <input
                      type="number"
                      min={0}
                      value={eliminatedRoundsWon}
                      onChange={e => setEliminatedRoundsWon(e.target.value)}
                      className="ffl-input ffl-input--sm" style={{ width: 80 }}
                    />
                  </label>
                </div>
                <PlayerMultiSelect
                  key={`${selected}-${entries}`}
                  tournamentId={selected}
                  selected={eliminatedIds}
                  onChange={setEliminatedIds}
                />
                <AdminBtn label={`Save ${eliminatedIds.length} player(s) as ${eliminatedRound}`} onClick={enterResults} disabled={busy || eliminatedIds.length === 0} />
              </Section>
            )}

            {/* ATP Finals match result entry */}
            {isAtp && t.status !== 'upcoming' && (
              <Section title="Enter ATP Finals Match Result">
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <input
                    type="number"
                    min={1} max={15}
                    value={atpMatchNumber}
                    onChange={e => setAtpMatchNumber(e.target.value)}
                    placeholder="Match # (1–15)"
                    className="ffl-input" style={{ flex: 1, minWidth: 100 }}
                  />
                  <input
                    type="text"
                    value={atpWinnerId}
                    onChange={e => setAtpWinnerId(e.target.value)}
                    placeholder="Winner player UUID"
                    className="ffl-input ffl-input--sm" style={{ flex: 2, minWidth: 180 }}
                  />
                </div>
                <AdminBtn label="Enter Result" onClick={enterAtpResult} disabled={busy || !atpMatchNumber || !atpWinnerId} />
              </Section>
            )}

            </div>

            {/* Feedback */}
            {msg && <div style={{ padding: '10px 14px', background: 'rgba(22,101,52,0.08)', border: '1px solid var(--pos)', borderRadius: 'var(--radius)', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--pos)', marginTop: 12 }}>{msg}</div>}
            {err && <div style={{ padding: '10px 14px', background: 'rgba(185,28,28,0.07)', border: '1px solid var(--neg)', borderRadius: 'var(--radius)', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--neg)', marginTop: 12 }}>{err}</div>}
          </>
        )}
      </div>
    </div>
  );
}

function feedSays(result) {
  if (!result) return 'Nothing to do';
  if (result.skipped === 'NOT_LINKED') return 'This tournament has no number in the results feed';
  if (result.skipped === 'DRAW_NOT_COMPLETE') return `The draw is not complete yet: ${result.players} players`;
  return [
    result.players != null && `${result.players} players in the draw`, result.squads && `squads ${result.squads}`,
    result.matches != null && `${result.matches} matches`, result.changed != null && `${result.changed} players changed`,
    result.captains && 'captain window open', result.scored != null && `finished, ${result.scored} squads scored`,
  ].filter(Boolean).join(', ');
}

function Field({ label, children }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
      {label}
      {children}
    </label>
  );
}

function Section({ title, children }) {
  return (
    <Card padded={false} style={{ padding: '16px', marginBottom: 14 }}>
      <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--paper)', marginBottom: 12 }}>{title}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{children}</div>
    </Card>
  );
}

function AdminBtn({ label, onClick, disabled, accent }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{ padding: '10px 18px', background: disabled ? 'var(--mute)' : accent ? 'var(--ten)' : 'var(--elev)', color: disabled ? 'var(--on-accent)' : accent ? 'var(--on-accent)' : 'var(--paper)', border: `1px solid ${accent ? 'var(--ten)' : 'var(--rule)'}`, borderRadius: 'var(--radius)', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-body)', fontWeight: 600, cursor: disabled ? 'default' : 'pointer' }}
    >
      {label}
    </button>
  );
}

function PlayerMultiSelect({ tournamentId, selected, onChange }) {
  const [players, setPlayers] = useState([]);
  const [loaded, setLoaded] = useState(false);

  async function load() {
    if (loaded) return;
    const { data } = await supabase
      .from('tennis_tournament_players')
      .select('id, player_name, tier, eliminated')
      .eq('tournament_id', tournamentId)
      .eq('eliminated', false)
      .order('tier');
    setPlayers(data ?? []);
    setLoaded(true);
  }

  function toggle(id) {
    onChange(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  return (
    <div>
      {!loaded ? (
        <button onClick={load} style={{ padding: '8px 14px', border: '1px solid var(--rule)', borderRadius: 'var(--radius)', background: 'var(--elev)', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--paper)', cursor: 'pointer', marginBottom: 10 }}>
          Load active players
        </button>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto', marginBottom: 10 }}>
          {players.map(p => (
            <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', border: `1px solid ${selected.includes(p.id) ? 'var(--neg)' : 'var(--rule)'}`, borderRadius: 'var(--radius)', background: selected.includes(p.id) ? 'rgba(185,28,28,0.06)' : 'var(--card)', cursor: 'pointer', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--paper)' }}>
              <input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} style={{ accentColor: 'var(--neg)' }} />
              {p.player_name}
              <span style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)', marginLeft: 'auto' }}>T{p.tier}</span>
            </label>
          ))}
          {players.length === 0 && (
            <div style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--mute)' }}>No active players found.</div>
          )}
        </div>
      )}
    </div>
  );
}
