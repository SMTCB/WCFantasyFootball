// Every player I have, by position, with the empty places, in the List view on a phone.
import { IconWarning } from '../UiIcons';
import ClubCrest from '../ClubCrest';
import FormStrip from '../FormStrip';
import { POS_ORDER, POS_LABEL, POS_TONE } from '../../lib/formations';
import { fitnessTone } from '../../lib/intelligence';

// `auctionButton` draws the auction button of a player; false outside draft leagues.
export default function PhoneSquadList({ squad, limits, form, onTap, onStats, onSign, auctionButton }) {
  const { players, bench, captainId } = squad;
  const totalSigned = players.length + bench.length;
  const squadSize   = Object.values(limits).reduce((a, b) => a + b, 0);
  const emptySlots  = Math.max(0, squadSize - totalSigned);
  return (
    <div className="pb-24">
      {/* Section header */}
      <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid var(--rule)' }}>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 4 }}>Tactical Sheet</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-title)', color: 'var(--paper)', lineHeight: 1, letterSpacing: '-0.01em' }}>My squad</div>
          </div>
        </div>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 6 }}>
          {totalSigned}/{squadSize} SIGNED{emptySlots > 0 ? ` · ${emptySlots} EMPTY SLOT${emptySlots !== 1 ? 'S' : ''}` : ''}
        </div>
      </div>
      {/* Starters + bench grouped by position */}
      {POS_ORDER.map(pos => {
        const limit       = limits[pos] ?? 0;
        const posStarters = players.filter(p => p.position === pos);
        const posBench    = bench.filter(p => p.position === pos);
        const allPos      = [...posStarters, ...posBench];
        const emptyCount  = totalSigned >= squadSize ? 0 : Math.max(0, limit - allPos.length);
        const posColor    = POS_TONE[pos];
        return (
          <div key={pos}>
            {/* Position group header */}
            <div style={{ padding: '10px 16px 5px', display: 'flex', alignItems: 'center', gap: 8, borderLeft: `3px solid ${posColor}` }}>
              <span style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', color: posColor, flex: 1 }}>{POS_LABEL[pos]}</span>
              <span style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{allPos.length}/{limit}</span>
            </div>
            {/* Signed players */}
            {allPos.map(player => {
              const isStarter = posStarters.some(p => p.id === player.id);
              return (
                <div key={player.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onTap(player)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') onTap(player); }}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                    padding: '9px 16px',
                    background: isStarter ? 'transparent' : 'var(--elev)',
                    borderBottom: '1px solid var(--rule)',
                    opacity: isStarter ? 1 : 0.65,
                    cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  {/* Position badge */}
                  <div style={{ width: 34, height: 34, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1.5px solid ${posColor}`, color: posColor, fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', background: 'transparent' }}>{pos}</div>
                  {/* Status dot */}
                  <div style={{ width: 7, height: 7, borderRadius: '50%', background: fitnessTone(player), flexShrink: 0 }} />
                  {/* Name + meta */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--paper)', letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{player.name.split(' ').slice(-1)[0]}</span>
                      {player.intel?.status !== 'fit' && (
                        <span title={`${player.intel?.reason ?? player.intel?.status} — tap ? for status info`} style={{ fontSize: 'var(--fs-micro)', flexShrink: 0, cursor: 'help' }}><IconWarning size={12} /></span>
                      )}
                      {player.id === captainId && <div style={{ width: 14, height: 14, borderRadius: '50%', background: 'var(--gold)', color: '#0A0A0A', fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>C</div>}
                      {!isStarter && <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', border: '1px solid var(--rule)', padding: '0 3px', flexShrink: 0 }}>SUB</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 1 }}>
                      <ClubCrest name={player.club} size={14} />
                      <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>{(player.club ?? '').substring(0, 3).toUpperCase()}{player.price > 0 ? ` · €${Number(player.price).toFixed(1)}M` : ''}</span>
                    </div>
                    {player.fixtureStatus && (
                      <div style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: player.fixtureStatus.color, marginTop: 1 }}>{player.fixtureStatus.label}</div>
                    )}
                    <FormStrip rounds={form[player.id]} />
                  </div>
                  {/* Points */}
                  <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-body-lg)', color: 'var(--paper)', letterSpacing: '-0.02em', flexShrink: 0 }}>{Math.round(player.points ?? 0)}</div>
                  {/* Full stats dashboard trigger */}
                  <button className="hit-44"
                    onClick={e => { e.stopPropagation(); onStats(player); }}
                    style={{
                      fontFamily: 'Archivo, sans-serif',
                      fontSize: 'var(--fs-micro)', fontWeight: 800,
                      padding: '3px 6px',
                      border: '1px solid var(--accent)',
                      color: 'var(--accent)',
                      background: 'var(--accent-soft)',
                      flexShrink: 0,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Stats ↗
                  </button>
                  {auctionButton && (
                    <div role="presentation" onClick={e => e.stopPropagation()} style={{ flexShrink: 0 }}>{auctionButton(player, '3px 6px')}</div>
                  )}
                </div>
                </div>
              );
            })}
            {/* Empty slots */}
            {Array.from({ length: emptyCount }).map((_, i) => (
              <div
                key={`empty-${pos}-${i}`}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '9px 16px',
                  borderBottom: '1px solid var(--rule)',
                  borderLeft: '2px solid transparent',
                }}
              >
                <div style={{ width: 34, height: 34, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1.5px dashed ${posColor}40`, color: `${posColor}60`, fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)' }}>{pos}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>Empty Slot</div>
                  <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 1, opacity: 0.6 }}>Open Market to Sign</div>
                </div>
                <button className="hit-44"
                  onClick={() => onSign(pos)}
                  style={{ padding: '5px 12px', border: '1px solid var(--accent)', color: 'var(--accent)', fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', background: 'transparent', cursor: 'pointer', flexShrink: 0 }}
                >
                  SIGN
                </button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
