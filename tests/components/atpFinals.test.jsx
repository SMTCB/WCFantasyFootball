// The points the ATP Finals screen shows are the ones the server gives.
import { readFileSync } from 'node:fs';
import { it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const match = (match_number, match_type, winner_player_id) => ({ match_number, match_type, winner_player_id });
vi.mock('../../src/hooks/tennis/useAtpFinalsPicks', () => ({
  useAtpFinalsPicks: () => ({
    atpTournament: { status: 'completed' }, loading: false, error: null,
    groupMatches: [match(1, 'group', 'a'), match(2, 'group', 'b')],
    knockoutMatches: [match(13, 'sf', 'a'), match(15, 'final', 'a')],
    myPickMap: { 1: 'a', 2: 'a', 13: 'a', 15: 'a' }, // the second one is wrong
  }),
}));
vi.mock('../../src/hooks/tennis/usePlayerBox', () => ({ usePlayerBox: () => ({ activeBox: { season_year: 2026 }, loading: false }) }));
const { default: TennisAtpFinalsScreen } = await import('../../src/screens/tennis/TennisAtpFinalsScreen');

it('shows the real points, and mine added up', () => {
  const server = readFileSync('supabase/functions/score-atp-finals/index.ts', 'utf8');
  const given = type => Number(server.match(new RegExp(`^\\s+${type}:\\s+(\\d+),`, 'm'))[1]);
  render(<MemoryRouter><TennisAtpFinalsScreen /></MemoryRouter>);
  const shown = label => Number(screen.getByText(label).nextSibling.textContent);
  expect(shown('Each group match')).toBe(given('group'));
  expect(shown('Each semi-final')).toBe(given('sf'));
  expect(shown('The final')).toBe(given('final'));
  expect(shown('All 15 right')).toBe(54);
  expect(shown('You so far')).toBe(16);
});
