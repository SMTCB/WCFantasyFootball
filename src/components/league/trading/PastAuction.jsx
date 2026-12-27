import { MONO } from '../HubConstants';
import { POS_COLOR } from './positionColor';

export default function PastAuction({ auction: a }) {
  return (
    <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--rule)', display: 'flex', alignItems: 'center', gap: 10, opacity: 0.6 }}>
      <div style={{ width: 32, height: 32, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 900, color: POS_COLOR[a.players?.position] ?? 'var(--mute)', border: `1px solid ${POS_COLOR[a.players?.position] ?? 'var(--rule)'}` }}>
        {a.players?.position ?? '?'}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "'Archivo Black', sans-serif", fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{a.players?.name ?? '—'}</div>
        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginTop: 2 }}>{a.players?.club}</div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: a.status === 'sold' ? 'var(--positive)' : 'var(--mute)' }}>
          {a.status === 'sold' ? '✓ SOLD' : '— CANCELLED'}
        </div>
        {a.current_bid != null && (
          <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--paper)', marginTop: 2 }}>€{Number(a.current_bid).toFixed(1)}M</div>
        )}
      </div>
    </div>
  );
}
