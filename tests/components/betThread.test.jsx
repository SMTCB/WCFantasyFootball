// The conversation under a bet: the newest messages, and mine at once, without the live connection.
import { it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const stored = Array.from({ length: 205 }, (_, i) => ({ id: `m${i + 1}`, user_id: 'u1', content: `message ${i + 1}`, created_at: i + 1 }));
const table = (rows) => {
  const q = { then: (ok, no) => Promise.resolve({ data: rows, error: null }).then(ok, no) };
  for (const k of ['select', 'eq', 'in']) q[k] = () => q;
  q.order = (_column, { ascending }) => { rows = [...rows].sort((a, b) => (ascending ? 1 : -1) * (a.created_at - b.created_at)); return q; };
  q.limit = (n) => { rows = rows.slice(0, n); return q; };
  q.insert = ({ user_id, content }) => { rows = { id: 'mine', user_id, content, created_at: 999 }; return q; };
  q.single = async () => ({ data: rows, error: null });
  return q;
};
const channel = { on: () => channel, subscribe: () => channel };
vi.mock('../../src/lib/supabase', () => ({
  supabase: { from: (name) => table(name === 'clubhouse_messages' ? stored : []), rpc: async () => ({ data: [{ user_id: 'u2', username: 'Ben' }], error: null }), channel: () => channel, removeChannel: () => {} },
}));
const { default: BetThread } = await import('../../src/components/BetThread');

it('shows the newest messages, and what I send at once', async () => {
  render(<BetThread channelId="room" userId="u1" betRef={{ ref_kind: 'bet', ref_id: 'b1', question: 'Who wins?', stake_coins: 10 }} />);
  await screen.findByText('message 205');
  await screen.findByText(/10 coins on the table · Ben/);
  expect(screen.getAllByText(/^message \d+$/).at(-1).textContent).toBe('message 205');
  fireEvent.change(screen.getByLabelText('Message about this bet'), { target: { value: 'I do' } });
  fireEvent.submit(screen.getByLabelText('Message about this bet').closest('form'));
  await screen.findByText('I do');
});
