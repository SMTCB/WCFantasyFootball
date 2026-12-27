import { useEffect, useState } from 'react';
import { FT_INK, FT_MUTE, FT_GOLD, FT_SERIF, FT_BODY } from './palette';

const REGEN_COOLDOWN_MS = 4 * 60 * 60 * 1000;

// How long until the owner can ask for the next edition, shown in the masthead. Null: right now.
function useRegenCooldown(generatedAt) {
  const [label, setLabel] = useState(null);
  useEffect(() => {
    if (!generatedAt) { setLabel(null); return; }
    const nextAt = new Date(generatedAt).getTime() + REGEN_COOLDOWN_MS;
    function tick() {
      const remaining = nextAt - Date.now();
      if (remaining <= 0) { setLabel(null); return; }
      const h = Math.floor(remaining / 3600000);
      const m = Math.floor((remaining % 3600000) / 60000);
      setLabel(`${h}h${String(m).padStart(2, '0')}m`);
    }
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [generatedAt]);
  return label;
}

export default function Masthead({ edition, circleName, isOwner, onGenerate, generating, genError }) {
  const dateLabel = new Date(edition.edition_date).toLocaleDateString('pt-PT', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  const cooldownLabel = useRegenCooldown(edition.generated_at);
  return (
    <div style={{ textAlign: 'center', paddingBottom: 14, marginBottom: 18, borderBottom: `3px double ${FT_INK}` }}>
      <div style={{ fontFamily: FT_SERIF, fontWeight: 700, fontSize: 'var(--fs-title)', letterSpacing: '-0.01em', color: FT_INK, lineHeight: 1, marginBottom: 6 }}>
        O Jornal
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE }}>
        <span>Edição n.º {edition.edition_number} · {dateLabel} · {circleName}</span>
        {isOwner && (
          cooldownLabel ? (
            <span>↻ Regenerar (dono · próxima em {cooldownLabel})</span>
          ) : (
            <button
              onClick={onGenerate}
              disabled={generating}
              style={{
                border: 'none',
                background: 'transparent',
                color: FT_GOLD,
                fontFamily: FT_BODY,
                fontSize: 'var(--fs-label)',
                fontWeight: 700,
                cursor: generating ? 'default' : 'pointer',
                minHeight: 'var(--tap)',
                padding: '0 8px',
              }}
            >
              {generating ? '↻ A gerar…' : '↻ Regenerar (dono)'}
            </button>
          )
        )}
      </div>
      {genError && (
        <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)', marginTop: 8 }}>{genError}</div>
      )}
    </div>
  );
}
