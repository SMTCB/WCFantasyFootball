// The form for a new bet first reads who is in the Clubhouse. One hiccup of the server must not keep it shut.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const answers = vi.hoisted(() => []);
vi.mock('../../src/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: async () => answers.shift() }) }) },
}));
import { readClubhousePeople } from '../../src/hooks/useClubhousePeople';

const BAD = { data: null, error: new Error('502') };
const GOOD = { data: [{ user_id: 'u1', role: 'owner', joined_at: 'x', users: { username: 'Ben' } }], error: null };
beforeEach(() => { answers.length = 0; });

describe('the people of a Clubhouse', () => {
  it('are read again when the server does not answer the first time', async () => {
    answers.push(BAD, GOOD);
    expect((await readClubhousePeople('c1')).map(p => p.username)).toEqual(['Ben']);
  });
  it('are not made up when it does not answer at all', async () => {
    answers.push(BAD, BAD, GOOD);
    await expect(readClubhousePeople('c1')).rejects.toThrow('502');
  });
});
