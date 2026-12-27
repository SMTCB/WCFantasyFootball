import { POSITION_LOOK } from './look';

export default function PositionTag({ position }) {
  return (
    <span className="text-[length:var(--fs-micro)] font-black px-1.5 py-0.5 rounded-sm shrink-0" style={POSITION_LOOK[position]}>
      {position}
    </span>
  );
}
