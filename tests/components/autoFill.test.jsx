// Fill looks players up position by position. The basket must never hold a part of them:
// Confirm would sign those and leave the rest behind.
import { it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const basketWhenAsked = [];
const basket = [];
let position;
const table = (name) => {
  const q = {};
  for (const k of ['select', 'eq', 'lte', 'order']) q[k] = () => q;
  q.in = (_column, [pos]) => { position = pos; return q; };
  q.limit = () => q;
  q.maybeSingle = q.single = async () => ({ data: null });
  q.then = (ok, no) => {
    if (name !== 'players') return Promise.resolve({ data: [] }).then(ok, no);
    basketWhenAsked.push(basket.length);
    const pool = Array.from({ length: 20 }, (_, i) => ({ id: `${position}${i}`, name: `${position} ${i}`, position, club: `${position}${i}`, price: 5 }));
    return Promise.resolve({ data: pool }).then(ok, no);
  };
  return q;
};
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: (name) => table(name), auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } } }));
const { useAutoFill } = await import('../../src/hooks/useAutoFill');

it('puts all fifteen in the basket together', async () => {
  const { result } = renderHook(() => useAutoFill('league', { players: [], budget_remaining: 100 }, () => {}, {}, (p) => basket.push(p)));
  await act(() => result.current.handleAutoFill());
  expect(basket).toHaveLength(15);
  expect(basketWhenAsked).toEqual([0, 0, 0, 0]);
});
