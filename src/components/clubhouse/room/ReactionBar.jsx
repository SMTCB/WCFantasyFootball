import { REACTION_EMOJI } from '../../../hooks/useRoomReactions';

const BODY = { fontFamily: 'Archivo, sans-serif' };

// Reactions under a message: chips for what is there, one button to add more.
export default function ReactionBar({ reactions = [], open, onToggleOpen, onReact }) {
  const chip = (active) => ({
    display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 32, padding: '0 10px',
    borderRadius: 16, cursor: 'pointer', ...BODY, fontSize: 'var(--fs-label)',
    background: active ? 'var(--accent-soft)' : 'transparent',
    color: active ? 'var(--accent)' : 'var(--mute)',
    border: `1px solid ${active ? 'var(--accent)' : 'var(--rule)'}`,
  });
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
      {reactions.map(r => (
        <button key={r.emoji} onClick={() => onReact(r.emoji)} aria-pressed={r.mine}
          aria-label={`${r.emoji} ${r.count}${r.mine ? ', yours' : ''}`} style={chip(r.mine)}>
          <span aria-hidden="true">{r.emoji}</span><span>{r.count}</span>
        </button>
      ))}
      {open && REACTION_EMOJI.filter(e => !reactions.some(r => r.emoji === e)).map(e => (
        <button key={e} onClick={() => onReact(e)} aria-label={`React ${e}`} style={chip(false)}>
          <span aria-hidden="true">{e}</span>
        </button>
      ))}
      <button onClick={onToggleOpen} aria-label={open ? 'Close reactions' : 'Add a reaction'} aria-expanded={open}
        style={{ ...chip(false), color: 'var(--mute)' }}>{open ? 'Close' : 'React'}</button>
    </div>
  );
}
