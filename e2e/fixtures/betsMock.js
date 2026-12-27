// Bets in every state, for the Bets screen's tests. They live in the Clubhouse of clubhouseMock.js:
// I am "demo", Priya (u2) and Tom (u3) are in it. `mockBets` takes mockClubhouse's options, and
// `duels`, `open` (duels anyone may take), `groups` (by Clubhouse) and `wallet` to replace what is there.
import { mockClubhouse, CLUB, ME } from './clubhouseMock.js';

const inHours = h => new Date(Date.now() + h * 3600e3).toISOString();
const NAMES = { [ME]: 'demo', u2: 'Priya', u3: 'Tom' };

export const duel = (id, question, from, to, more = {}) => ({
  id, circle_id: CLUB, bet_type: 'freeform', question, stake_coins: 50, status: 'pending', message: null,
  challenger_id: from, challenger_username: NAMES[from], opponent_id: to, opponent_username: NAMES[to] ?? null,
  created_at: inHours(-10), updated_at: inHours(-10), expires_at: inHours(20), ...more,
});
export const group = (id, question, more = {}) => ({
  id, circle_id: CLUB, creator_id: 'u2', question, stake_coins: 20, status: 'open', answer_mode: 'freeform', target_mode: 'whole_clubhouse',
  options: null, participant_count: 3, is_participant: false, can_take: false, created_at: inHours(-10), updated_at: inHours(-10), ends_at: inHours(5), ...more,
});

const DUELS = [
  duel('d1', 'Spurs lose on Saturday', 'u2', ME, { message: 'easy money' }),
  duel('d2', 'Tom is late on Sunday', ME, 'u3', { status: 'accepted' }),
  duel('d3', 'It rains at the final', 'u2', ME, { status: 'accepted', proposed_by: 'u2', proposed_winner_id: 'u2', proposed_winner_username: 'Priya', proposed_at: inHours(-2), dispute_deadline: inHours(46) }),
  duel('d4', 'Arsenal win the cup', ME, 'u2'),
  duel('d5', 'Ramos starts', ME, 'u2', { status: 'disputed' }),
  duel('d6', 'Priya scores more', 'u2', ME, { status: 'resolved', winner_id: ME, resolved_at: '2026-12-20T12:00:00Z' }),
  duel('d7', 'Tom cooks', ME, 'u3', { status: 'resolved', winner_id: 'u3', resolved_at: '2026-12-19T12:00:00Z' }),
  duel('d8', 'Who scores more', 'u2', ME, { status: 'expired', updated_at: '2026-12-18T12:00:00Z' }),
];
const GROUPS = [
  group('g1', 'Who wins the derby', { can_take: true }),
  group('g2', 'How many goals', { creator_id: ME, is_participant: true }),
  group('g3', 'First red card', { creator_id: ME, status: 'closed', is_participant: true }),
];

export const mockBets = (page, { duels = DUELS, open = [], groups = { [CLUB]: GROUPS }, wallet = { balance: 300, escrow: 120, transactions: [] }, answers = {}, ...club } = {}) =>
  mockClubhouse(page, { ...club, answers: {
    get_my_challenges: duels,
    get_open_challenges: a => (a.p_circle_id === CLUB ? open : []),
    get_clubhouse_bets: a => groups[a.p_circle_id] ?? [],
    get_my_wallet: wallet,
    get_my_p2p_streak: [],
    ...answers,
  } });
