// What the picture of a result says, and which bets have one.
import { describe, expect, it } from 'vitest';
import { betCard, hasEnding, inWords, names, roundCard } from '../../src/lib/resultCard';

const PUB = { clubhouse: 'The Pub' };
const asked = { kind: 'bet', status: 'resolved', question: 'Is Dan late?', answer_mode: 'multiple_choice', declared: 'Yes', stake_coins: 50 };
const round = { ...asked, question: 'Who scores most in GW5? Sunday League', matchday_id: '1-r5', declared_at: '2027-01-01', declared: 'Tom', people: [{ username: 'Ana', points: 31.46 }, { username: 'Tom', points: '48' }] };
const duel = { kind: 'challenge', status: 'resolved', bet_type: 'gw_total', matchday_id: '1-r5', stake_coins: 50, challenger_id: 'a', challenger_username: 'Tom', challenger_pts: 49, opponent_id: 'b', opponent_username: 'Priya', opponent_pts: 61, winner_id: 'b' };
const all = [
  betCard(asked, { ...PUB, right: [{ name: 'Ana' }, { name: 'Rui' }] }),
  betCard(round, PUB),
  betCard(duel, PUB),
  betCard({ ...duel, bet_type: 'freeform', question: 'Tom eats a whole pizza' }, PUB),
  roundCard({ league: 'Sunday League', round: 5, people: [{ name: 'Ana', points: 41 }, { name: 'Tom', points: 48 }, { name: 'Late', points: null }] }),
];

describe('the picture of a result', () => {
  it('says what the bet was, how it ended and who was right', () => {
    expect(all.map(inWords)).toEqual([
      'Is Dan late? Yes. Ana and Rui called it',
      'Who scores most in GW5? Sunday League. Tom takes it. Tom 48, Ana 31.5',
      'Who scores more in round 5? Priya beats Tom. Priya 61, Tom 49',
      'Tom eats a whole pizza. Priya. won against Tom',
      'Sunday League, round 5. Tom takes it. Tom 48, Ana 41',
    ]);
  });

  it('never shows coins', () => {
    expect(JSON.stringify(all)).not.toMatch(/coin|stake|50/i);
  });

  it('a typed bet shows the answer that was right; nobody right is said too', () => {
    const typed = { ...asked, answer_mode: 'freeform_text', question: 'How many goals?', declared: 'Ana' };
    expect(betCard(typed, { ...PUB, right: [{ name: 'Ana', typed: '3' }] })).toMatchObject({ big: '3', line: 'Ana called it' });
    expect(betCard(typed, { ...PUB, right: [{ name: 'Ana', typed: null }] })).toMatchObject({ big: 'Ana', line: 'had it right' });
    expect(betCard(asked, PUB)).toMatchObject({ big: 'Yes', line: 'Nobody saw that coming' });
  });

  it('level at the top share the first place, and a large league shows the best seven', () => {
    const people = Array.from({ length: 20 }, (_, i) => ({ name: `P${i}`, points: i < 2 ? 60 : 50 - i }));
    const card = roundCard({ league: 'L', round: 1, people });
    expect([card.big, card.rows.length, card.more, card.rows.slice(0, 3).map(r => r.place)]).toEqual(['P0 and P1 share it', 7, 13, [1, 1, 3]]);
    expect(names(['Ana', 'Rui', 'Tom'])).toBe('Ana, Rui and Tom');
    expect(names(['Ana', 'Rui', 'Tom', 'Dan', 'Zoe'])).toBe('Ana, Rui and 3 others');
  });

  it('is only there for a bet that ended', () => {
    expect([asked, round, duel].map(hasEnding)).toEqual([true, true, true]);
    expect([
      { ...asked, status: 'cancelled' }, { ...asked, status: 'closed' }, { ...asked, declared: null },
      { ...round, people: [{ username: 'Ana', points: null }] }, { ...round, declared_at: null },
      { ...duel, winner_id: null }, { ...duel, status: 'declined' },
    ].map(hasEnding)).toEqual(Array(7).fill(false));
  });
});
