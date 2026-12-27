import { useEffect, useState } from 'react';
import { POSITION_LOOK } from './look';

const POSITIONS = Object.keys(POSITION_LOOK);

function useCountdown(deadline) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!deadline) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [deadline]);
  const left = Math.floor((new Date(deadline) - now) / 1000);
  return left > 0 ? `${Math.floor(left / 3600)}h ${Math.floor(left / 60) % 60}m ${left % 60}s` : null;
}

function Deadline({ at }) {
  const left = useCountdown(at);
  const quiet = 'text-[var(--mute)] text-[length:var(--fs-micro)]';
  if (!at) return <span className={quiet}>Open until lottery runs</span>;
  if (!left) return <span className={quiet}>Deadline passed — the draft can run any moment</span>;
  return (
    <>
      <span className={quiet}>Suggested deadline in</span>
      <span className="text-[length:var(--fs-micro)] font-black" style={{ color: 'var(--warn)' }}>{left}</span>
    </>
  );
}

export default function DraftHeader({ list, deadline, onBack }) {
  return (
    <div className="bg-[var(--card)] border-b border-[var(--rule)] px-4 pt-10 pb-4 sticky top-0 z-20">
      <div className="flex items-center justify-between mb-3">
        <button onClick={onBack} aria-label="Back to League" className="hit-44 text-[var(--mute)] text-[20px] leading-none">←</button>
        <div className="text-center">
          <div className="text-[length:var(--fs-micro)] font-black text-[var(--mute)] font-serif">Draft</div>
          <div className="text-[var(--paper)] font-black text-[15px] tracking-wider">Build Your List</div>
        </div>
        <div className="w-6" />
      </div>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5"><Deadline at={deadline} /></div>
        <div className="flex gap-3">
          {POSITIONS.map(position => (
            <div key={position} className="text-center">
              <div className="text-[length:var(--fs-micro)] font-black" style={{ color: POSITION_LOOK[position].color }}>
                {list.filter(p => p.position === position).length}
              </div>
              <div className="text-[length:var(--fs-micro)] text-[var(--mute)]">{position}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
