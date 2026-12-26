// The app has to work on iOS 15, which lacks some newer browser features.
import { expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../src/hooks/useAuth', () => { const user = { id: 'u1' }; return { useAuth: () => ({ user }) }; });
vi.mock('../../src/lib/supabase', () => {
  const q = {};
  for (const k of ['select', 'eq', 'in', 'order', 'limit']) q[k] = () => q;
  q.then = (ok, no) => Promise.resolve({ data: [] }).then(ok, no);
  return { FUNCTIONS_BASE: 'https://functions.test', supabase: { from: () => q, auth: { getSession: async () => ({ data: { session: { access_token: 'key' } } }) } } };
});
const { useTransfer } = await import('../../src/hooks/useTransfer');

it('players can be signed without AbortSignal.timeout', async () => {
  const { timeout } = AbortSignal;
  delete AbortSignal.timeout;
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true })));
  try {
    const { result } = renderHook(() => useTransfer('league'));
    let answer;
    await act(async () => { answer = await result.current.confirm([{ type: 'buy', player: { id: 'p1' } }]); });
    expect(answer.ok).toBe(true);
  } finally {
    AbortSignal.timeout = timeout;
  }
});
