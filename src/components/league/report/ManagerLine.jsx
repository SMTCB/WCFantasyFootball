import { CUT, HEAD, signed, SMALL } from './look';

const right = { textAlign: 'right' };
const GRID = 'grid items-center w-full text-left grid-cols-[24px_1fr_auto_16px] lg:grid-cols-[32px_1fr_100px_70px_16px]';
const GRID_H2H = 'grid items-center w-full text-left grid-cols-[24px_1fr_auto_16px] lg:grid-cols-[32px_1fr_100px_70px_50px_16px]';
const gridOf = h2h => (h2h ? GRID_H2H : GRID);

export function Columns({ h2h }) {
  return (
    <div className={`hidden lg:grid ${gridOf(h2h).replace('grid ', '')}`} style={{ ...SMALL, gap: 12, padding: '10px 18px', borderBottom: '1px solid var(--rule)' }}>
      <span>#</span><span>Manager</span><span style={right}>This round</span><span style={right}>Season</span>{h2h && <span style={right}>H2H</span>}<span />
    </div>
  );
}

// One manager in the report. Opens the team behind the points.
export default function ManagerLine({ line, place, name, tag, total, duelPoints, h2h, running, isMe, open, onToggle }) {
  const { points, betPts, penalty, traded } = line;
  const top = place === 1 && points !== null;
  const season = total != null ? Math.round(total) : '—';
  const notes = [
    betPts > 0 && [`incl. ${signed(betPts)} bet`, 'var(--gold-text)'],
    penalty > 0 && [`incl. ${signed(-penalty)} transfers`, 'var(--danger)'],
    traded !== 0 && [`${signed(traded)} from trades`, traded > 0 ? 'var(--gold-text)' : 'var(--danger)'],
    running && points !== null && ['Live', 'var(--danger)'],
  ].filter(Boolean);
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} className={gridOf(h2h)} style={{
      gap: 12, padding: '10px 18px 10px 16px', minHeight: 56, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--paper)',
      border: 'none', borderBottom: '1px solid var(--rule)', borderLeft: `2px solid ${isMe ? 'var(--accent)' : top ? 'var(--gold)' : 'transparent'}`,
      background: isMe ? 'var(--accent-soft)' : 'transparent',
    }}>
      <span className="num" style={{ fontFamily: HEAD, color: top ? 'var(--gold-text)' : 'var(--mute)' }}>{place}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <span style={{ minWidth: 38, textAlign: 'center' }}>{tag}</span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontWeight: 700, ...CUT }}>{name}</span>
          <span className="lg:hidden" style={{ ...SMALL, display: undefined }}>Total {season} ·{h2h && ` H2H ${duelPoints ?? '—'} ·`} tap for the team</span>
        </span>
        {top && <span className="hidden lg:inline" style={{ fontSize: 'var(--fs-micro)', background: 'var(--gold-soft)', color: 'var(--gold-text)', padding: '1px 8px', borderRadius: 999, fontWeight: 700 }}>Top</span>}
      </span>
      <span style={right}>
        <span className="num" style={{ fontFamily: HEAD, fontSize: 'var(--fs-body-lg)', color: top ? 'var(--gold-text)' : 'var(--paper)' }}>{points === null ? '—' : `${running ? '~' : ''}${Math.round(points)}`}</span>
        {notes.map(([text, color]) => <span key={text} style={{ display: 'block', fontSize: 'var(--fs-micro)', color }}>{text}</span>)}
      </span>
      <span className="hidden lg:block num" style={{ ...right, color: 'var(--mute)' }}>{season}</span>
      {h2h && <span className="hidden lg:block num" style={{ ...right, color: 'var(--gold-text)' }}>{duelPoints ?? '—'}</span>}
      <span aria-hidden style={{ ...right, color: 'var(--mute)' }}>{open ? '−' : '+'}</span>
    </button>
  );
}
