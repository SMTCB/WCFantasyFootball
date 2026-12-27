// The round board of a tennis squad: in a draw of 96 or 56 the best seeds do not play the first round.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Scoreboard } from '../../src/components/tennis/TennisKit.jsx';

const row = (more, drawSize) => {
  const { unmount } = render(<Scoreboard drawSize={drawSize} rows={[{ id: 'p', name: 'Ana Silva', tier: 1, points: 0, eliminated: false, round_reached: null, ...more }]} />);
  const cells = [...screen.getByLabelText('Your squad round by round').querySelectorAll('.ten-cl')].map(c => c.getAttribute('aria-label'));
  unmount();
  return cells;
};

describe('the round board', () => {
  it('leaves the first round open for a seed that did not have to play it', () => {
    expect(row({ seed: 3, rounds_won: 2 }, 96)).toEqual(['Did not have to play R1', 'Won R2', 'Won R3', 'Next: R16', null, null, null]);
    expect(row({ seed: 8, rounds_won: 0 }, 56).slice(0, 2)).toEqual(['Did not have to play R1', 'Next: R2']);
  });
  it('starts at the first round for everybody else', () => {
    expect(row({ seed: null, rounds_won: 1 }, 96).slice(0, 2)).toEqual(['Won R1', 'Next: R2']);
    expect(row({ seed: 9, rounds_won: 0 }, 56)[0]).toBe('Next: R1');
    expect(row({ seed: 1, rounds_won: 0 }, 128)[0]).toBe('Next: R1');
  });
  it('shows the round a player lost in, also when a late entry skipped the first', () => {
    expect(row({ seed: 1, rounds_won: 0, eliminated: true, round_reached: 'r64' }, 96).slice(0, 2)).toEqual(['Did not have to play R1', 'Lost in R2']);
    expect(row({ seed: null, rounds_won: 1, eliminated: true, round_reached: 'r16' }, 56).slice(0, 3)).toEqual(['Did not have to play R1', 'Won R2', 'Lost in R16']);
    expect(row({ seed: 40, rounds_won: 1, eliminated: true, round_reached: 'r64' }, 96).slice(0, 2)).toEqual(['Won R1', 'Lost in R2']);
  });
});
