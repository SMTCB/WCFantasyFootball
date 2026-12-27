// The coins are read apart from the form, so the form can be open before they are known. It crashed the
// whole Bets page then.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../src/lib/supabase', () => ({ supabase: {} }));
import { CreateChallengeModal } from '../../src/components/bets/CreateChallengeModal';
import { CreateGroupBetModal } from '../../src/components/bets/CreateGroupBetModal';

const PEOPLE = [{ user_id: 'u1', username: 'Ana' }, { user_id: 'u2', username: 'Ben' }];

describe('a new bet, before my coins are known', () => {
  for (const [kind, Form] of [['for a group', CreateGroupBetModal], ['between two', CreateChallengeModal]]) {
    it(`opens ${kind}, and does not make a number up`, () => {
      const form = wallet => <Form onClose={() => {}} onCreate={() => {}} wallet={wallet} circleId="c1" circleName="TEST_Club" currentUserId="u1" members={PEOPLE} footballLeagues={[]} />;
      const { rerender } = render(form(null));
      expect(screen.getByRole('dialog').textContent).toContain('balance');
      expect(screen.getByRole('dialog').textContent).toContain('—');
      rerender(form({ balance: 1234 }));
      expect(screen.getByRole('dialog').textContent).toContain((1234).toLocaleString());
    });
  }
});
