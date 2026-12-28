// Fill looks players up position by position. The basket must never hold a part of them:
// Confirm would sign those and leave the rest behind.
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const basketWhenAsked = [];
const basket = [];
let answerTime;
let clubOf;
beforeEach(() => {
  basketWhenAsked.length = basket.length = 0;
  answerTime = 0;
  clubOf = (i, position) => `${position}${i}`;
});
afterEach(() => vi.restoreAllMocks());
const answer = data => new Promise(done => { setTimeout(() => done({ data }), answerTime); });
const table = (name) => {
  const q = {};
  let position;
  for (const k of ['select', 'eq', 'lte', 'order']) q[k] = () => q;
  q.in = (_column, [pos]) => { position = pos; return q; };
  q.limit = () => q;
  q.maybeSingle = q.single = () => answer(null);
  q.then = (ok, no) => {
    if (name !== 'players') return answer([]).then(ok, no);
    basketWhenAsked.push(basket.length);
    const pool = Array.from({ length: 20 }, (_, i) => ({ id: `${position}${i}`, name: `${position} ${i}`, position, club: clubOf(i, position), price: 5 }));
    return answer(pool).then(ok, no);
  };
  return q;
};
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: (name) => table(name), auth: { getUser: () => answer({ user: { id: 'u1' } }), getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) } } }));
const { useAutoFill } = await import('../../src/hooks/useAutoFill');

it('puts all fifteen in the basket together', async () => {
  const { result } = renderHook(() => useAutoFill('league', { players: [], budget_remaining: 100 }, {}, (p) => basket.push(p)));
  await act(() => result.current.handleAutoFill());
  expect(basket).toHaveLength(15);
  expect(basketWhenAsked).toEqual([0, 0, 0, 0]);
});

it('never takes more than three players of one club, however the shuffle falls', async () => {
  // Every position is offered five players of the same club first, and the shuffle leaves them there.
  clubOf = i => `Club ${Math.floor(i / 5)}`;
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  const { result } = renderHook(() => useAutoFill('league', { players: [], budget_remaining: 100 }, {}, (p) => basket.push(p)));
  await act(() => result.current.handleAutoFill());
  const inClub = club => basket.filter(p => p.club === club).length;
  expect(basket).toHaveLength(12); // four clubs, three each
  expect(Math.max(...basket.map(p => inClub(p.club)))).toBe(3);
});

it('asks the server everything it can at once, so a slow minute is not waited for seven times', async () => {
  answerTime = 100;
  const { result } = renderHook(() => useAutoFill('league', { players: [], budget_remaining: 100 }, {}, (p) => basket.push(p)));
  const start = performance.now();
  await act(() => result.current.handleAutoFill());
  expect(basket).toHaveLength(15);
  expect(performance.now() - start).toBeLessThan(350); // two rounds of questions, not seven
});
