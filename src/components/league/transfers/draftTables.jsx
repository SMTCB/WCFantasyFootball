import { useState } from 'react';
import ClubCrest from '../../ClubCrest';
import { CUT, SMALL } from '../report/look';

const BOX = { border: '1px solid var(--rule)', borderRadius: 'var(--radius)', maxHeight: 480, overflowY: 'auto', fontSize: 'var(--fs-label)' };
const LINE = { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderTop: '1px solid var(--rule)' };
const NUMBER = { ...SMALL, width: 24, textAlign: 'right', flexShrink: 0 };

export function Player({ id, players, lost }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, ...(lost && { textDecoration: 'line-through', color: 'var(--mute)' }) }}>
      <ClubCrest name={players[id]?.club} size={14} /><span style={CUT}>{players[id]?.name ?? 'Unknown player'}</span>
    </span>
  );
}

export function Fold({ title, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" className="hit-44" aria-expanded={open} onClick={() => setOpen(!open)} style={{ background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--accent)' }}>
        {title} <span aria-hidden>{open ? '▲' : '▼'}</span>
      </button>
      {open && <div style={{ marginTop: 6 }}>{children}</div>}
    </div>
  );
}

export function Table({ head, rows }) {
  const cell = i => ({ padding: '6px 8px', textAlign: i ? 'right' : 'left' });
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-label)' }}>
      <thead><tr style={SMALL}>{head.map((h, i) => <th key={h} style={{ ...cell(i), fontWeight: 400 }}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((row, r) => <tr key={r} style={{ borderTop: '1px solid var(--rule)' }}>{row.map((v, i) => <td key={i} className={i ? 'num' : undefined} style={{ ...cell(i), fontWeight: i ? 400 : 700 }}>{v}</td>)}</tr>)}</tbody>
    </table>
  );
}

function Group({ title, note, children }) {
  return (
    <section>
      <div style={{ position: 'sticky', top: 0, display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 10px', background: 'var(--elev)' }}><b>{title}</b><span style={SMALL}>{note}</span></div>
      {children}
    </section>
  );
}

// Every pick in the order it was made. The number at the end is the place of the player on that manager's own list.
export function PickLog({ title, picks, name, players }) {
  if (!picks?.length) return null;
  const rounds = {};
  for (const p of picks) (rounds[p.round] ??= []).push(p);
  return (
    <Fold title={title}>
      <div style={BOX}>
        {Object.entries(rounds).map(([round, list]) => (
          <Group key={round} title={`Round ${round}`} note={round % 2 ? 'place on the list' : 'order turned round'}>
            {list.sort((a, b) => a.order_index - b.order_index).map(p => (
              <div key={p.order_index} style={LINE}>
                <span className="num" style={NUMBER}>{p.order_index}.</span>
                <b style={{ ...CUT, flex: 1 }}>{name(p.user_id)}</b>
                <span style={{ flex: 1, minWidth: 0, display: 'flex' }}><Player id={p.player_id} players={players} /></span>
                <span className="num" style={SMALL}>#{p.wishlist_rank}</span>
              </div>
            ))}
          </Group>
        ))}
      </div>
    </Fold>
  );
}

// What everybody asked for, against what happened. `lists`: [{ user_id, wants, offers }]; `got`: the word for a wish come true.
export function SubmittedLists({ title, lists, picks, got, name, players }) {
  const handedIn = lists.filter(l => l.wants.length || l.offers?.length).sort((a, b) => name(a.user_id).localeCompare(name(b.user_id)));
  if (!handedIn.length) return null;
  const taker = Object.fromEntries((picks ?? []).map(p => [p.player_id, p.user_id]));
  return (
    <Fold title={title}>
      <div style={BOX}>
        {handedIn.map(l => (
          <Group key={l.user_id} title={name(l.user_id)} note={`${l.wants.length} wanted${l.offers ? ` · ${l.offers.length} offered` : ''}`}>
            {l.wants.map((id, i) => {
              const mine = taker[id] === l.user_id, lost = taker[id] && !mine;
              return (
                <div key={id} style={LINE}>
                  <span className="num" style={NUMBER}>{i + 1}.</span>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex' }}><Player id={id} players={players} lost={lost} /></span>
                  <span style={{ ...SMALL, color: mine ? 'var(--positive)' : lost ? 'var(--danger)' : 'var(--mute)' }}>{mine ? `✓ ${got}` : lost ? `→ ${name(taker[id])}` : '—'}</span>
                </div>
              );
            })}
            {(l.offers ?? []).map(id => (
              <div key={`offer ${id}`} style={LINE}><span style={NUMBER} /><span style={{ flex: 1, minWidth: 0, display: 'flex' }}><Player id={id} players={players} /></span><span style={SMALL}>offered</span></div>
            ))}
          </Group>
        ))}
      </div>
    </Fold>
  );
}
