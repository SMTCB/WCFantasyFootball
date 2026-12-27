import { useState } from 'react';
import PositionTag from './PositionTag';

/** Players I can still put on my draft list. Without `onAdd` my list is full. */
export default function DraftPool({ players, onAdd, nextPlace }) {
  const [openId, setOpenId] = useState(null);
  return (
    <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1.5">
      {players.length === 0 && (
        <div className="text-center py-8 text-[var(--mute)] text-[length:var(--fs-micro)] font-bold">No players found</div>
      )}
      {players.map(p => {
        const open = !!onAdd && openId === p.id;
        const toggle = onAdd && (() => setOpenId(open ? null : p.id));
        const onKey = e => { if (toggle && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } };
        return (
          <div key={p.id}>
            <div role="button" tabIndex={0} aria-expanded={open} onKeyDown={onKey} onClick={toggle}
              className={`flex items-center gap-3 bg-[var(--card)] rounded-sm px-3 py-2.5 cursor-pointer transition-opacity ${onAdd ? 'active:opacity-70' : 'opacity-40'}`}>
              <PositionTag position={p.position} />
              <span className="text-[var(--paper)] text-[12px] font-bold flex-1 truncate">{p.name}</span>
              <span className="text-[var(--mute)] text-[length:var(--fs-micro)] shrink-0">{p.club}</span>
              <span className="text-[var(--mute)] text-[length:var(--fs-micro)] font-bold shrink-0">€{p.price}M</span>
              {onAdd && <span className="text-[var(--mute)] text-[length:var(--fs-micro)] shrink-0">{open ? '▲' : '+'}</span>}
            </div>
            {open && (
              <div className="border border-[var(--rule)] border-t-0 rounded-b-lg px-3 py-2 flex items-center justify-between" style={{ background: 'var(--elev)' }}>
                <div className="text-[length:var(--fs-micro)] text-[var(--mute)]">
                  {p.points > 0 && <span>{Math.round(p.points)} pts · </span>}
                  {p.intel?.status !== 'fit' && <span style={{ color: 'var(--warn)' }}>{p.intel?.status} · </span>}
                  <span>#{nextPlace} priority</span>
                </div>
                <button onClick={() => { setOpenId(null); onAdd(p); }} style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                  className="hit-44 text-[length:var(--fs-micro)] font-black px-3 py-1.5 rounded active:scale-95 transition-transform">
                  Add to List
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
