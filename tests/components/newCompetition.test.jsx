// A finished tournament used to be offered, and picked first: every club was out, so a league made
// on it could never sign a player. And pressing Create before the list arrived gave an error.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

let answer;
const ROWS = [
  { forza_id: '429', name: 'FIFA World Cup 2026', status: 'completed', available_for_league_creation: true },
  { forza_id: '1593', name: 'UEFA Champions League 2026-27', status: 'active', available_for_league_creation: true },
];
let rows = ROWS;
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    from: () => {
      const tests = [];
      const q = {
        select: () => q,
        eq: (k, v) => { tests.push(r => r[k] === v); return q; },
        neq: (k, v) => { tests.push(r => r[k] !== v); return q; },
        order: () => new Promise(resolve => { answer = () => resolve({ data: rows.filter(r => tests.every(t => t(r))) }); }),
      };
      return q;
    },
  },
}));
const { SportProvider } = await import('../../src/context/SportContext');
const { default: NewCompetitionFlow } = await import('../../src/components/NewCompetitionFlow');
const open = () => render(<MemoryRouter><SportProvider><NewCompetitionFlow circleId="c1" clubhouseName="Club" onCreated={() => {}} onClose={() => {}} /></SportProvider></MemoryRouter>);
const create = () => screen.getByRole('button', { name: /create competition/i });

describe('making a football league', () => {
  it('waits for the tournaments, then offers only those still being played', async () => {
    rows = ROWS;
    open();
    await userEvent.type(screen.getByPlaceholderText('e.g. Sunday League Redux'), 'My league');
    expect(create()).toBeDisabled();
    answer();
    await waitFor(() => expect(create()).toBeEnabled());
    expect(screen.getByRole('option', { name: /Champions League/ }).selected).toBe(true);
    expect(screen.queryByRole('option', { name: /World Cup/ })).toBeNull();
  });

  it('says so when no tournament is open', async () => {
    rows = [ROWS[0]];
    open();
    answer();
    expect(await screen.findByRole('option', { name: 'No tournament is open right now' })).toBeInTheDocument();
    expect(create()).toBeDisabled();
  });
});
