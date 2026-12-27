import { useState } from 'react';
import ClubCrest from '../../ClubCrest';
import { CUT, HEAD, POSITION_COLOR, SMALL } from '../report/look';
import { Choice } from '../stats/parts';

const TOP = 5;

export function PlayerName({ player }) {
  return (
    <>
      <ClubCrest name={player?.club} size={16} />
      <span style={{ ...SMALL, color: POSITION_COLOR[player?.position] ?? 'var(--mute)', width: 28, flexShrink: 0 }}>{player?.position ?? '—'}</span>
      <span style={{ ...CUT, flex: 1, minWidth: 0, fontFamily: HEAD, fontSize: 'var(--fs-label)' }}>{player?.name ?? 'Unknown player'}</span>
    </>
  );
}

export function MostWanted({ wanted, players }) {
  const [all, setAll] = useState(false);
  if (!wanted.length) return null;
  return (
    <section style={{ padding: '14px 18px', borderBottom: '1px solid var(--rule)', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <h2 style={{ margin: 0, flex: 1, fontSize: 'var(--fs-body)', fontWeight: 700 }}>Most wanted</h2>
        {wanted.length > TOP && <Choice on={all} onClick={() => setAll(!all)}>{all ? `Top ${TOP}` : `Show ${wanted.length}`}</Choice>}
      </div>
      {wanted.slice(0, all ? undefined : TOP).map(({ id, count }) => (
        <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <PlayerName player={players[id]} />
          <span aria-hidden style={{ width: 64, height: 6, background: 'var(--rule)', borderRadius: 3, overflow: 'hidden', flexShrink: 0 }}>
            <span style={{ display: 'block', height: '100%', width: `${(count / wanted[0].count) * 100}%`, background: 'var(--accent)' }} />
          </span>
          <span className="num" style={{ ...SMALL, width: 18, textAlign: 'right' }}>{count}</span>
        </div>
      ))}
    </section>
  );
}

// What one manager bought and sold in a round. The database does not say which sale paid for which purchase.
export function ManagerMoves({ manager: m, name, isMe, players, open, onToggle, tag }) {
  const list = (ids, label, color) => ids.map((id, i) => (
    <div key={`${label} ${id} ${i}`} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 28 }}>
      <span style={{ ...SMALL, color, width: 28, flexShrink: 0 }}>{label}</span>
      <PlayerName player={players[id]} />
    </div>
  ));
  return (
    <div style={{ borderBottom: '1px solid var(--rule)', background: isMe ? 'var(--accent-soft)' : 'transparent' }}>
      <button type="button" onClick={onToggle} aria-expanded={open} style={{
        display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 'var(--tap)', padding: '8px 18px',
        background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--paper)', fontFamily: 'inherit',
      }}>
        {tag(name)}
        <span style={{ ...CUT, flex: 1, minWidth: 0, fontFamily: HEAD, fontSize: 'var(--fs-body)' }}>{name}</span>
        <span style={{ ...SMALL, flexShrink: 0 }}>{m.ins.length} in · {m.outs.length} out</span>
        <span aria-hidden style={SMALL}>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div style={{ padding: '0 18px 12px' }}>
          <div style={{ ...SMALL, marginBottom: 4 }}>Last move {new Date(m.latest).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
          {list(m.ins, 'In', 'var(--positive)')}
          {list(m.outs, 'Out', 'var(--danger)')}
        </div>
      )}
    </div>
  );
}
