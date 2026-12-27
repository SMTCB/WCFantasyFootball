import Label from './Label';
import { Icon } from '../../UiIcons';
import { FT_INK, FT_CREAM, FT_RULE, FT_MUTE, FT_GOLD, FT_MONO, FT_SERIF, FT_BODY, FT_SECTION_TEXT, FT_UP, FT_DOWN } from './palette';

function MoveBadge({ move }) {
  if (move === null || move === undefined) return null;
  if (move === 0) return <span style={{ color: FT_MUTE, fontFamily: FT_MONO, fontSize: 'var(--fs-micro)' }} aria-label="Sem alteração">=</span>;
  const up = move > 0;
  return (
    <span
      style={{ color: up ? FT_UP : FT_DOWN, fontFamily: FT_MONO, fontSize: 'var(--fs-micro)', fontWeight: 700 }}
      aria-label={up ? `Subiu ${move}` : `Desceu ${-move}`}
    >
      {up ? '▲' : '▼'}{Math.abs(move)}
    </span>
  );
}

function LeagueTable({ league }) {
  if (!league.table?.length) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {(league.standings ?? []).map((line, j) => (
          <div key={j} style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, lineHeight: 1.6 }}>{line}</div>
        ))}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {league.table.map(r => (
        <div key={r.name} style={{ display: 'grid', gridTemplateColumns: '22px 1fr auto 34px', alignItems: 'baseline', gap: 6, padding: '4px 0', borderBottom: `1px dotted ${FT_RULE}` }}>
          <span style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-micro)', color: FT_MUTE }}>{r.rank}</span>
          <span style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_INK, fontWeight: r.rank === 1 ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
          <span style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT }}>{r.pts} pts</span>
          <span style={{ textAlign: 'right' }}><MoveBadge move={r.move} /></span>
        </div>
      ))}
    </div>
  );
}

function RoundScores({ round }) {
  const scores = [...(round?.scores ?? [])].sort((a, b) => b.pts - a.pts);
  if (scores.length === 0) return null;
  const max = Math.max(...scores.map(s => s.pts), 1);
  return (
    <div style={{ marginTop: 14 }}>
      <Label>Jornada{round.number ? ` ${round.number}` : ''} · pontos de cada um</Label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {scores.map((s, i) => (
          <div key={s.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(70px, 110px) 1fr 30px', alignItems: 'center', gap: 8 }}>
            <span style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_INK, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
            <span style={{ display: 'block', height: 8, background: FT_CREAM }}>
              <span style={{ display: 'block', height: '100%', width: `${Math.max(4, (s.pts / max) * 100)}%`, background: i === 0 ? FT_GOLD : FT_INK }} />
            </span>
            <span style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, textAlign: 'right' }}>{s.pts}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// The table of each league, with who moved, and what everybody scored in the round.
export default function Standings({ leagues }) {
  const withStandings = (leagues ?? []).filter(l => l?.table?.length > 0 || l?.standings?.length > 0);
  if (withStandings.length === 0) return null;
  return (
    <div style={{ marginBottom: 20, borderTop: `1px solid ${FT_RULE}`, paddingTop: 18 }}>
      <Label><Icon name="chart" /> Classificação</Label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
        {withStandings.map((l, i) => (
          <div key={i}>
            <div style={{ fontFamily: FT_SERIF, fontWeight: 700, fontSize: 'var(--fs-body)', color: FT_INK, marginBottom: 6 }}>
              {l.name}
            </div>
            <LeagueTable league={l} />
            <RoundScores round={l.round} />
          </div>
        ))}
      </div>
    </div>
  );
}
