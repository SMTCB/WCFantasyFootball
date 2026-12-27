import Masthead from './Masthead';
import PaperBets from './PaperBets';
import RoundRecap from './RoundRecap';
import SectionSocial from './SectionSocial';
import Standings from './Standings';
import { Icon } from '../../UiIcons';
import { FT_INK, FT_PAPER, FT_RULE, FT_MUTE, FT_GOLD, FT_SERIF, FT_BODY, FT_SECTION_TEXT } from './palette';

function FtSection({ label, content, sectionKey, ft }) {
  if (!content) return null;
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginBottom: 6 }}>
        {label}
      </div>
      <p style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-body)', color: FT_SECTION_TEXT, lineHeight: 1.65, margin: '0 0 8px' }}>
        {content}
      </p>
      <SectionSocial sectionKey={sectionKey} ft={ft} />
    </div>
  );
}

export default function Edition({ edition, ft, ...masthead }) {
  return (
    <div style={{ background: FT_PAPER, color: FT_INK, fontFamily: FT_BODY, padding: '24px 20px 32px' }}>

      <Masthead edition={edition} {...masthead} />

      {/* Commissioner notices — verbatim, so an admin announcement is never lost in the AI copy */}
      {(edition.raw_input?.announcements ?? []).map((a, i) => (
        <div key={i} style={{ background: FT_INK, color: FT_PAPER, padding: '12px 14px', marginBottom: 16 }}>
          <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_GOLD, marginBottom: 6 }}>
            <Icon name="megaphone" /> Aviso do comissário{a.league ? ` · ${a.league}` : ''}
          </div>
          <div style={{ fontFamily: FT_SERIF, fontWeight: 700, fontSize: 'var(--fs-body)', lineHeight: 1.3 }}>{a.headline}</div>
          {(a.bullets ?? []).map((b, j) => (
            <div key={j} style={{ fontFamily: FT_SERIF, fontSize: 'var(--fs-label)', lineHeight: 1.5, marginTop: 4 }}>{b}</div>
          ))}
        </div>
      ))}

      {/* Lead story */}
      {edition.headline && (
        <div style={{ marginBottom: 20 }}>
          <h2 style={{ fontFamily: FT_SERIF, fontWeight: 700, fontSize: 'var(--fs-title)', lineHeight: 1.2, color: FT_INK, margin: '0 0 10px' }}>
            {edition.headline}
          </h2>
          {edition.deck && (
            <p style={{ fontFamily: FT_SERIF, fontSize: 'var(--fs-body)', lineHeight: 1.65, color: FT_INK, margin: '0 0 8px', fontStyle: 'italic' }}>
              {edition.deck}
            </p>
          )}
          <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginTop: 10 }}>
            Redação d'O Jornal
          </div>
          <SectionSocial sectionKey="lead" ft={ft} />
        </div>
      )}

      {/* Round recap, classification with movement + round scores, then bets */}
      <RoundRecap ai={edition.raw_input?.ai} ft={ft} />
      <Standings leagues={edition.raw_input?.leagues} />
      <PaperBets leagues={edition.raw_input?.leagues} ai={edition.raw_input?.ai} ft={ft} />

      {/* Hot Take / Wooden Spoon / Transfer Desk — 3-column grid on wide, stacked on narrow */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20, borderTop: `1px solid ${FT_RULE}`, paddingTop: 18 }}>
        {edition.hot_take && (
          <FtSection label={<><Icon name="flame" /> Opinião Quente</>} content={edition.hot_take} sectionKey="hot_take" ft={ft} />
        )}
        {edition.wooden_spoon && (
          <FtSection label={<><Icon name="spoon" /> Colher de Pau</>} content={edition.wooden_spoon} sectionKey="scores" ft={ft} />
        )}
        {edition.transfer_rumour && (
          <FtSection label={<><Icon name="newspaper" /> Mercado</>} content={edition.transfer_rumour} sectionKey="transfers" ft={ft} />
        )}
      </div>
    </div>
  );
}
