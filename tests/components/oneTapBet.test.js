// The form for a bet in one tap: what is filled in by itself, what it says, what it refuses, what goes to the server.
import { describe, expect, it } from 'vitest';
import { startForm, summary, toBet } from '../../src/lib/oneTapBet';

const hours = iso => (new Date(iso) - Date.now()) / 3600e3;
const form = more => ({ ...startForm(), question: ' Does Dan arrive on time? ', ...more });

describe('a bet from one sentence', () => {
  it('needs nothing but the sentence: everyone, yes or no, 50 coins, 24 hours', () => {
    const { bet } = toBet(form());
    expect(bet).toMatchObject({ question: 'Does Dan arrive on time?', options: ['Yes', 'No'], typed: false, coins: 50, people: null, myAnswer: null });
    expect(hours(bet.endsAt)).toBeCloseTo(24, 1);
    expect(summary(form())).toBe('Everyone · yes or no · 50 coins · closes in 24 hours');
  });

  it('says in the same line what I changed', () => {
    const nameOf = () => 'Ben';
    expect(summary(form({ people: ['b'], answers: 'own', own: ['1', '2', '3'], coins: 0, closes: 'kickoff' }), { nameOf, kickoff: '2099-01-01' })).toBe('Ben · 3 answers · just to be right · closes at kick-off');
    expect(summary(form({ people: ['b', 'c'], answers: 'typed' }), { nameOf })).toBe('2 friends · everyone types an answer · 50 coins · closes in 24 hours');
  });

  it('closes at the next kick-off, or in 24 hours when there is none', () => {
    expect(toBet(form({ closes: 'kickoff' }), { kickoff: '2099-01-01T20:00:00Z' }).bet.endsAt).toBe('2099-01-01T20:00:00.000Z');
    expect(hours(toBet(form({ closes: 'kickoff' })).bet.endsAt)).toBeCloseTo(24, 1);
    expect(summary(form({ closes: 'kickoff' }))).toMatch(/closes in 24 hours$/);
  });

  for (const [why, more, words] of [
    ['no sentence', { question: '  ' }, 'Say what the bet is'],
    ['one answer', { answers: 'own', own: ['Home', ' '] }, 'Give at least two answers to pick from'],
    ['the same answer twice', { answers: 'own', own: ['Home', 'home '] }, 'Two answers are the same'],
    ['nobody picked', { people: [] }, 'Pick who it is for'],
    ['5 coins', { coins: 5 }, 'Between 10 and 500 coins, or none'],
    ['501 coins', { coins: 501 }, 'Between 10 and 500 coins, or none'],
    ['no time', { closes: 'time', time: '' }, 'Say until when people can join'],
    ['a time that has passed', { closes: 'time', time: '2020-01-01T10:00' }, 'That time has passed already'],
  ]) it(`is refused with ${why}`, () => expect(toBet(form(more))).toEqual({ problem: words }));

  it('asks for coins only when I answer myself, and counts the ones I have in it already', () => {
    expect(toBet(form(), { balance: 20 }).problem).toBeUndefined();
    expect(toBet(form({ mine: 'Yes' }), { balance: 20 }).problem).toBe('Not enough coins');
    expect(toBet(form({ mine: 'Yes' }), { balance: 20, put: 50 }).problem).toBeUndefined();
    expect(toBet(form({ mine: 'Yes', coins: 0 }), { balance: 0 }).bet).toMatchObject({ coins: 0, myAnswer: 'Yes' });
  });

  it('opens with what a bet already is', () => {
    const open = startForm({ question: 'Who wins?', options: ['Home', 'Away'], mine: 'Home', coins: 0, people: ['b'], endsAt: '2099-01-01T20:00:00Z' });
    expect(toBet(open).bet).toEqual({ question: 'Who wins?', options: ['Home', 'Away'], typed: false, myAnswer: 'Home', coins: 0, people: ['b'], endsAt: '2099-01-01T20:00:00.000Z' });
  });
});
