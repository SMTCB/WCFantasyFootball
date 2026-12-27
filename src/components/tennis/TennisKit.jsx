// Shared building blocks for the tennis league screens (direction A, "Scoreboard").
// Styles live in index.css under the .ten-* prefix.
//
// Rolldown TDZ rule: only screens import this file. It draws its own icons and
// takes navigate as a prop, so it never pulls in a module a screen also imports
// (apart from the leaf tennis-data.js).
import { countdownParts, drawRounds, initials, playerCode, roundsSkipped, surfaceColor } from '../../lib/tennis/tennis-data';

// "Alex de Minaur" as first name plus the rest, so phones can show "de Minaur".
export function PlayerName({ name }) {
  const [first, ...rest] = (name ?? '').trim().split(/\s+/);
  if (!rest.length) return <>{first}</>;
  return <><span className="ten-fn">{first} </span>{rest.join(' ')}</>;
}

// Still scoreboard: two rows of three cells, the first two lit. The tennis mark.
export function ScoreboardMark({ width = 44, height = 32 }) {
  const cells = [[7, 8, 'c'], [20.5, 8, 'c'], [34, 8, 'g'], [7, 20, 'g'], [20.5, 20, 'g'], [34, 20, 'g']];
  return (
    <svg width={width} height={height} viewBox="0 0 52 38" aria-hidden="true" style={{ flex: 'none' }}>
      <rect width="52" height="38" rx="9" fill="#0E3B2A" />
      {cells.map(([x, y, f]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="11" height="10" rx="2" fill={f === 'c' ? '#F3EFD9' : '#1D5A41'} />
      ))}
    </svg>
  );
}

const svg = (size, sw, children) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const BackIcon = () => svg(18, 2, <path d="M15 18l-6-6 6-6" />);
export const GearIcon = () => svg(18, 1.8, <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>);
export const ChevronDown = () => svg(14, 2.4, <path d="M6 9l6 6 6-6" />);
export const ChevronRight = ({ size = 12 }) => svg(size, 2.4, <path d="M9 6l6 6-6 6" />);
export const CheckIcon = ({ size = 14 }) => svg(size, 3, <path d="M5 12.5l4.5 4.5L19 7.5" />);
export const XIcon = ({ size = 12 }) => svg(size, 2.6, <path d="M6 6l12 12M18 6L6 18" />);
export const LockIcon = ({ size = 16 }) => svg(size, 2.2, <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>);
export const ClockIcon = ({ size = 15 }) => svg(size, 2, <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>);
export const PlusIcon = ({ size = 16 }) => svg(size, 2.2, <path d="M12 5v14M5 12h14" />);

// Page header: back, scoreboard mark, eyebrow and title, then any buttons on the right.
export function TenHeader({ eyebrow, title, onBack, backLabel = 'Back to leagues', right, onTitleClick, titleLabel, mark = true }) {
  return (
    <div className="ten-top">
      {onBack && (
        <button type="button" className="ten-ib" aria-label={backLabel} onClick={onBack}><BackIcon /></button>
      )}
      {mark && <ScoreboardMark />}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span className="ten-eb ten-clip">{eyebrow}</span>
        {onTitleClick ? (
          <button type="button" className="ten-switch ten-h" onClick={onTitleClick} aria-label={titleLabel}>
            <span className="ten-clip">{title}</span>
            <ChevronDown />
          </button>
        ) : (
          <h1 className="ten-h ten-switch" style={{ cursor: 'default' }}>{title}</h1>
        )}
      </div>
      {right}
    </div>
  );
}

// DAY / HRS / MIN cream cells counting down to a lock. "sm" is the strip on league cards.
export function Countdown({ lockAt, now, size = 'lg', label = 'Squad locks in' }) {
  const ms = lockAt ? new Date(lockAt).getTime() - now : null;
  const p = countdownParts(ms);
  if (!p) return null;
  const cells = [[p.d, 'Day'], [p.h, 'Hrs'], [p.m, 'Min']];
  return (
    <div className={`ten-cd ${size}`} role="timer"
      aria-label={`${label} ${p.d} days ${Number(p.h)} hours ${Number(p.m)} minutes`}>
      {cells.map(([v, l]) => (
        <div key={l} className="u">
          <span className="ten-cl">{v}</span>
          {size !== 'sm' && <span className="l">{l}</span>}
        </div>
      ))}
    </div>
  );
}

