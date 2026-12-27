import PositionTag from './PositionTag';

/** My players, to tick the ones the draft may take away. `drops` holds their ids. */
export default function ReleasePanel({ squad, drops, most, toggle }) {
  return (
    <div className="px-4 py-3 border-b border-[var(--rule)]">
      <div className="text-[length:var(--fs-micro)] font-black text-[var(--mute)] mb-2">Willing to Release — {drops.length}/{most}</div>
      {squad.length === 0 ? (
        <div className="text-center py-3 text-[var(--mute)] text-[length:var(--fs-micro)] font-bold border border-dashed border-[var(--rule)] rounded-sm">
          No squad players found
        </div>
      ) : (
        <div className="space-y-1.5 max-h-[180px] overflow-y-auto pr-1">
          {squad.map(p => {
            const checked = drops.includes(p.id);
            const full = !checked && drops.length >= most;
            return (
              <label key={p.id} style={{ background: checked ? 'var(--neg-bg)' : 'var(--card)' }}
                className={`flex items-center gap-2.5 rounded-sm px-2 py-2 border border-[var(--rule)] ${full ? 'opacity-40' : 'cursor-pointer'}`}>
                <input type="checkbox" checked={checked} disabled={full} onChange={() => toggle(p.id)} className="accent-cyan-400 w-3.5 h-3.5" />
                <PositionTag position={p.position} />
                <span className="text-[var(--paper)] text-[length:var(--fs-micro)] font-bold flex-1 truncate">{p.name}</span>
                <span className="text-[var(--mute)] text-[length:var(--fs-micro)] shrink-0">€{p.price}M</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
