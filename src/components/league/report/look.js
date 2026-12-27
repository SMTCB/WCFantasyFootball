export const HEAD = "'Archivo Black', sans-serif";
export const SMALL = { fontSize: 'var(--fs-micro)', color: 'var(--mute)' };
export const CUT = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
export const POSITION_COLOR = { GK: 'var(--gold)', DEF: 'var(--accent)', MID: 'var(--positive)', FWD: 'var(--danger)' };
export const signed = n => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
