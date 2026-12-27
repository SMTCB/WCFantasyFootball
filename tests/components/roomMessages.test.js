import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ history: [], arrive: null }));
vi.mock('../../src/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'ana' } }) }));
vi.mock('../../src/lib/supabase', () => {
  const answer = data => { const q = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok => Promise.resolve({ data, error: null }).then(ok)) : () => q) }); return q; };
  const channel = { on: (_, __, tell) => { db.arrive = msg => tell({ new: msg }); return channel; }, subscribe: () => channel };
  return { supabase: {
    channel: () => channel, removeChannel: () => {},
    from: table => (table === 'users' ? answer({ username: 'Ana' }) : { select: () => answer(db.history), delete: () => answer(null), insert: row => answer({ id: 'm1', created_at: '2026-12-27T01:59:23Z', ...row }) }),
  } };
});
const { useClubhouseChat } = await import('../../src/hooks/useClubhouseChat');

it('a message I deleted does not come back when the live connection tells about it late', async () => {
  const { result } = renderHook(() => useClubhouseChat('room'));
  await act(async () => { await result.current.sendMessage('Hello'); });
  expect(result.current.messages.map(m => m.content)).toEqual(['Hello']);
  await act(async () => { await result.current.deleteMessage('m1'); });
  await act(async () => { db.arrive({ id: 'm1', user_id: 'ana', content: 'Hello', thread_id: null }); });
  expect(result.current.messages).toEqual([]);
  await act(async () => { db.arrive({ id: 'm2', user_id: 'ben', content: 'Hi', thread_id: null }); });
  expect(result.current.messages.map(m => m.content)).toEqual(['Hi']);
});
