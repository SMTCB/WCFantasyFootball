// The invite card tells friends how many people fit in the league: the league's own limit.
import { it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import LeagueInviteCard from '../../src/components/LeagueInviteCard';

vi.mock('../../src/lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }), single: async () => ({ data: null }) }) }) }) } }));

const league = { id: 'l1', name: 'TEST_League', format: 'classic', join_code: 'ABC123' };

it('shows how many people fit in the league', () => {
  const { rerender } = render(<LeagueInviteCard league={{ ...league, max_members: 20 }} onDone={() => {}} />);
  expect(screen.getByText(/Up to 20 managers/)).toBeInTheDocument();
  rerender(<LeagueInviteCard league={{ ...league, max_members: 12 }} onDone={() => {}} />);
  expect(screen.getByText(/Up to 12 managers/)).toBeInTheDocument();
});
