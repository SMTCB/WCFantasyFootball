// The players people can pick in a bet: find them by name or club, two or more go in.
import { useMemo, useState } from 'react';
import ErrorState from '../../ui/ErrorState';
import { Rows } from './BetForm';
import { DISPLAY, MONO } from './look';

const small = { fontFamily: MONO, fontSize: 'var(--fs-label)' };
const tone = (on, strength) => (on ? `rgba(0,196,232,${strength})` : null);

export function BetPlayerPicker({ type, players, chosen, onChosen, onRetry }) {
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState(type.defaultPos ?? 'ALL');
  const keys = useMemo(() => new Set(chosen.map(p => p.key)), [chosen]);
  const toggle = p => onChosen(keys.has(p.id) ? chosen.filter(c => c.key !== p.id) : [...chosen, { key: p.id, label: p.name, meta: { club: p.club, pos: p.position } }]);

  // Those already chosen come first; the rest stays in order of price.
  const shown = useMemo(() => {
    const q = search.toLowerCase();
    const found = players.list.filter(p => (!q || p.name.toLowerCase().includes(q) || (p.club ?? '').toLowerCase().includes(q)) && (position === 'ALL' || p.position === position));
    return [...found.filter(p => keys.has(p.id)), ...found.filter(p => !keys.has(p.id))];
  }, [players.list, search, position, keys]);

  return (
    <>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <input type="text" placeholder="Search player or club…" value={search} onChange={e => setSearch(e.target.value)} className="ffl-input ffl-input--sm" style={{ flex: 1 }} />
        {['ALL', 'FWD', 'MID', 'DEF', ...(type.allPositions ? ['GK'] : [])].map(pos => {
          const on = position === pos;
          return (
            <button className="hit-44" key={pos} aria-pressed={on} onClick={() => setPosition(pos)}
              style={{ ...small, padding: '6px 7px', borderRadius: 3, cursor: 'pointer', fontWeight: 700, background: tone(on, 0.15) ?? 'var(--elev)', border: `1px solid ${tone(on, 0.4) ?? 'var(--rule)'}`, color: on ? 'var(--accent)' : 'var(--mute)' }}
            >{pos}</button>
          );
        })}
        {chosen.length > 0 && <button onClick={() => onChosen([])} style={{ ...small, color: 'var(--danger)', background: 'none', border: 'none', cursor: 'pointer', padding: '0 4px', flexShrink: 0 }}>Clear</button>}
      </div>

      {players.status === 'loading' ? <Rows n={4} />
        : players.status === 'failed' ? <ErrorState title="The players could not be loaded" onRetry={onRetry} />
          : !shown.length ? <div style={{ ...small, color: 'var(--mute)', padding: '16px 0', textAlign: 'center' }}>{players.list.length ? 'No results — try a different filter' : 'No players found'}</div>
            : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 260, overflowY: 'auto' }}>
                {shown.map(p => {
                  const on = keys.has(p.id);
                  return (
                    <button key={p.id} aria-pressed={on} onClick={() => toggle(p)}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '7px 10px', textAlign: 'left', cursor: 'pointer', borderRadius: 3, background: tone(on, 0.1) ?? 'var(--elev)', border: `1px solid ${tone(on, 0.4) ?? 'var(--rule)'}` }}
                    >
                      <div style={{ ...small, width: 26, height: 26, borderRadius: '50%', flexShrink: 0, background: tone(on, 0.2) ?? 'var(--elev)', border: `1px solid ${tone(on, 0.5) ?? 'var(--rule)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: on ? 'var(--accent)' : 'var(--mute)', fontWeight: 700 }}>{p.position}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-label)', color: on ? 'var(--accent)' : 'var(--paper)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
                        <div style={{ ...small, color: 'var(--mute)' }}>{p.club}</div>
                      </div>
                      {on && <span style={{ color: 'var(--accent)', fontSize: 'var(--fs-body)', flexShrink: 0 }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            )}

      <div style={{ ...small, color: chosen.length >= 2 ? 'var(--accent)' : 'var(--mute)', marginTop: 5 }}>
        {chosen.length} PLAYER{chosen.length !== 1 ? 'S' : ''} SELECTED{chosen.length < 2 ? ' · NEED AT LEAST 2' : ''}
      </div>
    </>
  );
}
