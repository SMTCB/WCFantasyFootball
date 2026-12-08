import { beforeEach, describe, expect, it, vi } from 'vitest';

const insert = vi.fn();
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: () => ({ insert }) } }));

const { trackAppOpenOncePerDay } = await import('../../src/lib/analytics');

describe('trackAppOpenOncePerDay', () => {
  beforeEach(() => {
    localStorage.clear();
    insert.mockReset();
    insert.mockResolvedValue({ error: null });
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  it('records one open a day for each person on a shared device', async () => {
    await trackAppOpenOncePerDay('a');
    await trackAppOpenOncePerDay('a');
    await trackAppOpenOncePerDay('b');
    expect(insert).toHaveBeenCalledTimes(2);
  });

  it('does not double-record while a save is still in flight', async () => {
    await Promise.all([trackAppOpenOncePerDay('a'), trackAppOpenOncePerDay('a')]);
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('retries after a failed save', async () => {
    insert.mockResolvedValueOnce({ error: { message: 'offline' } });
    await trackAppOpenOncePerDay('a');
    await trackAppOpenOncePerDay('a');
    await trackAppOpenOncePerDay('a');
    expect(insert).toHaveBeenCalledTimes(2);
  });

  it('records again the next day', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T23:00:00Z') });
    await trackAppOpenOncePerDay('a');
    vi.setSystemTime(new Date('2026-12-09T01:00:00Z'));
    await trackAppOpenOncePerDay('a');
    vi.useRealTimers();
    expect(insert).toHaveBeenCalledTimes(2);
  });
});
