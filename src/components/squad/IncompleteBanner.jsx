// Under eleven players there is no team to field (red); under fifteen there are places left (gold).
const BLACK = 'Archivo Black, sans-serif';

export default function IncompleteBanner({ size, wide = false, onOpenMarket }) {
  if (size >= 15) return null;
  const tooSmall = size < 11;
  const tone  = tooSmall ? 'var(--danger)' : 'var(--gold-text)';
  const rgb   = tooSmall ? '240,58,58' : '240,180,0';
  const empty = 15 - size;
  const title = tooSmall ? `Squad too small — ${size}/11 players` : `Squad incomplete — ${size}/15 players`;
  const body  = tooSmall ? `Need ${11 - size} more to field a starting XI`
    : `${empty} empty slot${empty !== 1 ? 's' : ''} — sign more players${wide ? ' to complete your squad' : ''}`;
  const button = wide ? (tooSmall ? 'Go to market →' : 'Sign players →') : (tooSmall ? 'Market →' : 'Sign →');
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: wide ? 12 : 10, padding: `${tooSmall ? 12 : 10}px ${wide ? 20 : 16}px`, background: `rgba(${rgb},0.10)`, borderBottom: `1px solid rgba(${rgb},0.28)`, flexShrink: 0 }}>
      <div style={{ width: 8, height: 8, borderRadius: '50%', background: tooSmall ? 'var(--danger)' : 'var(--gold)', flexShrink: 0 }} />
      <div style={{ flex: 1, display: 'flex', flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', gap: wide ? 12 : 3 }}>
        <div style={{ fontFamily: BLACK, fontSize: 'var(--fs-body)', fontWeight: 900, color: tone }}>{title}</div>
        <div style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: `rgba(${rgb},0.8)` }}>{body}</div>
      </div>
      <button className="hit-44" onClick={onOpenMarket} style={{ fontFamily: BLACK, fontWeight: 900, fontSize: 'var(--fs-micro)', color: tone, border: `1px solid rgba(${rgb},0.5)`, padding: wide ? '6px 14px' : '6px 12px', background: 'transparent', cursor: 'pointer', flexShrink: 0 }}>
        {button}
      </button>
    </div>
  );
}
