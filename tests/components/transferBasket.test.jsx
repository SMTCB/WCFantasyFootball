// Confirming the pending transfers: one request for all of them, and an answer that can be trusted.
import { beforeEach, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

let stored;
const table = () => {
  const q = {};
  for (const k of ['select', 'eq', 'order', 'limit', 'in']) q[k] = () => q;
  q.then = (ok, no) => Promise.resolve({ data: [{ user_id: 'u1', players: stored }] }).then(ok, no);
  return q;
};
vi.mock('../../src/hooks/useAuth', () => { const user = { id: 'u1' }; return { useAuth: () => ({ user }) }; });
vi.mock('../../src/lib/supabase', () => ({
  FUNCTIONS_BASE: 'https://functions.test',
  supabase: { from: () => table(), auth: { getSession: async () => ({ data: { session: { access_token: 'key' } } }) } },
}));
const { useTransfer } = await import('../../src/hooks/useTransfer');
const { moneyAfter } = await import('../../src/lib/transferBasket');

const basket = [
  { type: 'buy', player: { id: 'new', name: 'Watkins' } },
  { type: 'sell', player: { id: 'old', name: 'Wissa' } },
];
const confirm = async (answer) => {
  globalThis.fetch = vi.fn(answer);
  const { result } = renderHook(() => useTransfer('league'));
  let saved;
  await act(async () => { saved = await result.current.confirm(basket); });
  return saved;
};
const answers = (status, body) => async () => new Response(JSON.stringify(body), { status });

beforeEach(() => { stored = ['old']; });

it('sends every change in one request', async () => {
  expect(await confirm(answers(200, { ok: true, budget_remaining: 4 }))).toEqual({ ok: true, budget_remaining: 4 });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ action: 'basket', sells: ['old'], buys: ['new'], league_id: 'league' });
});

it('says which player was refused, and why', async () => {
  const saved = await confirm(answers(400, { ok: false, error: 'Squad full', player_id: 'new' }));
  expect(saved).toEqual({ ok: false, error: 'Squad full', item: basket[0] });
});

it('looks at the team when the connection drops before the answer', async () => {
  const drops = async () => { throw new TypeError('Failed to fetch'); };
  expect((await confirm(drops)).ok).toBe(false);
  stored = ['new'];
  expect((await confirm(drops)).ok).toBe(true);
});
it('counts money to the tenth, so any team that costs exactly the budget fits', () => {
  // Plain sums end a hair below zero for about half of these teams.
  for (let seed = 1; seed <= 500; seed++) {
    const prices = Array.from({ length: 14 }, (_, i) => 40 + ((seed * (i + 3) * 7919) % 31));
    prices.push(1000 - prices.reduce((a, b) => a + b, 0));
    expect(moneyAfter(prices.map(p => ({ type: 'buy', player: { price: p / 10 } })), 100)).toBe(0);
  }
  expect(moneyAfter([{ type: 'sell', player: { price: 5.5 } }], 3.5)).toBe(9);
});
