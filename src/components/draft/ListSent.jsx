import { IconCheckCircle } from '../UiIcons';
import PositionTag from './PositionTag';

/** After sending a list, or when it can no longer change: `locked` says why, otherwise `onEdit` goes back to it. */
export default function ListSent({ title, text, list, locked, onEdit, onLeave }) {
  return (
    <div className="min-h-screen bg-[var(--bg)] flex flex-col items-center justify-center px-6 gap-6">
      <div className="text-[40px]"><IconCheckCircle size={40} /></div>
      <div className="text-center">
        <div className="text-[var(--paper)] font-black text-xl mb-2">{title}</div>
        <div className="text-[var(--mute)] text-[12px]">{text}</div>
      </div>
      <div className="w-full max-w-sm space-y-2">
        {list.map((p, i) => (
          <div key={p.id} className="flex items-center gap-3 bg-[var(--card)] rounded-sm px-3 py-2">
            <span className="text-[var(--mute)] text-[length:var(--fs-micro)] font-black w-5">{i + 1}</span>
            <PositionTag position={p.position} />
            <span className="text-[var(--paper)] text-[12px] font-bold flex-1">{p.name}</span>
            <span className="text-[var(--mute)] text-[length:var(--fs-micro)]">€{p.price}M</span>
          </div>
        ))}
      </div>
      {locked
        ? <div className="text-[var(--mute)] text-[length:var(--fs-micro)]">{locked}</div>
        : <button onClick={onEdit} className="hit-44 text-[var(--mute)] text-[length:var(--fs-micro)] underline">Edit list</button>}
      <button onClick={onLeave} className="hit-44 text-cyan text-[length:var(--fs-micro)] underline">Back to League</button>
    </div>
  );
}
