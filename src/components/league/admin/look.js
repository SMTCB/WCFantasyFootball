// How the League admin tab looks: fonts, buttons, manager colours and dates.

// Design tokens (mirrors docs/brand/ADMIN TAB/tokens.css)
export const MONO    = "Archivo, sans-serif";

export const DISPLAY = "'Archivo Black', sans-serif";

export const BODY    = "'Archivo', sans-serif";

const _HUES = ['#00B4D8','#E0A800','#A855F7','#22C55E','#F59E0B','#34D399','#7DD3FC','#FB7185','#FCD34D','#C4B5FD','#67E8F9'];

export function mgrHue(str = '') { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) & 0xffff; return _HUES[h % _HUES.length]; }

export const mgrMono = (u = '') => u.substring(0, 3).toUpperCase() || '???';

export const btnBase = {
  padding: '11px 16px', border: 0, cursor: 'pointer',
  fontFamily: DISPLAY, fontSize: 'var(--fs-label)', fontWeight: 400,
};

export const ghostBtn = {
  ...btnBase, background: 'transparent', border: '1px solid var(--rule)', color: 'var(--mute)',
  fontFamily: MONO, fontWeight: 600,
};

export const helpBtnStyle = {
  background: 'var(--elev)',
  border: '1px solid var(--rule)',
  color: 'var(--paper)',
  cursor: 'pointer',
  width: 18,
  height: 18,
  borderRadius: '50%',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: MONO,
  fontSize: 'var(--fs-label)',
  fontWeight: 700,
  letterSpacing: 0,
  flexShrink: 0,
  padding: 0,
  lineHeight: 1,
};

// Format a kickoff ISO timestamp to a short readable string
export function fmtKickoff(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit',
  });
}
