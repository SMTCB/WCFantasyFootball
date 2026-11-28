import { LoadingRows } from '../../components/Skeleton';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAtpFinalsPicks } from '../../hooks/tennis/useAtpFinalsPicks';
import { TenHeader, PlayerName, CheckIcon, XIcon } from '../../components/tennis/TennisKit';

const SCORE_TIERS = [
  { range: [1, 5],   label: 'Unforced Error',     pts: 250 },
  { range: [6, 9],   label: 'Deuce',              pts: 750 },
  { range: [10, 12], label: 'Match Point',        pts: 1800 },
  { range: [13, 14], label: 'Championship Point', pts: 3500 },
  { range: [15, 15], label: 'The Perfect Slate',  pts: 7500 },
];

export default function TennisAtpFinalsScreen() {
  const navigate = useNavigate();
  const { atpTournament, groupMatches, knockoutMatches, myPickMap, loading, error, submitGroupPicks, submitKnockoutPicks } = useAtpFinalsPicks(2026);

  const [groupDraft, setGroupDraft] = useState({});
  const [knockoutDraft, setKnockoutDraft] = useState({});
  const [busy, setBusy] = useState(false);
  const [submitErr, setSubmitErr] = useState('');

  const header = (
    <TenHeader eyebrow="ATP Finals · 2026" title="ATP Finals picks" onBack={() => navigate('/tennis')} backLabel="Back to calendar" />
  );

  if (loading) {
    return <div className="ten-screen"><div className="sport-col ten-body">{header}<LoadingRows rows={5} /></div></div>;
  }
  if (error) {
    return <div className="ten-screen"><div className="sport-col ten-body">{header}<div className="ten-note red">{error}</div></div></div>;
  }

  const status = atpTournament?.status ?? 'upcoming';
  const isGroupOpen = status === 'roster_open';
  const isKnockoutOpen = status === 'qf_captain_open';
  const isCompleted = status === 'completed';

  const allGroupPicked = groupMatches.every(m => groupDraft[m.match_number] || myPickMap[m.match_number]);
  const allKnockoutPicked = knockoutMatches.every(m => knockoutDraft[m.match_number] || myPickMap[m.match_number]);

  const all = [...groupMatches, ...knockoutMatches];
  const decided = all.filter(m => m.winner_player_id);
  const correct = decided.filter(m => myPickMap[m.match_number] === m.winner_player_id).length;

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

            {(isGroupOpen || isKnockoutOpen || isCompleted) && groupMatches.length > 0 && (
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
              <form onSubmit={e => submit(e, knockoutMatches, knockoutDraft, submitKnockoutPicks, setKnockoutDraft)} className="ten-card">
                <div className="ten-thd">
                  <span>Knockouts · 3 matches</span>
                  <b>{isKnockoutOpen ? 'Open' : 'Locked'}</b>
                </div>
                {knockoutMatches.map((m, i) => (
                  <MatchPick key={m.match_number} match={m} first={i === 0}
                    label={i < knockoutMatches.length - 1 ? `SF${i + 1}` : 'Final'}
                    current={knockoutDraft[m.match_number] ?? myPickMap[m.match_number]}
                    locked={!isKnockoutOpen}
                    onChange={pid => setKnockoutDraft(prev => ({ ...prev, [m.match_number]: pid }))} />
                ))}
                {isKnockoutOpen && (
                  <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--ten-line)' }}>
                    {submitErr && <div className="ten-note red" role="alert">{submitErr}</div>}
                    <button type="submit" className="ten-btn" disabled={busy || !allKnockoutPicked}>
                      {busy ? 'Saving…' : 'Lock knockout picks'}
                    </button>
                  </div>
                )}
              </form>
            )}
          </div>

          <div className="sport-aside ten-col">
            <div className="ten-card">
              <div className="ten-card-head"><span className="ten-eb">Correct picks</span><span className="ten-eb">Pts</span></div>
              {SCORE_TIERS.map((t, i) => {
                const hit = decided.length === all.length && all.length > 0 && correct >= t.range[0] && correct <= t.range[1];
                return (
                  <div key={t.label} className={`ten-tr${i === 0 ? ' first' : ''}${hit ? ' me' : ''}`} style={{ gridTemplateColumns: '68px minmax(0,1fr) auto' }}>
                    <span className="ten-mono" style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-2)', fontWeight: 600 }}>
                      {t.range[0] === t.range[1] ? `${t.range[0]}` : `${t.range[0]}–${t.range[1]}`}/15
                    </span>
                    <span className="ten-clip" style={{ fontWeight: 700 }}>{t.label}</span>
                    <span className="ten-num">{t.pts.toLocaleString()}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MatchPick({ match, label, current, locked, onChange, first }) {
  const sides = [
    { id: match.player_a_id, name: match.player_a_name ?? 'To be decided' },
    { id: match.player_b_id, name: match.player_b_name ?? 'To be decided' },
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
