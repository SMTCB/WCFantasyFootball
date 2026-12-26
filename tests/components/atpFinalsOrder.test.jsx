// The knockout rounds of the ATP Finals are picked as they come: semi-finals first, then the final.
import { it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const NAMES = { a: 'Sinner', b: 'Alcaraz', c: 'Zverev', d: 'Fritz' };
const match = (match_number, match_type, a, b, winner_player_id = null) => ({
  match_number, match_type, winner_player_id, player_a_id: a, player_b_id: b,
  player_a: a && { player_name: NAMES[a] }, player_b: b && { player_name: NAMES[b] },
});
const rpc = vi.fn(async () => ({ data: {}, error: null }));
let matches;
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    rpc: (...args) => rpc(...args),
    from: (table) => {
      const q = {};
      let columns = '';
      for (const k of ['eq', 'order']) q[k] = () => q;
      q.select = (c) => { columns = c; return q; };
      q.single = async () => ({ data: { id: 't', status: 'qf_captain_open' } });
      q.then = (ok, no) => {
        // Only what is asked for comes back, as from the real database.
        const rows = table !== 'tennis_atp_finals_matches' ? []
          : matches.map(({ player_a, player_b, ...m }) => ({ ...m, ...(columns.includes('player_a:') && { player_a, player_b }) }));
        return Promise.resolve({ data: rows }).then(ok, no);
      };
      return q;
    },
  },
}));
vi.mock('../../src/hooks/tennis/usePlayerBox', () => ({ usePlayerBox: () => ({ activeBox: { season_year: 2026 }, loading: false }) }));
const { default: TennisAtpFinalsScreen } = await import('../../src/screens/tennis/TennisAtpFinalsScreen');
const open = () => render(<MemoryRouter><TennisAtpFinalsScreen /></MemoryRouter>);
const pick = (label, name) => fireEvent.click(within(screen.getByRole('radiogroup', { name: label })).getByRole('radio', { name: new RegExp(name) }));

it('the semi-finals can be saved while the final is still to be decided', async () => {
  matches = [match(13, 'sf', 'a', 'b'), match(14, 'sf', 'c', 'd'), match(15, 'final', null, null)];
  open();
  await screen.findByRole('radiogroup', { name: 'SF1' });
  pick('SF1', 'Sinner');
  pick('SF2', 'Fritz');
  fireEvent.click(screen.getByRole('button', { name: 'Save knockout picks' }));
  await waitFor(() => expect(rpc).toHaveBeenCalled());
  expect(rpc.mock.lastCall[1].p_picks).toEqual([{ match_number: 13, picked_player_id: 'a' }, { match_number: 14, picked_player_id: 'd' }]);
});

it('then only the final is open', async () => {
  matches = [match(13, 'sf', 'a', 'b', 'a'), match(14, 'sf', 'c', 'd', 'd'), match(15, 'final', 'a', 'd')];
  open();
  await screen.findByRole('radiogroup', { name: 'Final' });
  for (const side of within(screen.getByRole('radiogroup', { name: 'SF1' })).getAllByRole('radio')) expect(side).toBeDisabled();
  pick('Final', 'Fritz');
  fireEvent.click(screen.getByRole('button', { name: 'Save knockout picks' }));
  await waitFor(() => expect(rpc.mock.lastCall[1].p_picks).toEqual([{ match_number: 15, picked_player_id: 'd' }]));
});
