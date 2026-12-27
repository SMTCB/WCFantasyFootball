import { Dot } from '../UiIcons';

const LEVELS = [
  { from: 0.9, colour: 'var(--danger)',   background: 'var(--neg-bg)' },
  { from: 0.7, colour: 'var(--warn)',     background: 'rgba(184,114,14,0.10)' },
  { from: 0,   colour: 'var(--positive)', background: 'var(--pos-bg)' },
];

const rule = repeats => {
  if (repeats === null) return 'no-repeat rule lifted';
  return repeats > 0 ? `${repeats} repeat${repeats > 1 ? 's' : ''} allowed per squad` : 'strict no-repeat';
};

/** In a cup: how many players are left for all the teams. `state` comes from useRelaxationState. */
export default function PoolPressure({ state }) {
  if (state.loading || state.availablePool === null) return null;
  const { colour, background } = LEVELS.find(l => state.pressure >= l.from) ?? LEVELS[2];
  const strong = { fontFamily: 'Archivo Black, sans-serif' };
  return (
    <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-[length:var(--fs-micro)] font-bold" style={{ background, borderBottom: '1px solid var(--rule)' }}>
      <div className="flex items-center gap-2">
        <span style={{ color: colour }}><Dot color={colour} /></span>
        <span style={{ color: 'var(--mute)' }}>
          Pool pressure <span style={{ ...strong, color: colour, fontWeight: 900 }}>{Math.round(state.pressure * 100)}%</span> — {rule(state.repeatsAllowed)}
        </span>
      </div>
      <span style={{ ...strong, color: 'var(--mute)', fontSize: 'var(--fs-label)' }}>{state.availablePool} players available</span>
    </div>
  );
}
