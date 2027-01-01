import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { betLists, duelRecord } from '../../src/lib/betList';
import { betError } from '../../src/lib/betText';

const NONE = { incoming: [], live: [], sent: [], awaitingOutcome: [], disputedBets: [], ownerArbitration: [], history: [] };
const duel = more => ({ kind: 'challenge', id: 'd', bet_type: 'freeform', question: 'Q', stake_coins: 50, circle_id: 'C', challenger_id: 'me', challenger_username: 'Me', opponent_id: 'you', opponent_username: 'You', ...more });
const group = more => ({ kind: 'bet', id: 'g', question: 'Q', stake_coins: 20, circle_id: 'C', creator_id: 'you', ...more });
const lists = (bets, more) => betLists({ ...NONE, ...bets }, { userId: 'me', totals: new Map(), clubName: () => 'Club', isOwnerOf: () => true, ...more });
const does = entry => entry.actions.map(a => a.does);

describe('where a bet is listed, and what I can do with it', () => {
  it('a result the other person gave waits for me, my own waits for them', () => {
    const { waiting, result } = lists({ live: [duel({ id: 'a', proposed_by: 'you', proposed_winner_id: 'you', proposed_winner_username: 'You' }), duel({ id: 'b', proposed_by: 'me' })] });
    expect(waiting.map(e => [e.lead, does(e)])).toEqual([['You says You won', ['confirm', 'dispute']]]);
    expect(result.map(e => e.sub)).toEqual(['waiting for You to confirm']);
  });

  it('the result of a group bet waits for everyone in it but the person who gave it', () => {
    const said = more => group({ status: 'closed', declared_at: '2026-12-01', declared: 'Home', answer_mode: 'multiple_choice', is_participant: true, ...more });
    const { waiting, result } = lists({ awaitingOutcome: [said(), said({ i_confirmed: true }), said({ creator_id: 'me' }), said({ is_participant: false }), said({ answer_mode: 'freeform_text', declared: 'Ben', i_confirmed: true })] });
    expect(waiting.map(e => [e.lead, does(e)])).toEqual([['The result: Home', ['confirmGroup', 'disputeGroup']]]);
    expect(result.map(does)).toEqual([['disputeGroup'], ['declareGroup'], [], ['disputeGroup']]);
    expect(result.at(-1).sub).toBe('The result: Ben had it right · waiting for the others');
  });

  it('only the person who made a group bet can close, cancel or share it', () => {
    const { live } = lists({ live: [group(), group({ creator_id: 'me' })] });
    expect(live.map(does)).toEqual([['answer'], ['answer', 'share', 'close', 'cancelGroup']]);
  });

  it('a Clubhouse owner decides a dispute, but not about their own coins', () => {
    const bets = { disputedBets: [group({ is_participant: false }), group({ is_participant: true })] };
    const { waiting, result } = lists(bets);
    expect([waiting.map(does), result.map(does)]).toEqual([[['decideGroup']], [[]]]);
    expect(lists(bets, { isOwnerOf: () => false }).waiting).toEqual([]);
  });

  it('settled bets come newest first, with what I won or lost', () => {
    const on = resolved_at => ({ status: 'resolved', resolved_at });
    const history = [duel({ ...on('2026-12-01'), winner_id: 'me' }), duel({ ...on('2026-12-03'), winner_id: 'you' }), duel({ ...on('2026-12-02'), winner_id: null }), duel({ status: 'declined', updated_at: '2026-11-30' })];
    expect(lists({ history }).settled.map(e => [e.tag.label, e.amount])).toEqual([['Lost', -50], ['Returned', null], ['Won', 50], ['Passed', null]]);
    expect(lists({ history }).settled.map(does)).toEqual([['rematch', 'shareResult'], ['rematch'], ['rematch', 'shareResult'], ['rematch']]); // only an ending can be shown
    expect(duelRecord([...history, group({ status: 'resolved' })], 'me')).toEqual({ played: 2, won: 1, net: 0 });
  });
});

describe('a Clubhouse where an answer is how you join', () => {
  const YN = [{ id: 'y', label: 'Yes' }, { id: 'n', label: 'No' }];
  const tap = (bets, more) => lists(bets, { oneTap: id => id === 'C', ...more });
  const open = more => group({ status: 'open', options: YN, answer_mode: 'multiple_choice', participant_count: 0, ...more });

  it('the answers are on the card; I can pass on somebody else\'s bet, and change my own', () => {
    const { waiting } = tap({ incoming: [open(), open({ creator_id: 'me', can_change: true })] });
    expect(waiting.map(e => [e.lead, e.actions.map(a => a.label)])).toEqual([
      ['Nobody in so far', ['Yes', 'No', 'Pass']],
      ['Your bet. What do you say?', ['Yes', 'No', 'Share link', 'Change bet', 'Cancel']],
    ]);
    expect(waiting[0].actions.slice(0, 2).map(a => [a.does, a.chosen])).toEqual([['tap', 'y'], ['tap', 'n']]);
    expect(does(tap({ incoming: [open({ options: null })] }).waiting[0])).toEqual(['answer', 'passGroup']);
  });

  it('says what I said, and the bet is fixed once a friend is in', () => {
    const { live } = tap({ live: [open({ creator_id: 'me', my_answer: 'Yes', participant_count: 2, can_change: false })] });
    expect(live[0].sub).toMatch(/^you said Yes · 2 in/);
    expect(live[0].actions.map(a => a.label)).toEqual(['Change answer', 'Share link', 'Close', 'Cancel']);
  });

  it('tells me when I was right', () => {
    const over = more => open({ status: 'resolved', ...more });
    expect(tap({ history: [over({ i_was_right: true }), over({ i_was_right: false }), open({ status: 'cancelled', stake_coins: 0 })] }).settled.map(e => e.tag.label)).toEqual(['You were right', 'Settled', 'Cancelled']);
  });

  it('nothing changes in the other Clubhouses', () => {
    const other = more => open({ circle_id: 'D', ...more });
    const { waiting, live } = tap({ incoming: [other()], live: [other({ creator_id: 'me' })] });
    expect([does(waiting[0]), does(live[0])]).toEqual([['join', 'passGroup'], ['answer', 'share', 'close', 'cancelGroup']]);
  });
});

