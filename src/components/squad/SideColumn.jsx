// Beside the pitch on a computer: who needs attention, the chips and whatever the league adds
// (`children`), or the chips panel or player status in their place.
import { useState } from 'react';
import { LINEUP_STATUS, statusDetail } from '../../lib/intelligence';
import SectionHeader from '../SectionHeader';
import ChipsRow from './ChipsRow';
import PlayerStatusList from './PlayerStatusList';

// `onReplace` is missing while nobody can be replaced; `chipsPanel(forJoker)` draws the panel.
export default function SideColumn({ leagueId, userId, atRisk, captain, isPending, onTap, onReplace, chipsPanel, children }) {
  const [mode, setMode] = useState('overview'); // 'overview' | 'status' | 'chips' | 'joker'
  return (
    <aside
      data-testid="my-team-side"
      style={{ width: 340, flexShrink: 0, boxSizing: 'border-box', borderLeft: '1px solid var(--rule)', background: 'var(--bg)', overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      {mode === 'overview' ? (
        <>
          <div data-testid="needs-attention-card" style={{ background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 16, padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>Needs attention</div>
              {atRisk.length > 0 && (
                <span style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--danger)' }}>{atRisk.length}</span>
              )}
            </div>
            {atRisk.length === 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--positive)', flexShrink: 0 }} />
                Everyone is fit. No injury or suspension alerts.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {atRisk.slice(0, 4).map(p => {
                  const st = LINEUP_STATUS[p.intel?.status];
                  const pending = isPending(p.id);
                  return (
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => onTap(p)}
                        style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, minHeight: 40, padding: '6px 10px', textAlign: 'left', cursor: 'pointer', background: st?.bg ?? 'transparent', border: `1px solid ${st?.color ?? 'var(--rule)'}30`, borderRadius: 10 }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <span style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', color: st?.color ?? 'var(--mute)', flexShrink: 0 }}>{st?.label ?? p.intel?.status}</span>
                          <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-label)', fontWeight: 600, color: 'var(--paper)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
                        </span>
                        {statusDetail(p.intel) && (
                          <span data-testid={`attention-reason-${p.id}`} style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{statusDetail(p.intel)}</span>
                        )}
                      </button>
                      {onReplace && !pending && (
                        <button
                          type="button"
                          data-testid={`attention-replace-${p.id}`}
                          onClick={() => onReplace(p)}
                          style={{ minHeight: 40, padding: '0 12px', background: 'transparent', color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 10, fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', cursor: 'pointer', flexShrink: 0 }}
                        >
                          Replace
                        </button>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setMode('status')}
                  style={{ alignSelf: 'flex-start', marginTop: 2, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--accent)' }}
                >
                  {atRisk.length > 4 ? `See all ${atRisk.length} ›` : 'Player status ›'}
                </button>
              </div>
            )}
          </div>
          <ChipsRow
            stacked
            leagueId={leagueId}
            userId={userId}
            onOpen={() => setMode('chips')}
            onJoker={() => setMode('joker')}
          />
          {children}
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setMode('overview')}
            className="hit-44"
            style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--accent)' }}
          >
            ‹ Back
          </button>
          {mode !== 'status' ? chipsPanel(mode === 'joker') : (
            <div data-testid="side-status">
              <PlayerStatusList players={atRisk} onTap={onTap} />
              <div className="mt-4">
                <SectionHeader title="Captain" />
                {captain && (
                  <div className="px-4 py-3 flex items-center gap-3">
                    <div className="w-8 h-8 flex items-center justify-center text-[11px] font-black shrink-0" style={{ background: 'rgba(224,168,0,0.15)', border: '1px solid rgba(224,168,0,0.4)', color: 'var(--gold-text)' }}>C</div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--paper)] truncate">{captain.name}</div>
                      <div className="text-[11px] mt-0.5" style={{ color: 'var(--mute)' }}>{captain.position} · {captain.club} · €{captain.price}M</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
