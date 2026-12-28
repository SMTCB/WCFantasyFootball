// The transfers are saved before the team is read again. On a slow server that reading takes
// seconds, and nobody should wait for it to hear that the transfers went through.
import { it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../src/lib/supabase', () => ({ supabase: {} }));
const { setBasketFor } = await import('../../src/lib/transferBasket');
const { useMyTransfers } = await import('../../src/hooks/useMyTransfers');

it('says the transfers are confirmed as soon as they are saved, before the team is read again', async () => {
  const showToast = vi.fn();
  const reload = vi.fn(() => new Promise(() => {})); // a server that does not answer
  const { result } = renderHook(() => useMyTransfers({
    leagueId: 'confirm-message', squad: null, budgetTotal: 100, reload, showToast,
    confirmTransfers: async () => ({ ok: true }),
  }));
  const player = { id: 'p1', name: 'One', position: 'GK', club: 'A', price: 5 };
  act(() => setBasketFor('confirm-message', [{ type: 'buy', player }]));
  expect(result.current.basket).toHaveLength(1);
  await act(async () => { result.current.confirm(); });
  expect(reload).toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledWith('Transfers confirmed: 1 change.', 'success');
});
