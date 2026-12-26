// How the bets screens look and speak: fonts, times, names of rounds, error texts.

// Shared bet forms and helpers, used by the Bets screen (MD-8) and the Room.
export const MONO = { fontFamily: 'Archivo, sans-serif' };

export const HEAD = { fontFamily: 'Archivo Black, sans-serif', letterSpacing: '-0.02em' };

export const BODY = { fontFamily: 'Archivo, sans-serif' };

export function timeAgo(dateStr) {
  const diff = Math.floor((Date.now() - new Date(dateStr)) / 1000);
  if (diff < 60)    return `${diff}s ago`;
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function timeUntil(dateStr) {
  const diff = Math.floor((new Date(dateStr) - Date.now()) / 1000);
  if (diff <= 0) return 'expired';
  if (diff < 3600)  return `${Math.floor(diff / 60)}m left`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h left`;
  return `${Math.floor(diff / 86400)}d left`;
}

export function gwLabel(matchdayId) {
  if (!matchdayId) return '—';
  const parts = matchdayId.split('-r');
  return parts.length === 2 ? `GW${parts[1]}` : matchdayId;
}

export const GROUP_BET_ERROR_MAP = {
  AUTH_REQUIRED:               'Please sign in again.',
  NOT_CIRCLE_MEMBER:           'You are not a member of this Clubhouse',
  INVALID_ANSWER_MODE:         'Invalid answer mode',
  INVALID_TARGET_MODE:         'Invalid target mode',
  INVALID_STAKE:                'Stake must be between 10 and 500 coins',
  INVALID_QUESTION:            'Describe what you’re betting on',
  INVALID_TIME_WINDOW:         'End time must be after the start time',
  INVALID_OPTIONS:             'Multiple choice bets need 2–8 options',
  OPTIONS_NOT_ALLOWED:         'Freeform bets can’t have options',
  INVALID_TARGETS:             'Pick between 1 and 50 members',
  TARGET_NOT_CIRCLE_MEMBER:    'One of the selected members has left this Clubhouse',
  TARGETS_NOT_ALLOWED:         'Whole-Clubhouse bets can’t have targeted members',
  DAILY_BET_LIMIT_EXCEEDED:    'Daily bet limit reached for this Clubhouse',
  INSUFFICIENT_BALANCE:        'Insufficient coins',
  DAILY_STAKE_LIMIT_EXCEEDED:  'Daily stake limit reached (1,000 coins / 24h)',
  INVALID_AMOUNT:              'Invalid stake amount',
  BET_NOT_FOUND:               'This bet no longer exists',
  BET_NOT_OPEN:                'This bet is no longer open',
  BET_WINDOW_CLOSED:           'The betting window has closed',
  ALREADY_JOINED:              'You already joined this bet',
  NOT_INVITED:                 'You were not invited to this bet',
  NOT_A_PARTICIPANT:           'You are not a participant in this bet',
  NOT_BET_CREATOR:             'Only the bet creator can do that',
  BET_NOT_CLOSED:              'Betting must be closed first',
  BET_NOT_DECLARED:            'No outcome has been declared yet',
  OBJECTION_WINDOW_CLOSED:     'The 48-hour dispute window has closed',
  BET_NOT_DISPUTED:            'This bet is not disputed',
  NOT_CIRCLE_OWNER:            'Only the Clubhouse owner can arbitrate',
  INVALID_OPTION:              'Invalid option selected',
  ANSWER_REQUIRED:             'Enter an answer',
  SINGLE_ANSWER_ONLY:          'This bet only allows a single answer',
  INSUFFICIENT_ESCROW:         'Coins shortfall — contact support',
};

export function friendlyBetError(message) {
  return GROUP_BET_ERROR_MAP[message] ?? message;
}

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
