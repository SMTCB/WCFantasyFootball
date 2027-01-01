// What the bets screens say: names of rounds, times, and the server's refusals in words.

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

/** What is at stake. A bet can be for nothing but being right. */
export const stakeWords = n => (n ? `${n} coins` : 'just to be right');

/** The message that goes along with a bet link: the bet in words, with the time of whoever sends it. */
export function betMessage({ question, options, stake_coins, ends_at }) {
  const answers = options?.map(o => o.label) ?? [];
  const days = (new Date(ends_at) - Date.now()) / 864e5;
  const closes = ends_at && new Date(ends_at).toLocaleString(undefined, { ...(days < 6 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' });
  return [question, [
    answers.length > 1 ? `${answers.slice(0, -1).join(', ')} or ${answers.at(-1)}` : 'Say what you think',
    stakeWords(stake_coins), closes && `closes ${closes}`,
  ].filter(Boolean).join(' · ')].join('\n');
}

export function gwLabel(matchdayId) {
  if (!matchdayId) return '—';
  const parts = matchdayId.split('-r');
  return parts.length === 2 ? `GW${parts[1]}` : matchdayId;
}

/** The name of a round of a league, in the lists of rounds to read. */
export const roundKey = bet => `${bet.league_id}:${bet.matchday_id}`;

// The codes the database functions of the bets answer with.
const REFUSALS = {
  AUTH_REQUIRED:               'Please sign in again',
  UNAUTHORIZED:                'Please sign in again',
  // coins
  INSUFFICIENT_BALANCE:        'Not enough coins',
  INSUFFICIENT_ESCROW:         'Coins are missing for this bet. Please tell the app admin',
  INVALID_AMOUNT:              'That stake is not possible',
  INVALID_STAKE:               'The stake has to be between 10 and 500 coins',
  STAKE_TOO_LOW:               'That stake is too low',
  STAKE_TOO_HIGH:              'That stake is too high',
  DAILY_STAKE_LIMIT_EXCEEDED:  'That goes over your daily stake limit of 1,000 coins',
  // making a bet
  NOT_CIRCLE_MEMBER:           'You are not a member of this Clubhouse',
  OPPONENT_NOT_CIRCLE_MEMBER:  'They are not in this Clubhouse any more',
  NOT_LEAGUE_MEMBER:           'You are not a member of that league',
  OPPONENT_NOT_MEMBER:         'They are not in that league',
  LEAGUE_NOT_IN_CIRCLE:        'That league does not belong to this Clubhouse',
  LEAGUE_AND_MATCHDAY_REQUIRED: 'Pick a league and a round',
  CHALLENGES_DISABLED:         'Duels are switched off in that league',
  DAILY_LIMIT_REACHED:         "You've made the most bets allowed today",
  DAILY_BET_LIMIT_EXCEEDED:    "You've made the most bets allowed today",
  DUPLICATE_CHALLENGE:         'You already have this bet open with them',
  QUESTION_REQUIRED:           'Say what the bet is',
  QUESTION_TOO_LONG:           'Keep it to 140 characters',
  INVALID_QUESTION:            'Say what the bet is',
  INVALID_TIME_WINDOW:         'The end has to be after the start',
  INVALID_OPTIONS:             'Give 2 to 8 answers to pick from',
  INVALID_TARGETS:             'Pick between 1 and 50 people',
  TARGET_NOT_CIRCLE_MEMBER:    'Someone you picked has left this Clubhouse',
  // taking and answering
  CHALLENGE_NOT_FOUND:         'This bet no longer exists',
  BET_NOT_FOUND:               'This bet no longer exists',
  CHALLENGE_NOT_PENDING:       'This bet is no longer open',
  CHALLENGE_EXPIRED:           'This bet has expired',
  ROUND_STARTED:               'That round has already started',
  NO_ROUND_TO_BET_ON:          'There is no round to bet on right now',
  ROUND_BET_EXISTS:            'Somebody already put this bet on the table. Join that one',
  STAKE_OUTSIDE_LEAGUE_LIMITS: 'The league allows other amounts of coins',
  SETTLED_BY_THE_APP:          'The app settles this bet when the round is over',
  BET_NOT_OPEN:                'This bet is no longer open',
  BET_NOT_FOUND_OR_NOT_OPEN:   'This bet is no longer open',
  CANNOT_CANCEL:               'This bet can no longer be cancelled',
  CHALLENGE_NOT_ACCEPTED:      'This bet is not in play',
  BET_WINDOW_CLOSED:           'It is too late to join this bet',
  ALREADY_CLAIMED:             'Someone already took this bet',
  ALREADY_JOINED:              'You are already in this bet',
  CANNOT_CLAIM_OWN_CHALLENGE:  "You can't take your own bet",
  NOT_INVITED:                 'This bet is for other people',
  NOT_A_PARTICIPANT:           'You are not in this bet',
  NOT_PARTICIPANT:             'You are not in this bet',
  ANSWER_REQUIRED:             'Give an answer first',
  INVALID_OPTION:              'Pick one of the answers',
  SINGLE_ANSWER_ONLY:          'Pick one answer only',
  // the result
  SOMEBODY_IS_IN:              'A friend is in already, so the bet is fixed',
  NOT_BET_CREATOR:             'Only the person who made the bet can do that',
  BET_NOT_CLOSED:              'Close the betting first',
  BET_NOT_DECLARED:            'There is no result yet',
  NO_PROPOSAL:                 'There is no result yet',
  CANNOT_CONFIRM_OWN_PROPOSAL: 'The other person has to confirm it',
  CANNOT_DISPUTE_OWN_PROPOSAL: 'You gave this result yourself',
  OBJECTION_WINDOW_CLOSED:     'The time to object is over',
  BET_NOT_DISPUTED:            'Nobody disputes this bet',
  NOT_CIRCLE_OWNER:            'Only the Clubhouse owner can decide this',
  OWNER_IN_BET:                'You are in this bet yourself, so you cannot decide it',
  INVALID_WINNER:              'Pick someone who is in the bet',
};

/** Why a bet was refused. The server sometimes adds a number: "DAILY_LIMIT_REACHED (limit=5)". */
export function betError(message) {
  const words = REFUSALS[/^[A-Z_]+/.exec(message ?? '')?.[0]];
  return words ?? 'That did not work. Please try again.';
}
