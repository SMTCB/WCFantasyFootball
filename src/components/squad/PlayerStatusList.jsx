// Everyone who is injured, doubtful or suspended, with the reason.
import SectionHeader from '../SectionHeader';
import { LINEUP_STATUS, statusDetail } from '../../lib/intelligence';

export default function PlayerStatusList({ players, onTap }) {
  return (
    <>
      <SectionHeader title="Player Status" accent="gold" />
      <Statuses players={players} onTap={onTap} />
    </>
  );
}

function Statuses({ players, onTap }) {
  if (!players.length) {
    return (
      <div className="mx-4 my-3 flex items-center gap-2.5 p-3 rounded" style={{ background: 'rgba(24,201,107,0.06)', border: '1px solid rgba(24,201,107,0.15)' }}>
        <div className="w-2 h-2 rounded-full shrink-0" style={{ background: 'var(--positive)' }} />
        <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'rgba(24,201,107,0.8)' }}>
          All clear — no injury alerts
        </span>
      </div>
    );
  }
  return (
    <div className="mx-4 my-3 space-y-1.5">
      {players.map(p => {
        const cfg = LINEUP_STATUS[p.intel?.status];
        if (!cfg) return null;
        return (
          <button
            key={p.id}
            onClick={() => onTap(p)}
            className="w-full flex items-center gap-3 p-3 rounded text-left transition-all hover:brightness-110"
            style={{ background: cfg.bg, border: `1px solid ${cfg.color}30` }}
          >
            
            <div className="flex-1 min-w-0">
              <div className="text-[12px] font-semibold text-[var(--paper)] truncate">{p.name}</div>
              <div className="text-[11px] font-black uppercase tracking-wider mt-0.5" style={{ color: cfg.color }}>
                {cfg.label}
              </div>
              {statusDetail(p.intel) && (
                <div data-testid={`status-reason-${p.id}`} className="text-[11px] mt-0.5" style={{ color: 'var(--mute)' }}>{statusDetail(p.intel)}</div>
              )}
            </div>
            <div className="text-[11px] shrink-0" style={{ color: 'var(--mute)' }}>{p.intel?.confidence}%</div>
          </button>
        );
      })}
    </div>
  );
}
