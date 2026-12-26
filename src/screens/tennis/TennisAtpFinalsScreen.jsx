import { LoadingRows } from '../../components/Skeleton';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAtpFinalsPicks } from '../../hooks/tennis/useAtpFinalsPicks';
import { usePlayerBox } from '../../hooks/tennis/usePlayerBox';
import { useSeason } from '../../hooks/useSeason';
import { TenHeader, PlayerName, CheckIcon, XIcon } from '../../components/tennis/TennisKit';
import { picksOpen, useNow } from '../../lib/tennis/tennis-data';

// The same as MATCH_PTS in supabase/functions/score-atp-finals.
const MATCH_PTS = { group: 3, sf: 5, final: 8 };
const POINTS = [['group', 'Each group match', 12], ['sf', 'Each semi-final', 2], ['final', 'The final', 1]];
const MOST = POINTS.reduce((sum, [type, , matches]) => sum + MATCH_PTS[type] * matches, 0);

export default function TennisAtpFinalsScreen() {
  const navigate = useNavigate();
  const now = useNow();
  const { activeBox, loading: boxLoading } = usePlayerBox();
  const season = useSeason('tennis', activeBox?.season_year, boxLoading);
  const { atpTournament, groupMatches, knockoutMatches, myPickMap, loading, error, submitGroupPicks, submitKnockoutPicks } = useAtpFinalsPicks(season);

  const [groupDraft, setGroupDraft] = useState({});
  const [knockoutDraft, setKnockoutDraft] = useState({});
  const [busy, setBusy] = useState(false);
  const [submitErr, setSubmitErr] = useState('');

  const header = (
    <TenHeader eyebrow={`ATP Finals${season ? ` · ${season}` : ''}`} title="ATP Finals picks" onBack={() => navigate('/tennis')} backLabel="Back to calendar" />
  );

  if (loading) {
    return <div className="ten-screen"><div className="sport-col ten-body">{header}<LoadingRows rows={5} /></div></div>;
  }
  if (error) {
    return <div className="ten-screen"><div className="sport-col ten-body">{header}<div className="ten-note red">{error}</div></div></div>;
  }

  const status = atpTournament?.status ?? 'upcoming';
  const isGroupOpen = picksOpen(atpTournament, now);
  const isKnockoutOpen = status === 'qf_captain_open';
  const isCompleted = status === 'completed';

  const allGroupPicked = groupMatches.every(m => groupDraft[m.match_number] || myPickMap[m.match_number]);
  // A knockout match can be picked once its two players are known, until it has a winner.
  const nowOpen = knockoutMatches.filter(m => isKnockoutOpen && m.player_a_id && m.player_b_id && !m.winner_player_id);
  const allKnockoutPicked = nowOpen.every(m => knockoutDraft[m.match_number] || myPickMap[m.match_number]);

  const all = [...groupMatches, ...knockoutMatches];
  const decided = all.filter(m => m.winner_player_id);
  const right = decided.filter(m => myPickMap[m.match_number] === m.winner_player_id);
  const correct = right.length;
  const points = right.reduce((sum, m) => sum + (MATCH_PTS[m.match_type] ?? 0), 0);

  async function submit(e, matches, draft, save, clear) {
    e.preventDefault();
    setBusy(true); setSubmitErr('');
    try {
      const picks = matches.map(m => ({
        match_number: m.match_number,
        picked_player_id: draft[m.match_number] ?? myPickMap[m.match_number],
      })).filter(p => p.picked_player_id);
      await save(picks);
      clear({});
    } catch (e2) {
      setSubmitErr(e2.message);
    } finally { setBusy(false); }
  }

  const head = status === 'upcoming' ? 'Next up'
    : isGroupOpen ? 'Group picks open'
    : isKnockoutOpen ? 'Knockout picks open'
    : isCompleted ? 'Final' : 'In play';

  return (
    <div className="ten-screen">
      <div className="sport-col ten-body">
        {header}
        <div className="sport-split">
          <div className="sport-main ten-col">
            <section className="ten-bd ten-hero" aria-label={head}>
              <div className="hd">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                  <span className="ten-amb">{head}</span>
                  <p className="ten-sub" style={{ margin: 0 }}>
                    Pick the winner of all 15 matches: 12 in the groups, then the two semi-finals and the final.
                  </p>
                </div>
                {decided.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                    <span className="ten-num ten-big">{correct}/{decided.length}</span>
                    <span className="ten-eb">Correct</span>
                  </div>
                )}
              </div>
            </section>

            {status === 'upcoming' && (
              <div className="ten-card" style={{ padding: 16 }}>
                <p className="ten-sub" style={{ margin: 0 }}>The groups are not drawn yet. Check back closer to the ATP Finals.</p>
              </div>
            )}

            {(status === 'roster_open' || isKnockoutOpen || isCompleted) && groupMatches.length > 0 && (
              <form onSubmit={e => submit(e, groupMatches, groupDraft, submitGroupPicks, setGroupDraft)} className="ten-card">
                <div className="ten-thd">
                  <span>Group stage · 12 matches</span>
                  <b>{isGroupOpen ? 'Open' : 'Locked'}</b>
                </div>
                {groupMatches.map((m, i) => (
                  <MatchPick key={m.match_number} match={m} first={i === 0}
                    current={groupDraft[m.match_number] ?? myPickMap[m.match_number]}
                    locked={!isGroupOpen}
                    onChange={pid => setGroupDraft(prev => ({ ...prev, [m.match_number]: pid }))} />
                ))}
                {isGroupOpen && (
                  <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--ten-line)' }}>
                    {submitErr && <div className="ten-note red" role="alert">{submitErr}</div>}
                    <button type="submit" className="ten-btn" disabled={busy || !allGroupPicked}>
                      {busy ? 'Saving…' : 'Lock group picks'}
                    </button>
                  </div>
                )}
              </form>
            )}

            {(isKnockoutOpen || isCompleted) && knockoutMatches.length > 0 && (
              <form onSubmit={e => submit(e, nowOpen, knockoutDraft, submitKnockoutPicks, setKnockoutDraft)} className="ten-card">
                <div className="ten-thd">
                  <span>Knockouts · 3 matches</span>
                  <b>{isKnockoutOpen ? 'Open' : 'Locked'}</b>
                </div>
                {knockoutMatches.map((m, i) => (
                  <MatchPick key={m.match_number} match={m} first={i === 0}
                    label={m.match_type === 'final' ? 'Final' : `SF${i + 1}`}
                    current={knockoutDraft[m.match_number] ?? myPickMap[m.match_number]}
                    locked={!nowOpen.includes(m)}
                    onChange={pid => setKnockoutDraft(prev => ({ ...prev, [m.match_number]: pid }))} />
                ))}
                {nowOpen.length > 0 && (
                  <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--ten-line)' }}>
                    {nowOpen.length < knockoutMatches.length && <p className="ten-sub" style={{ margin: 0 }}>Each match can be picked once its two players are known, until it has been played.</p>}
                    {submitErr && <div className="ten-note red" role="alert">{submitErr}</div>}
                    <button type="submit" className="ten-btn" disabled={busy || !allKnockoutPicked}>
                      {busy ? 'Saving…' : 'Save knockout picks'}
                    </button>
                  </div>
                )}
              </form>
            )}
          </div>

          <div className="sport-aside ten-col">
            <div className="ten-card">
              <div className="ten-card-head"><span className="ten-eb">Each right pick</span><span className="ten-eb">Pts</span></div>
              {[...POINTS.map(([type, label]) => [label, MATCH_PTS[type]]), ['All 15 right', MOST], ...(decided.length > 0 ? [['You so far', points]] : [])].map(([label, pts], i) => (
                <div key={label} className={`ten-tr${i === 0 ? ' first' : ''}${label === 'You so far' ? ' me' : ''}`} style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                  <span className="ten-clip" style={{ fontWeight: 700 }}>{label}</span>
                  <span className="ten-num">{pts}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MatchPick({ match, label, current, locked, onChange, first }) {
  const sides = [
    { id: match.player_a_id, name: match.player_a?.player_name ?? 'To be decided' },
    { id: match.player_b_id, name: match.player_b?.player_name ?? 'To be decided' },
  ];
  const result = match.winner_player_id;
  return (
    <div className={`ten-mp${first ? ' first' : ''}`} role="radiogroup" aria-label={label ?? `Match ${match.match_number}`}>
      <span className="ten-eb">{label ?? `M${match.match_number}`}</span>
      {sides.map((p, i) => {
        const on = !!p.id && current === p.id;
        const won = result && result === p.id;
        const wrong = result && on && !won;
        return (
          <button key={p.id ?? i} type="button" role="radio" aria-checked={on}
            className={`ten-opt opt${wrong ? ' wrong' : ''}`} disabled={locked || !p.id}
            onClick={() => onChange(p.id)}>
            <span className="tx"><span>{p.id ? <PlayerName name={p.name} /> : p.name}</span>{won && <span className="d">WINNER</span>}</span>
            {on && (wrong ? <XIcon size={12} /> : <CheckIcon size={13} />)}
          </button>
        );
      })}
    </div>
  );
}
