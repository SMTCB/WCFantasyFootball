// Clubhouse Newspaper palette — intentional broadsheet design, NOT Kit Light tokens.
// FT_INK (#1A1A18) and FT_PAPER (#F2EEE5) are warm editorial colours that differ from
// the Kit Light --shell/--bg tokens by design: the newspaper sits inside a light-mode
// card but uses its own cream/dark-ink axis for the broadsheet feel.
// FT_SERIF uses var(--font-serif) — registered in src/index.css as the Clubhouse-only
// serif token (Georgia). All other surfaces use the 3-font system (display/body/mono).
export const FT_INK    = '#1A1A18';   // intentional: warm dark ink (≠ --shell navy)
export const FT_PAPER  = '#F2EEE5';   // intentional: warm cream broadsheet (≠ --bg)
export const FT_CREAM  = '#EAE6DC';
export const FT_RULE   = '#C8C4BA';
export const FT_MUTE   = '#8A8680';
export const FT_GOLD   = '#B5933A';
export const FT_MONO   = 'JetBrains Mono, monospace';
export const FT_SERIF  = 'var(--font-serif)';  // Georgia — registered token, Clubhouse-only
export const FT_SLAB   = 'Archivo Black, Impact, sans-serif';
export const FT_BODY   = 'Archivo, sans-serif';
export const FT_SECTION_TEXT = '#4a4436';   // warm section-body tone, distinct from full-ink lead

export const FT_UP   = 'var(--good)';
export const FT_DOWN = 'var(--danger)';
