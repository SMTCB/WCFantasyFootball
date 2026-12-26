// Which season the Formula 1 and tennis screens show.
import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const rpc = vi.fn();
vi.mock('../../src/lib/supabase', () => ({ supabase: { rpc: (...args) => rpc(...args) } }));
beforeEach(() => { rpc.mockReset(); vi.resetModules(); });
const show = async (...args) => {
  const { useSeason } = await import('../../src/hooks/useSeason');
  return renderHook(() => useSeason(...args)).result;
};

it('shows the season of the group, without asking', async () => {
  expect((await show('f1', 2031)).current).toBe(2031);
  expect((await show('f1', undefined, true)).current).toBe(null);
  expect(rpc).not.toHaveBeenCalled();
});

it('shows the season being played when there is no group', async () => {
  rpc.mockResolvedValue({ data: 2032 });
  const season = await show('tennis', undefined, false);
  await waitFor(() => expect(season.current).toBe(2032));
  expect(rpc).toHaveBeenCalledWith('current_season', { p_sport: 'tennis' });
});

it('still opens when the question fails', async () => {
  rpc.mockRejectedValue(new Error('offline'));
  const season = await show('f1', undefined, false);
  await waitFor(() => expect(season.current).toBe(new Date().getFullYear()));
});

it('no screen decides the year by itself', () => {
  const files = ['src/hooks', 'src/screens', 'src/components', 'src/lib'].flatMap(dir =>
    readdirSync(dir, { recursive: true }).filter(f => /\.jsx?$/.test(f)).map(f => `${dir}/${f}`));
  const fixed = files.filter(f => /season\w*['"]?\s*[,:=]\s*20\d\d\b/i.test(readFileSync(f, 'utf8')));
  expect(files.length).toBeGreaterThan(200);
  expect(fixed).toEqual([]);
});
