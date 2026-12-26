// Makes the calendar for head-to-head leagues.
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabase';
import { MONO, BODY } from './look';
import { HubSectionLabel, LifecycleOp } from './parts';

// H2H Calendar management panel — used in both desktop and mobile commissioner views
export function H2HCalendarSection({ leagueId, tournamentId, isMobile = false }) {
  const [matchdays,       setMatchdays]       = useState([]);
  const [startMatchday,   setStartMatchday]   = useState('');
  const [scheduleCount,   setScheduleCount]   = useState(null); // null = not yet loaded
  const [generating,      setGenerating]      = useState(false);
  const [msg,             setMsg]             = useState(null);

  // Load available matchday IDs + check if a schedule already exists
  useEffect(() => {
    if (!leagueId || !tournamentId) return;
    let cancelled = false;

    (async () => {
      // Available matchdays from matchday_deadlines for this tournament, ordered by round
      const { data: rows } = await supabase
        .from('matchday_deadlines')
        .select('matchday_id')
        .eq('tournament_id', tournamentId)
        .order('deadline_at', { ascending: true });

      // Deduplicate (multiple leagues share the same tournament deadlines)
      const seen = new Set();
      const mds = (rows ?? [])
        .map(r => r.matchday_id)
        .filter(id => { if (seen.has(id)) return false; seen.add(id); return true; });

      // Count existing h2h_schedule rows for this league
      const { count } = await supabase
        .from('h2h_schedule')
        .select('id', { count: 'exact', head: true })
        .eq('league_id', leagueId);

      if (cancelled) return;
      setMatchdays(mds);
      if (mds.length > 0 && !startMatchday) setStartMatchday(mds[0]);
      setScheduleCount(count ?? 0);
    })();

    return () => { cancelled = true; };
  }, [leagueId, tournamentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const generate = async () => {
    if (!startMatchday) return;
    setGenerating(true);
    setMsg(null);
    try {
      const { data, error } = await supabase.rpc('generate_h2h_schedule', {
        p_league_id:         leagueId,
        p_start_matchday_id: startMatchday,
      });
      if (error) throw error;
      setMsg({ type: 'ok', text: `Calendar generated — ${data.matchdays_scheduled} matchdays scheduled for ${data.managers} managers.` });
      setScheduleCount(data.matchdays_scheduled * Math.ceil(data.managers / 2));
    } catch (err) {
      setMsg({ type: 'err', text: `Failed: ${err.message}` });
    } finally {
      setGenerating(false);
    }
  };

  const isGenerated = scheduleCount !== null && scheduleCount > 0;
  const genDisabled = generating || !startMatchday;

  const infoBox = isGenerated ? (
    <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid rgba(34,197,94,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--positive)' }}>Active · </span>
      H2H schedule is in place. Managers can view it on the H2H tab. Results are calculated automatically once every match in a round finishes.
      <br /><br />
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--warn)' }}>Re-generate · </span>
      To regenerate (e.g. after a new manager joins), pick a new start matchday below. Only unresolved future matchdays are overwritten — completed rounds are preserved.
    </div>
  ) : (
    <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid rgba(240,180,0,0.2)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--gold-text)' }}>Setup required · </span>
      Pick the first matchday for H2H play and click Generate. All managers currently in the league will be included. If a new manager joins later, regenerate from the next unplayed matchday.
    </div>
  );

  const selectAndBtn = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Start from matchday</span>
      <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
        {matchdays.length > 0 ? (
          <select
            value={startMatchday}
            onChange={e => setStartMatchday(e.target.value)}
            className="ffl-input" style={{ flex: 1 }}
          >
            {matchdays.map(md => (
              <option key={md} value={md}>{md}</option>
            ))}
          </select>
        ) : (
          <span role="status" aria-label="Loading matchdays" aria-busy="true" className="ffl-skeleton ffl-skeleton--line" style={{ flex: 1 }} />
        )}
        <button
          onClick={generate}
          disabled={genDisabled}
          style={{
            background: 'transparent',
            border: `1px solid ${genDisabled ? 'var(--rule)' : 'var(--gold)'}`,
            color: genDisabled ? 'var(--mute)' : 'var(--gold-text)',
            fontFamily: MONO, fontSize: 'var(--fs-label)',
            padding: '0 14px', cursor: genDisabled ? 'not-allowed' : 'pointer',
            flexShrink: 0, whiteSpace: 'nowrap',
          }}
        >
          {generating ? '…' : isGenerated ? 'REGEN ↻' : 'GENERATE ↻'}
        </button>
      </div>
      {msg && (
        <div style={{ padding: '8px 10px', background: msg.type === 'ok' ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)', border: `1px solid ${msg.type === 'ok' ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`, fontFamily: MONO, fontSize: 'var(--fs-label)', color: msg.type === 'ok' ? 'var(--positive)' : 'var(--danger)' }}>
          {msg.text}
        </div>
      )}
    </div>
  );

  if (!isMobile) {
    return (
      <LifecycleOp
        title="H2H calendar"
        status={isGenerated ? 'GENERATED' : 'Not yet generated'}
        statusTone={isGenerated ? 'var(--positive)' : 'var(--gold)'}
        when="After all managers join. Regenerate from the next unplayed matchday if a new manager joins later."
      >
        {infoBox}
        {selectAndBtn}
      </LifecycleOp>
    );
  }

  return (
    <div>
      <HubSectionLabel
        label="H2H calendar"
        sub={isGenerated ? 'GENERATED' : 'Not yet generated'}
        tone={isGenerated ? 'var(--positive)' : 'var(--gold)'}
      />
      <div style={{ padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {infoBox}
        {selectAndBtn}
      </div>
    </div>
  );
}