describe('why a bet was refused', () => {
  it('a number after the code does not matter, and something unknown is not shown as it is', () => {
    expect(betError('DAILY_LIMIT_REACHED (limit=5)')).toBe("You've made the most bets allowed today");
    for (const strange of ['XX_SOMETHING_NEW', 'duplicate key value violates', undefined]) expect(betError(strange)).toBe('That did not work. Please try again.');
  });

  it('every refusal of the bet functions has words', () => {
    // These mean that the app itself sent something wrong, or belong to the server's own jobs.
    const NOT_FOR_PEOPLE = ['ADMIN_ONLY', 'MATCHDAY_NOT_SETTLED', 'INVALID_STATUS', 'BET_TYPE_NOT_SUPPORTED', 'NOT_FREEFORM', 'INVALID_ANSWER_MODE', 'INVALID_TARGET_MODE', 'OPTIONS_NOT_ALLOWED', 'TARGETS_NOT_ALLOWED', 'NOT_CHALLENGER', 'NOT_OPPONENT', 'WALLET_NOT_FOUND', 'LEAGUE_NOT_FOUND'];
    const sql = readFileSync('supabase/schema.sql', 'utf8');
    const functions = sql.split(/CREATE OR REPLACE FUNCTION /).slice(1).filter(f => /^"?public"?\."?(\w*p2p_(bet|challenge)|\w+_freeform_result|\w+_bet_(outcome|answer)|debit_coins_to_escrow)"?\(/.test(f));
    const codes = new Set(functions.flatMap(f => [...f.matchAll(/RAISE EXCEPTION '([A-Z_]+)/g)].map(m => m[1])));
    expect(codes.size).toBeGreaterThan(30);
    expect([...codes].filter(c => !NOT_FOR_PEOPLE.includes(c) && /did not work/.test(betError(c)))).toEqual([]);
  });
});

describe('who scores most this round', () => {
  const people = [{ user_id: 'tom', username: 'Tom', points: null }, { user_id: 'me', username: 'Me', points: null }];
  const round = more => group({ status: 'open', matchday_id: '1-r19', league_id: 'L', people, participant_count: 2, stake_coins: 50, ends_at: '2099-01-01', ...more });
  const all = (bets, more) => lists(bets, { oneTap: () => true, ...more });

  it('one tap and I am in; who made it can only cancel it', () => {
    const { waiting, live } = all({ incoming: [round()], live: [round(), round({ creator_id: 'me' })] });
    expect([waiting[0].lead, waiting[0].actions.map(a => [a.label, a.does])]).toEqual(['2 in so far · your own team plays', [["I'm in", 'join'], ['Pass', 'passGroup']]]);
    expect(live.map(does)).toEqual([[], ['cancelGroup']]);
  });

  it('while the round is played it is live with the points of now, and nobody is asked for a result', () => {
    const played = { awaitingOutcome: [round({ status: 'closed', creator_id: 'me' })] };
    const { live, result, waiting } = all(played, { points: { 'L:1-r19': new Map([['tom', 12], ['me', 31.5]]) } });
    expect([live.map(e => e.sub), live[0].actions, result, waiting]).toEqual([['you 31.5 · Tom 12'], undefined, [], []]);
    expect(all(played).live[0].sub).toBe('the round is being played');
  });

  it('shows the best three and me', () => {
    const many = ['A', 'B', 'C', 'D', 'me', 'E'].map((n, i) => ({ user_id: n, username: n, points: 60 - i }));
    const { settled } = all({ history: [round({ status: 'resolved', declared_at: '2026-12-01', resolved_at: '2026-12-01', people: many })] });
    expect(settled[0].sub).toMatch(/^A 60 · B 59 · C 58 · you 56 · /);
  });

  it('afterwards it says whether I scored most, or that the coins came back', () => {
    const over = more => round({ status: 'resolved', declared_at: '2026-12-01', resolved_at: '2026-12-01', ...more });
    const { settled } = all({ history: [over({ i_was_right: true }), over(), over({ declared_at: null }), over({ declared_at: null, stake_coins: 0 })] });
    expect(settled.map(e => e.tag.label)).toEqual(['You scored most', 'Settled', 'Returned', 'Cancelled']);
  });
});
