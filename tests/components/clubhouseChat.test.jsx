// A message that arrives while the Room is still loading comes twice: in the history and live.
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const row = (id, content) => ({ id, user_id: 'u2', content, created_at: '2026-12-26T00:00:00Z', kind: 'message', bet_ref: null });
let live;
const { client, user } = vi.hoisted(() => ({ client: {}, user: { id: 'u1' } }));
vi.mock('../../src/lib/supabase', () => ({ supabase: client }));
vi.mock('../../src/hooks/useAuth', () => ({ useAuth: () => ({ user }) }));
const { useClubhouseChat } = await import('../../src/hooks/useClubhouseChat');

describe('the Room', () => {
  it('shows a message once, however it arrives', async () => {
    const answers = { clubhouse_messages: [row('m1', 'first')], users: [{ id: 'u2', username: 'Ben' }] };
    client.from = (table) => {
      const q = { then: (ok, no) => Promise.resolve({ data: answers[table], error: null }).then(ok, no) };
      for (const k of ['select', 'eq', 'is', 'in', 'order', 'limit']) q[k] = () => q;
      q.maybeSingle = async () => ({ data: answers[table][0] });
      return q;
    };
    const channel = { on: (_e, _f, cb) => { live = cb; return channel; }, subscribe: () => channel };
    client.channel = () => channel;
    client.removeChannel = () => {};

    const { result } = renderHook(() => useClubhouseChat('room'));
    await waitFor(() => expect(result.current.messages).toHaveLength(1));
    await act(() => live({ new: row('m1', 'first') }));
    await act(() => live({ new: row('m2', 'second') }));
    expect(result.current.messages.map(m => m.content)).toEqual(['first', 'second']);
  });
});
