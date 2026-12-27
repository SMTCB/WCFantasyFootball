import Label from './Label';
import SectionSocial from './SectionSocial';
import { Icon } from '../../UiIcons';
import { FT_INK, FT_RULE, FT_MUTE, FT_GOLD, FT_MONO, FT_SERIF, FT_BODY, FT_SECTION_TEXT } from './palette';

function StatList({ title, rows, render }) {
  if (!rows?.length) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-micro)', color: FT_MUTE, marginBottom: 4 }}>{title}</div>
      {rows.map((r, i) => (
        <div key={r.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, padding: '2px 0' }}>
          <span><span style={{ color: FT_MUTE }}>{i + 1}.</span> <strong style={{ color: FT_INK }}>{r.name}</strong></span>
          <span style={{ fontFamily: FT_MONO }}>{render(r)}</span>
        </div>
      ))}
    </div>
  );
}

export default function PaperBets({ leagues, ai, ft }) {
  const withBets = (leagues ?? []).filter(l => l?.bets && (l.bets.last || l.bets.open?.length));
  if (withBets.length === 0) return null;
  return (
    <div style={{ marginBottom: 20, borderTop: `1px solid ${FT_RULE}`, paddingTop: 18 }}>
      <Label><Icon name="flame" /> As Apostas</Label>
      {ai?.bets_take && (
        <p style={{ fontFamily: FT_SERIF, fontStyle: 'italic', fontSize: 'var(--fs-body)', color: FT_INK, lineHeight: 1.6, margin: '0 0 14px' }}>
          {ai.bets_take}
        </p>
      )}
      {withBets.map((l, i) => {
        const b = l.bets;
        return (
          <div key={i} style={{ marginBottom: 16 }}>
            {withBets.length > 1 && (
              <div style={{ fontFamily: FT_SERIF, fontWeight: 700, color: FT_INK, marginBottom: 8 }}>{l.name}</div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 24 }}>
              <div>
                <div style={{ fontFamily: FT_BODY, fontWeight: 700, fontSize: 'var(--fs-label)', color: FT_INK, marginBottom: 8 }}>Última aposta</div>
                {b.last && (
                  <>
                    <div style={{ fontFamily: FT_SERIF, fontSize: 'var(--fs-body)', color: FT_INK, lineHeight: 1.35 }}>{b.last.title}</div>
                    <div style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-micro)', color: FT_GOLD, margin: '4px 0 6px' }}>{b.last.reward}</div>
                    <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, lineHeight: 1.5 }}>
                      {b.last.winners.length === 0
                        ? `Ninguém acertou (${b.last.submissions} ${b.last.submissions === 1 ? 'palpite' : 'palpites'}).`
                        : `Acertaram ${b.last.winners.length} de ${b.last.submissions}: ${b.last.winners.join(', ')}.`}
                    </div>
                  </>
                )}
                {b.open?.length > 0 && (
                  <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginTop: 10 }}>
                    A decorrer: {b.open.map(o => o.title).join(' · ')}
                  </div>
                )}
              </div>
              <div>
                <div style={{ fontFamily: FT_BODY, fontWeight: 700, fontSize: 'var(--fs-label)', color: FT_INK, marginBottom: 8 }}>
                  Historial · {b.total} {b.total === 1 ? 'aposta resolvida' : 'apostas resolvidas'}
                </div>
                <StatList title="QUEM MAIS APOSTA" rows={b.mostActive} render={r => `${r.answered} apostas`} />
                <StatList title="MAIS CERTEIROS" rows={b.mostAccurate} render={r => `${r.accuracy}% (${r.correct}/${r.answered})`} />
                <StatList title="PIOR PONTARIA" rows={b.coldest} render={r => `${r.accuracy}% (${r.correct}/${r.answered})`} />
              </div>
            </div>
          </div>
        );
      })}
      <SectionSocial sectionKey="bets" ft={ft} />
    </div>
  );
}
