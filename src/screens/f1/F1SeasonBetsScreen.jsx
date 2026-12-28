import { LoadingRows } from '../../components/Skeleton';
import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { usePaddock } from '../../hooks/f1/usePaddock';
import { useSeason } from '../../hooks/useSeason';
import { driversOf, TEAMS } from '../../lib/f1/f1-data';
import { SEASON_BETS, seasonBetPoints, tiedAnswers } from '../../lib/f1/season-bets';
import { F1Header } from '../../components/f1/F1Kit';

function FieldInput({ field, value, onChange, races, season }) {
  const opts = field.type === 'driver' ? driversOf(season).map(d => [d, d])
    : field.type === 'team' ? TEAMS.map(t => [t, t])
      : races.map(r => [r.gp_name, `R${r.round_number} · ${r.gp_name}`]);
  const placeholder = field.type === 'driver' ? 'Choose a driver' : field.type === 'team' ? 'Choose a team' : 'Choose a race';
  return (
    <select
      className="f1-select"
      aria-label={field.label}
      value={value ?? ''}
      onChange={e => onChange(e.target.value || null)}
      style={{ color: value ? 'var(--paper)' : 'var(--mute)' }}
    >
      <option value="">{placeholder}</option>
      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

export default function F1SeasonBetsScreen() {
  const { paddockId } = useParams();
  const { user } = useAuth();
  const { myPaddocks, loading: loadingPaddocks } = usePaddock();
  const paddock = myPaddocks.find(p => p.paddock_id === paddockId);
  const season = useSeason('f1', paddock?.season, loadingPaddocks);

  const [races, setRaces] = useState([]);
  const [yearResults, setYearResults] = useState(null);
  const [bet, setBet] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!user?.id || !season) return;
    Promise.all([
      supabase.from('f1_races').select('round_number, gp_name').eq('season', season).order('round_number'),
      supabase.from('f1_year_results').select('*').eq('season', season).maybeSingle(),
      supabase.from('f1_bets_year').select('*').eq('user_id', user.id).eq('season', season).maybeSingle(),
    ]).then(([{ data: r }, { data: yr }, { data: b }]) => {
      setRaces(r ?? []);
      setYearResults(yr);
      if (b) {
        const fields = {};
        SEASON_BETS.forEach(f => { fields[f.key] = b[f.key] ?? null; });
        setBet(fields);
      }
      setLoading(false);
    });
  }, [user?.id, season]);

  const isLocked = yearResults?.is_bets_locked ?? false;

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr('');
    try {
      const payload = {
        user_id: user.id, season,
        ...bet,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('f1_bets_year').upsert(payload, { onConflict: 'user_id,season' });
      if (error) throw error;
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setErr(e.code === '42501' ? 'Season bets are locked. Your last saved bets count.' : e.message);
    } finally { setSaving(false); }
  }

  function setField(key, val) {
    setSaved(false);
    setBet(b => ({ ...b, [key]: val }));
  }

  if (loading) {
    return <div className="f1-screen"><div className="sport-col f1-body"><LoadingRows rows={5} /></div></div>;
  }

  const answered = SEASON_BETS.filter(f => bet[f.key]).length;
  const pointsFor = f => seasonBetPoints(f, bet[f.key], yearResults);
  const settled = SEASON_BETS.filter(f => pointsFor(f) != null);
  const right = settled.filter(f => pointsFor(f) > 0).length;
  const points = settled.reduce((sum, f) => sum + pointsFor(f), 0);
  const raceName = name => {
    const r = races.find(x => x.gp_name === name);
    return r ? `R${r.round_number} · ${name}` : name;
  };

  const eyebrow = [
    paddock?.name ?? 'F1 league',
    isLocked ? 'bets locked' : 'bets open',
  ].join(' · ');

  return (
    <div className="f1-screen">
      <form onSubmit={handleSubmit} className="sport-col f1-body">
        <F1Header eyebrow={eyebrow} title="Season bets" />

        <section className="f1-live" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }} aria-label="Season bets summary">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
            <span className="f1-h" style={{ fontSize: 'var(--fs-heading)', color: 'var(--on-accent)' }}>
              {settled.length > 0
                ? `${right} of ${settled.length} settled bets right`
                : `${answered} of ${SEASON_BETS.length} bets made`}
            </span>
            {settled.length > 0 && <span className="f1-pill gold">{points} PTS</span>}
          </div>
          <div className="f1-progress" aria-hidden="true">
            {SEASON_BETS.map(f => {
              const pts = pointsFor(f);
              const cls = pts == null ? '' : pts > 0 ? 'on' : 'off';
              return <span key={f.key} className={cls} style={pts == null && bet[f.key] ? { background: 'var(--f1-navy-mute)' } : undefined} />;
            })}
          </div>
          <span className="f1-mono" style={{ fontSize: 'var(--fs-micro)', color: 'var(--f1-navy-mute)' }}>
            200 pts for a champion, 100 for every other right answer · settles after the final race
          </span>
        </section>

        {isLocked && <div className="f1-note mute">Season bets are locked. Your answers are below.</div>}

        <div className="sport-cards" style={{ gap: 10 }}>
          {SEASON_BETS.map(field => {
            const answers = tiedAnswers(yearResults?.[field.key]);
            const result = answers.length > 0;
            const mine = bet[field.key];
            const isRight = pointsFor(field) > 0;
            return (
              <div key={field.key} className="f1-card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className="f1-eb">{field.label}</span>
                  {result && mine
                    ? <span className={`f1-pill ${isRight ? 'done' : 'off'}`}>{isRight ? `+${field.points} right` : 'Wrong'}</span>
                    : result ? <span className="f1-pill mute">No bet</span>
                    : isLocked && <span className="f1-pill mute">Pending</span>}
                </div>
                {isLocked ? (
                  <span style={{ fontWeight: 700, fontSize: 'var(--fs-body-lg)', color: mine ? 'var(--paper)' : 'var(--mute)' }}>
                    {mine ? (field.type === 'race' ? raceName(mine) : mine) : 'No answer'}
                  </span>
                ) : (
                  <FieldInput field={field} value={mine} onChange={val => setField(field.key, val)} races={races} season={season} />
                )}
                {result && !isRight && (
                  <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-2)' }}>
                    Answer: {answers.map(a => field.type === 'race' ? raceName(a) : a).join(' or ')}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {err && <div className="f1-note red">{err}</div>}

        {!isLocked && (
          <button type="submit" className={`f1-btn${saved ? ' done' : ''}`} disabled={saving} style={{ maxWidth: 420, alignSelf: 'center' }}>
            {saved ? 'Season bets saved' : saving ? 'Saving…' : 'Save season bets'}
          </button>
        )}
      </form>
    </div>
  );
}
