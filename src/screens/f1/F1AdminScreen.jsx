import { IconLock, Icon } from '../../components/UiIcons';
import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin';
import { driversOf, TEAMS, SPECIAL_OPTIONS } from '../../lib/f1/f1-data';
import { usePaddock } from '../../hooks/f1/usePaddock';
import { useSeason } from '../../hooks/useSeason';
import { SEASON_BETS, tiedAnswers } from '../../lib/f1/season-bets';

// The database answers a change it refuses with "no rows", not with an error.
async function change(query) {
  const { data, error } = await query.select('season');
  if (error) throw error;
  if (!data?.length) throw new Error('nothing was saved. Only the app admin can do this.');
}

const LABEL = { display: 'block', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 6 };

/** A labelled list. An option is a name, or a value with its name. */
function Choice({ id, label, value, onChange, empty, options }) {
  return (
    <div>
      <label htmlFor={`f1-admin-${id}`} style={LABEL}>{label}</label>
      <select id={`f1-admin-${id}`} value={value} onChange={e => onChange(e.target.value)} className="ffl-input">
        {empty && <option value="">{empty}</option>}
        {options.map(o => [o].flat()).map(([key, name = key]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </div>
  );
}

export default function F1AdminScreen() {
  const { paddockId } = useParams();
  const { user } = useAuth();

  const isAdmin = useIsAppAdmin();
  const { myPaddocks, loading: loadingPaddocks } = usePaddock();
  const season = useSeason('f1', myPaddocks.find(p => p.paddock_id === paddockId)?.season, loadingPaddocks);
  const DRIVERS = driversOf(season);
  const [races, setRaces] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [race, setRace] = useState(null);
  const [yearResults, setYearResults] = useState(null);

  const [p1, setP1] = useState(''); const [p2, setP2] = useState(''); const [p3, setP3] = useState('');
  const [dnfs, setDnfs] = useState([]);
  const [team, setTeam] = useState('');
  const [specialAns, setSpecialAns] = useState('');
  const [manualUnlock, setManualUnlock] = useState(false);

  const [yearFields, setYearFields] = useState({});
  const [activeSection, setActiveSection] = useState('race');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!user?.id || !paddockId || !season) return;
    supabase.from('f1_races').select('*').eq('season', season).order('round_number')
      .then(({ data }) => {
        setRaces(data ?? []);
        const first = data?.find(r => !r.is_scored) ?? data?.[0];
        if (first) setSelectedId(first.id);
      });
    supabase.from('f1_year_results').select('*').eq('season', season).maybeSingle()
      .then(({ data }) => { setYearResults(data); if (data) setYearFields(data); });
  }, [user?.id, paddockId, season]);

  useEffect(() => {
    if (!selectedId) return;
    const r = races.find(r => r.id === selectedId);
    setRace(r ?? null);
    if (r) {
      setP1(r.result_p1 ?? ''); setP2(r.result_p2 ?? ''); setP3(r.result_p3 ?? '');
      setDnfs(r.result_dnf_drivers ?? []);
      setTeam(r.result_team_most_points ?? '');
      setSpecialAns(r.special_category_answer ?? '');
      setManualUnlock(r.is_manual_unlock ?? false);
    }
  }, [selectedId, races]);

  async function saveRaceResult() {
    if (!race || !p1 || !p2 || !p3) { setMsg('P1, P2, P3 required.'); return; }
    setBusy(true); setMsg('');
    try {
      const result = {
        result_p1: p1, result_p2: p2, result_p3: p3,
        result_dnf_drivers: dnfs,
        result_team_most_points: team || null,
        special_category_answer: specialAns || null,
        is_manual_unlock: manualUnlock,
        status: 'finished',
      };
      await change(supabase.from('f1_races').update(result).eq('id', race.id));
      setMsg('Race result saved.');
      setRaces(rs => rs.map(r => r.id === race.id ? { ...r, ...result } : r));
    } catch (e) { setMsg('Error: ' + e.message); }
    finally { setBusy(false); }
  }

  async function scoreRace() {
    if (!race) return;
    setBusy(true); setMsg('Scoring race…');
    try {
      const { data, error } = await supabase.functions.invoke('score-f1-race', { body: { race_id: race.id, paddock_id: paddockId } });
      if (error) throw error;
      setMsg(`Scored: ${data?.scored ?? 0} bets · winner: ${data?.winner ?? 'n/a'} (${data?.winner_pts ?? 0} pts)`);
      setRaces(rs => rs.map(r => r.id === race.id ? { ...r, is_scored: true } : r));
    } catch (e) { setMsg('Error: ' + e.message); }
    finally { setBusy(false); }
  }

  const specialChoices = race && {
    driver: DRIVERS, team: TEAMS, options: race.special_category_options ?? SPECIAL_OPTIONS[race.round_number],
  }[race.special_category_type];

  const seasonOptions = { driver: DRIVERS, team: TEAMS, race: races.map(r => r.gp_name) };

  async function saveYearResults() {
    const unknown = SEASON_BETS.flatMap(b => tiedAnswers(yearFields[b.key]).filter(name => !seasonOptions[b.type].includes(name)));
    if (unknown.length) { setMsg(`Not saved. Unknown name: ${unknown.join(', ')}. Pick it from the list.`); return; }
    setBusy(true); setMsg('');
    try {
      // Only the answers: the lock has its own button.
      const answers = Object.fromEntries(SEASON_BETS.map(b => [b.key, tiedAnswers(yearFields[b.key]).join(',') || null]));
      await change(supabase.from('f1_year_results').update({ ...answers, updated_at: new Date().toISOString() }).eq('season', season));
      setMsg('Season results saved.');
    } catch (e) { setMsg('Error: ' + e.message); }
    finally { setBusy(false); }
  }

  async function toggleYearLock() {
    const next = !(yearResults?.is_bets_locked);
    setBusy(true); setMsg('');
    try {
      await change(supabase.from('f1_year_results').update({ is_bets_locked: next }).eq('season', season));
      setYearResults(r => ({ ...r, is_bets_locked: next }));
      setMsg(`Season bets ${next ? 'locked' : 'unlocked'}.`);
    } catch (e) { setMsg('Error: ' + e.message); }
    finally { setBusy(false); }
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

  const btnStyle = (variant = 'primary') => ({
    padding: '11px 18px', border: 'none', borderRadius: 'var(--radius)',
    fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', fontWeight: 700,
    cursor: busy ? 'default' : 'pointer',
    background: variant === 'primary' ? 'var(--f1)' : variant === 'danger' ? 'var(--danger)' : 'var(--elev)',
    color: variant === 'elev' ? 'var(--paper)' : 'var(--on-accent)',
    opacity: busy ? 0.7 : 1,
  });


  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh', paddingBottom: 40 }}>
      <div style={{ background: 'var(--card)', borderBottom: '1px solid var(--rule)', borderLeft: '4px solid var(--f1)', padding: '16px 16px 12px' }}>
        <div className="sport-col">
        <div style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 4 }}><Icon name="bolt" /> ADMIN PANEL</div>
        <h1 style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-title)', color: 'var(--text)', margin: 0 }}>F1 admin</h1>
        </div>
      </div>

      <div className="sport-col sport-pad">
      {/* Section tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--rule)' }}>
        {[['race', 'Race results'], ['season', 'Season bets']].map(([k, l]) => (
          <button key={k} onClick={() => setActiveSection(k)} style={{ flex: 1, padding: '11px 0', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', border: 'none', borderBottom: activeSection === k ? '2px solid var(--f1)' : '2px solid transparent', background: 'transparent', color: activeSection === k ? 'var(--f1)' : 'var(--mute)', marginBottom: -1 }}>
            {l}
          </button>
        ))}
      </div>

      <div style={{ padding: '16px', maxWidth: 560 }}>
        {msg && (
          <div style={{ padding: '10px 14px', marginBottom: 14, background: 'var(--elev)', borderRadius: 'var(--radius)', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>
            {msg}
          </div>
        )}

        {/* RACE RESULTS */}
        {activeSection === 'race' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Choice id="race" label="Select race" value={selectedId ?? ''} onChange={setSelectedId}
              options={races.map(r => [r.id, `R${r.round_number} — ${r.gp_name} ${r.is_scored ? '✓' : ''}`])} />

            {race && (
              <>
                <p style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--mute)', margin: 0 }}>
                  The first three fill in by themselves within about two hours of the start. Add the rest here, save, then score.
                </p>

                <Choice id="p1" label="P1 Winner" value={p1} onChange={setP1} empty="Select driver…" options={DRIVERS} />
                <Choice id="p2" label="P2 Second" value={p2} onChange={setP2} empty="Select driver…" options={DRIVERS} />
                <Choice id="p3" label="P3 Third" value={p3} onChange={setP3} empty="Select driver…" options={DRIVERS} />

                <Choice id="dnf" label="Did not finish" value="" onChange={name => setDnfs(all => [...all, name])}
                  empty="Add a driver…" options={DRIVERS.filter(d => !dnfs.includes(d))} />
                {dnfs.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {dnfs.map(name => (
                      <button key={name} type="button" className="f1-btn2" aria-label={`Remove ${name}`}
                        onClick={() => setDnfs(all => all.filter(d => d !== name))}>
                        {name} ✕
                      </button>
                    ))}
                  </div>
                )}

                <Choice id="team" label="Team — most points" value={team} onChange={setTeam} empty="Select team…" options={TEAMS} />

                {race.special_category_question && (specialChoices ? (
                  <Choice id="special" label={`Special: ${race.special_category_question}`} value={specialAns} onChange={setSpecialAns} empty="Select answer…"
                    options={specialAns && !specialChoices.includes(specialAns) ? [specialAns, ...specialChoices] : specialChoices} />
                ) : (
                  <div>
                    <label htmlFor="f1-admin-special" style={LABEL}>Special: {race.special_category_question}</label>
                    <input id="f1-admin-special" value={specialAns} onChange={e => setSpecialAns(e.target.value)} placeholder="Enter answer…" className="ffl-input" />
                  </div>
                ))}

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)' }}>
                  <input type="checkbox" id="unlock" checked={manualUnlock} onChange={e => setManualUnlock(e.target.checked)} />
                  <label htmlFor="unlock" style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--paper)', cursor: 'pointer' }}>
                    Manual unlock (allow late bet edits)
                  </label>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button onClick={saveRaceResult} disabled={busy} style={btnStyle('primary')}>Save result</button>
                  <button onClick={scoreRace} disabled={busy || !race.result_p1} style={btnStyle('elev')}>
                    {race.is_scored ? 'Score again' : 'Score race →'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* SEASON BETS */}
        {activeSection === 'season' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: yearResults?.is_bets_locked ? 'var(--danger)' : 'var(--positive)' }}>
                {yearResults?.is_bets_locked ? <><Icon name="lock" /> Locked</> : <><Icon name="unlock" /> Open</>}
              </span>
              <button onClick={toggleYearLock} disabled={busy} style={btnStyle('elev')}>
                {yearResults?.is_bets_locked ? 'Unlock bets' : 'Lock bets'}
              </button>
            </div>
            <p style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--mute)', margin: 0 }}>
              Everyone’s season bets get their points when you save, once the bets are locked. For a tie, write both names with a comma between them.
            </p>
            {Object.entries(seasonOptions).map(([type, names]) => (
              <datalist key={type} id={`season-${type}`}>{names.map(n => <option key={n} value={n} />)}</datalist>
            ))}
            {SEASON_BETS.map(({ key, label, type, points }) => (
              <div key={key}>
                <label htmlFor={`season-answer-${key}`} style={LABEL}>{label} ({points} points)</label>
                <input
                  id={`season-answer-${key}`} list={`season-${type}`}
                  value={yearFields[key] ?? ''}
                  onChange={e => setYearFields(f => ({ ...f, [key]: e.target.value || null }))}
                  placeholder="Enter result…"
                  className="ffl-input"
                />
              </div>
            ))}
            <button onClick={saveYearResults} disabled={busy} style={btnStyle('primary')}>Save season results</button>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
