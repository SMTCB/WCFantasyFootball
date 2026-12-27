import Label from './Label';
import SectionSocial from './SectionSocial';
import { Icon } from '../../UiIcons';
import { FT_INK, FT_RULE, FT_BODY, FT_SECTION_TEXT } from './palette';

export default function RoundRecap({ ai, ft }) {
  if (!ai?.round_recap && !(ai?.movers?.length > 0)) return null;
  return (
    <div style={{ marginBottom: 20, borderTop: `1px solid ${FT_RULE}`, paddingTop: 18 }}>
      <Label><Icon name="newspaper" /> Crónica da jornada</Label>
      {ai.round_recap && (
        <p style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-body)', color: FT_SECTION_TEXT, lineHeight: 1.65, margin: '0 0 12px' }}>
          {ai.round_recap}
        </p>
      )}
      {ai.movers?.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {ai.movers.map((m, i) => (
            <div key={i} style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, lineHeight: 1.5 }}>
              <strong style={{ color: FT_INK }}>{m.name}</strong> — {m.line}
            </div>
          ))}
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        <SectionSocial sectionKey="recap" ft={ft} />
      </div>
    </div>
  );
}
