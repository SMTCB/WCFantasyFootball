import { useState } from 'react';
import { foldAccents } from '../../lib/players';

const POSITIONS = ['ALL', 'GK', 'DEF', 'MID', 'FWD'];

const clubCount = n => `${n} Club${n === 1 ? '' : 's'}`;

function ClubPicker({ clubs, picked, pick, close }) {
  const [search, setSearch] = useState('');
  const toggle = club => pick(new Set(picked.has(club) ? [...picked].filter(c => c !== club) : [...picked, club]));
  return (
    <div className="absolute left-0 right-0 z-20 rounded-sm mt-1 overflow-hidden" style={{ background: 'var(--card)', border: '1px solid var(--rule)' }}>
      <div className="p-2">
        <input
          type="text"
          placeholder="Search clubs..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full bg-[var(--card)] border border-[var(--rule)] rounded-sm px-2 py-1.5 text-[var(--paper)] text-[length:var(--fs-micro)] outline-none placeholder:text-[var(--mute)]"
        />
      </div>
      <div className="max-h-48 overflow-y-auto">
        {clubs.filter(c => foldAccents(c).includes(foldAccents(search))).map(club => (
          <label key={club} className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-white/5">
            <input type="checkbox" checked={picked.has(club)} onChange={() => toggle(club)} className="accent-cyan-400 w-3 h-3" />
            <span className="text-[length:var(--fs-micro)] text-[var(--paper)] font-medium tracking-wide flex-1">{club}</span>
          </label>
        ))}
      </div>
      <div className="flex gap-2 p-2 border-t border-white/5">
        <button onClick={() => { pick(new Set()); setSearch(''); }}
          className="hit-44 flex-1 py-1.5 text-[length:var(--fs-micro)] font-black tracking-wider text-[var(--mute)] hover:text-[var(--paper)] transition-colors">
          Clear
        </button>
        <button onClick={close} style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
          className="hit-44 flex-1 py-1.5 text-[length:var(--fs-micro)] font-black tracking-wider rounded-sm">
          {picked.size > 0 ? `Show ${clubCount(picked.size)}` : 'Apply'}
        </button>
      </div>
    </div>
  );
}

/** What I am looking for: `filters` is { position, clubs (a Set), search }. */
export default function PoolFilters({ clubs, filters, change }) {
  const [open, setOpen] = useState(false);
  const picked = filters.clubs.size;
  return (
    <div className="px-4 py-2 border-b border-[var(--rule)] space-y-2">
      <input
        type="text"
        placeholder="Search players..."
        value={filters.search}
        onChange={e => change({ search: e.target.value })}
        className="w-full bg-[var(--card)] border border-[var(--rule)] rounded-sm px-3 py-2 text-[var(--paper)] text-[12px] outline-none placeholder:text-[var(--mute)] focus:border-[var(--rule)]"
      />
      <div className="flex gap-2">
        {POSITIONS.map(position => (
          <button key={position} aria-pressed={filters.position === position} onClick={() => change({ position })}
            className={`flex-1 py-1.5 rounded text-[length:var(--fs-micro)] font-black tracking-wider transition-all ${
              filters.position === position ? 'bg-white text-black' : 'bg-[var(--card)] text-[var(--mute)] border border-[var(--rule)]'
            }`}>
            {position}
          </button>
        ))}
      </div>
      {clubs.length > 1 && (
        <div className="relative">
          <button aria-expanded={open} onClick={() => setOpen(o => !o)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-sm text-[length:var(--fs-micro)] font-black tracking-wider transition-all"
            style={picked > 0
              ? { background: 'var(--accent-soft)', border: '1px solid rgba(26,111,168,0.4)', color: 'var(--accent)' }
              : { background: 'var(--elev)', border: '1px solid var(--rule)', color: 'var(--mute)' }}>
            {picked > 0 ? clubCount(picked) : 'Club ▾'}
            <span className="text-[length:var(--fs-micro)] opacity-60">{open ? '▲' : '▼'}</span>
          </button>
          {open && <ClubPicker clubs={clubs} picked={filters.clubs} pick={next => change({ clubs: next })} close={() => setOpen(false)} />}
        </div>
      )}
    </div>
  );
}
