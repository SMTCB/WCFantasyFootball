import { useState } from 'react';

const BLACK = 'Archivo Black, sans-serif';

/** The list of clubs that opens under the search box. `picked`: club names. */
export default function ClubPicker({ clubs, picked, onChange, onClose }) {
  const [search, setSearch] = useState('');
  const toggle = club => onChange(picked.includes(club) ? picked.filter(c => c !== club) : [...picked, club]);
  return (
    <div style={{
      position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 60,
      background: 'var(--card)', border: '1px solid var(--rule)', borderTop: 'none',
      maxHeight: 320, display: 'flex', flexDirection: 'column', boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
    }}>
      <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--rule)', flexShrink: 0 }}>
        <input
          type="text"
          placeholder="Search club…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          autoFocus
          style={{
            width: '100%', padding: '6px 10px', outline: 'none', background: 'var(--elev)', border: '1px solid var(--rule)', borderRadius: 3,
            color: 'var(--paper)', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', caretColor: 'var(--accent)',
          }}
        />
      </div>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {clubs.filter(c => c.toLowerCase().includes(search.toLowerCase())).map(club => {
          const checked = picked.includes(club);
          return (
            <button
              key={club}
              onClick={() => toggle(club)}
              aria-pressed={checked}
              style={{
                width: '100%', textAlign: 'left', padding: '9px 14px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
                background: checked ? 'var(--accent-soft)' : 'transparent', border: 'none', borderBottom: '1px solid var(--rule)',
              }}
            >
              <div style={{
                width: 14, height: 14, border: checked ? 'none' : '1px solid var(--rule)', background: checked ? 'var(--accent)' : 'transparent',
                borderRadius: 2, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {checked && <span aria-hidden="true" style={{ color: 'var(--bg)', fontSize: 'var(--fs-micro)', fontWeight: 900 }}>✓</span>}
              </div>
              <span style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-label)', color: checked ? 'var(--accent)' : 'var(--paper)' }}>{club}</span>
            </button>
          );
        })}
      </div>
      <div style={{ padding: '10px 14px', borderTop: '1px solid var(--rule)', display: 'flex', gap: 8, flexShrink: 0 }}>
        <button
          onClick={() => { onChange([]); onClose(); }}
          style={{ flex: 1, padding: '8px', background: 'transparent', border: '1px solid var(--rule)', color: 'var(--mute)', fontFamily: BLACK, fontSize: 'var(--fs-micro)', cursor: 'pointer', borderRadius: 3 }}
        >
          Clear
        </button>
        <button
          onClick={onClose}
          style={{ flex: 2, padding: '8px', background: 'var(--accent)', border: 'none', color: 'var(--bg)', fontFamily: BLACK, fontSize: 'var(--fs-micro)', cursor: 'pointer', borderRadius: 3 }}
        >
          {picked.length > 0 ? `Show ${clubCount(picked)}` : 'Apply'}
        </button>
      </div>
    </div>
  );
}

const clubCount = picked => `${picked.length} Club${picked.length > 1 ? 's' : ''}`;

/** The button that opens it. */
export function ClubButton({ picked, onClick }) {
  const on = picked.length > 0;
  return (
    <button
      onClick={onClick}
      style={{
        padding: '8px 12px', flexShrink: 0, borderRadius: '4px', cursor: 'pointer', whiteSpace: 'nowrap',
        background: on ? 'rgba(26,111,168,0.2)' : 'var(--elev)', border: on ? '1px solid rgba(26,111,168,0.5)' : '1px solid var(--rule)',
        color: on ? 'var(--accent)' : 'var(--mute)', fontFamily: BLACK, fontSize: 'var(--fs-micro)',
      }}
    >
      {on ? clubCount(picked) : 'Club ▾'}
    </button>
  );
}
