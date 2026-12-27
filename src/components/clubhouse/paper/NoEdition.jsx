import { FT_INK, FT_PAPER, FT_MUTE, FT_GOLD, FT_MONO, FT_SERIF, FT_SLAB, FT_BODY } from './palette';

export default function NoEdition({ isOwner, onGenerate, generating, genError }) {
  return (
    <div style={{ background: FT_PAPER, color: FT_INK, padding: '48px 20px', textAlign: 'center' }}>
      <div style={{ fontFamily: FT_SLAB, fontSize: 'var(--fs-title)', letterSpacing: '.04em', color: FT_INK, marginBottom: 4 }}>
        O Jornal
      </div>
      <div style={{ height: 2, background: FT_INK, maxWidth: 200, margin: '0 auto 20px' }} />
      <p style={{ fontFamily: FT_SERIF, fontSize: 'var(--fs-body)', color: FT_MUTE, fontStyle: 'italic', lineHeight: 1.6, marginBottom: 24, maxWidth: 320, margin: '0 auto 24px' }}>
        Ainda não há edição publicada hoje. O Jornal ganha vida assim que as tuas ligas arrancarem.
      </p>
      {isOwner && (
        <div>
          <button
            onClick={onGenerate}
            disabled={generating}
            style={{
              minHeight: 'var(--tap)', padding: '11px 24px',
              border: 'none',
              background: FT_GOLD,
              color: FT_PAPER,
              fontFamily: FT_MONO,
              fontSize: 'var(--fs-micro)',
              fontWeight: 700,
              cursor: generating ? 'default' : 'pointer',
            }}
          >
            {generating ? 'A gerar…' : 'Publicar edição especial →'}
          </button>
          {genError && (
            <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)', marginTop: 10 }}>{genError}</div>
          )}
          <p style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginTop: 10 }}>
            Como dono do Clubhouse · máx. 1 por cada 4 horas
          </p>
        </div>
      )}
    </div>
  );
}