const SLOT_LABELS = ['T1', 'T2', 'T2', 'T3', 'T3', 'T4', 'T4'];
// Seven squad places. names: seven player names or null for an empty place.
export function SquadSlots({ names, height = 36 }) {
  const filled = names.filter(Boolean).length;
  return (
    <div className="ten-slots" aria-label={`${filled} of 7 squad places filled`}>
      {SLOT_LABELS.map((t, i) => (
        <div key={i} className="s">
          <span className={`ten-cl${names[i] ? '' : ' off'}`} style={{ height }}
            title={names[i] ?? undefined}>{names[i] ? playerCode(names[i]) : '—'}</span>
          <span className="l">{t}</span>
        </div>
      ))}
    </div>
  );
}

export function Cap({ size = 22 }) {
  return <span className="ten-cap" style={{ width: size, height: size }} aria-label="Captain">C</span>;
}

export function SurfaceDot({ surface }) {
  return <span className="ten-sd" style={{ background: surfaceColor(surface) }} aria-hidden="true" />;
}

// Your seven players round by round. rows: { id, name, tier, seed, rounds_won,
// round_reached, eliminated, captain, points }.
export function Scoreboard({ drawSize, rows, final = false, label = 'Your squad round by round' }) {
  const rounds = drawRounds(drawSize);
  return (
    <section className="ten-bd ten-sb" style={{ '--n': rounds.length }} aria-label={label}>
      <div className="ten-sbrow hd">
        <span className="tc" />
        <span className="ten-eb">Player</span>
        {rounds.map(r => <span key={r} className="ten-eb rl">{r}</span>)}
        <span className="ten-eb" style={{ textAlign: 'right' }}>Pts</span>
      </div>
      {rows.map(p => {
        const skipped = roundsSkipped(p, drawSize);
        const next = skipped + (p.rounds_won ?? 0);
        const alive = !p.eliminated;
        return (
          <div key={p.id} className={`ten-sbrow${alive ? '' : ' out'}`}>
            <span className="tc ten-mono">T{p.tier}</span>
            <span className="pn">
              <span className="ten-clip" title={p.name}><PlayerName name={p.name} /></span>
              {p.seed ? <span className="sd ten-mono">[{p.seed}]</span> : null}
              {p.captain && <Cap size={18} />}
            </span>
            {rounds.map((r, i) => {
              if (i < skipped) return <span key={r} className="ten-cl off" aria-label={`Did not have to play ${r}`} />;
              if (i < next) return <span key={r} className="ten-cl" aria-label={`Won ${r}`}><span className="dk">W</span></span>;
              if (!alive && i === next) return <span key={r} className="ten-cl lost" aria-label={`Lost in ${r}`}><XIcon /></span>;
              if (alive && !final && i === next) return <span key={r} className="ten-cl now" aria-label={`Next: ${r}`}><span className="dk">Next</span></span>;
              return <span key={r} className="ten-cl off" />;
            })}
            <span className="ten-num pts">{p.points}</span>
          </div>
        );
      })}
    </section>
  );
}

// One standings line: rank cell, initials, name, then up to two numbers.
export function StandRow({ rank, name, value, sub, me, first }) {
  return (
    <div className={`ten-tr ten-st${sub === undefined ? ' nosub' : ''}${me ? ' me' : ''}${first ? ' first' : ''}`}>
      <span className={`ten-cl rk${me ? ' me' : rank === 1 ? '' : ' plain'}`}>{rank ?? '—'}</span>
      <span className="ten-av" aria-hidden="true">{initials(name)}</span>
      <span className="n ten-clip">{name}{me && <span className="you"> You</span>}</span>
      {sub !== undefined && <span className="ten-num s">{sub}</span>}
      <span className="ten-num v">{value}</span>
    </div>
  );
}
