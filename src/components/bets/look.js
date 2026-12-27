// How the bets screens look: fonts, colours, and the names of coin movements. What they say is in lib/betText.

// Shared bet forms and helpers, used by the Bets screen (MD-8) and the Room.
export const MONO = { fontFamily: 'Archivo, sans-serif' };

export const HEAD = { fontFamily: 'Archivo Black, sans-serif', letterSpacing: '-0.02em' };

export const BODY = { fontFamily: 'Archivo, sans-serif' };

// ── Create Group Bet drawer ────────────────────────────────────────────────────
// One-tap bet templates — pre-fill question + stake, leave target picking to the
// user. No backend list; a per-Clubhouse editable set is a future upgrade, not v1.
export const BET_TEMPLATES = [
  { label: 'Who scores more this GW?', question: 'Who scores more fantasy points this gameweek?', stakeCoins: 100 },
  { label: 'Loser buys the round', question: 'Loser buys the next round', stakeCoins: 50 },
  { label: 'Bench boost gamble', question: 'Whoever has the higher bench score this GW', stakeCoins: 100 },
];

// ── Names and colours of coin movements ────────────────────────────────────────
export const TX_META = {
  purchase:  { label: 'Purchase',  color: 'var(--pos)' },
  stake:     { label: 'Staked',    color: 'var(--mute)' },
  win:       { label: 'Win',       color: 'var(--pos)' },
  loss:      { label: 'Loss',      color: 'var(--neg)' },
  rake:      { label: 'Rake',      color: 'var(--mute)' },
  refund:    { label: 'Refund',    color: 'var(--pos)' },
  admin:     { label: 'Bonus',     color: 'var(--accent)' },
  entry_fee: { label: 'Entry fee', color: 'var(--mute)' },
};

// ── Member avatar (colored initial circle, matches ClubhouseScreen pattern) ───
export const MEMBER_COLORS = ['var(--accent)', 'var(--f1)', 'var(--ten)', 'var(--gold)', 'var(--purple)', '#4B5568'];
