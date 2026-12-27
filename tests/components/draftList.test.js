import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoSave } from '../../src/hooks/useAutoSave';
import { added, filled, moved, poolFor, stillTrue } from '../../src/lib/draftList';

const P = (id, position = 'MID', club = 'A', name = id) => ({ id, position, club, name });
const ids = list => list.map(p => p.id).join('');

describe('a list of players in my order', () => {
  const list = [P('a'), P('b'), P('c')];

  it('moves a player, and stays the same when there is nowhere to go', () => {
    expect([moved(list, 2, 0), moved(list, 0, 1), moved(list, 1, 2)].map(ids)).toEqual(['cab', 'bac', 'acb']);
    for (const [from, to] of [[0, -1], [2, 3], [1, 1], [-1, 0]]) expect(moved(list, from, to)).toBe(list);
  });

  it('takes nobody twice and never more than fit', () => {
    expect(added(list, P('b'), 9)).toBe(list);
    expect(added(list, P('d'), 3)).toBe(list);
    expect(ids(added(list, P('d'), 4))).toBe('abcd');
  });

  it('fills up behind my own choices, within the limit of each position', () => {
    const pool = [P('a'), ...[1, 2, 3].map(n => P(`g${n}`, 'GK')), ...[1, 2, 3].map(n => P(`m${n}`)), P('x', undefined)].map(p => (p.id === 'x' ? { ...p, position: 'COACH' } : p));
    const next = filled([P('a')], pool, 9, { GK: 2, MID: 3 });
    expect(next[0].id).toBe('a');
    expect(['GK', 'MID', 'COACH'].map(pos => next.filter(p => p.position === pos).length)).toEqual([2, 3, 0]);
    expect(filled([P('a')], pool, 3, { GK: 2, MID: 3 })).toHaveLength(3);
  });

  it('finds players by position, club and name, but not who is taken', () => {
    const pool = [P('1', 'FWD', 'Arsenal', 'Gyökeres'), P('2', 'MID', 'Arsenal', 'Rice'), P('3', 'FWD', 'Villa', 'Watkins')];
    const find = (filters, taken = []) => ids(poolFor(pool, new Set(taken), { position: 'ALL', clubs: new Set(), search: '', ...filters }));
    expect([find({}), find({ position: 'FWD' }), find({ clubs: new Set(['Arsenal']) }), find({ search: 'gyok' }), find({}, ['2'])]).toEqual(['123', '13', '12', '1', '13']);
  });

  it('a wishlist drops who is mine by now, and releases of who left', () => {
    const mine = new Set(['a', 'z']);
    expect(stillTrue({ targets: list, drops: ['z', 'gone'] }, mine)).toEqual({ targets: [list[1], list[2]], drops: ['z'] });
    const fine = { targets: [list[1]], drops: ['a'] };
    expect(stillTrue(fine, mine)).toBe(fine);
  });
});

describe('a list that saves itself', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const open = save => {
    const hook = renderHook(() => useAutoSave(save));
    act(() => hook.result.current.start('a'));
    return { ...hook, type: letter => act(() => hook.result.current.change(v => v + letter)), pass: s => act(() => vi.advanceTimersByTimeAsync(s * 1000)) };
  };

  it('one save at a time, and the newest is the last to arrive', async () => {
    const arrived = [];
    const save = vi.fn(v => new Promise(done => setTimeout(() => { arrived.push(v); done({ ok: true }); }, arrived.length ? 10 : 9000)));
    const { type, pass } = open(save);
    type('b'); await pass(3.1);
    type('c'); await pass(3.1);
    expect(save).toHaveBeenCalledTimes(1); // the slow one is still on its way
    await pass(10);
    expect(arrived).toEqual(['ab', 'abc']);
  });

  it('a change while a save is on its way is not forgotten when I leave', async () => {
    const save = vi.fn(() => new Promise(done => setTimeout(() => done({ ok: true }), 1000)));
    const { type, pass, unmount } = open(save);
    type('b'); await pass(3.1);
    type('c'); unmount();
    await pass(5);
    expect(save.mock.calls.map(c => c[0])).toEqual(['ab', 'abc']);
  });

  it('saves when the page goes out of sight', async () => {
    const save = vi.fn(async () => ({ ok: true }));
    const { type, pass } = open(save);
    type('b');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await pass(0);
    expect(save.mock.calls.map(c => c[0])).toEqual(['ab']);
    vi.restoreAllMocks();
  });

  it('tries again after a failure, but not when the server had a reason to refuse', async () => {
    let answer = { ok: false, error: 'offline' };
    const save = vi.fn(async () => answer);
    const { type, pass, result } = open(save);
    type('b'); await pass(3.1);
    expect(result.current.failed).toBe(answer);
    await pass(30);
    expect(save).toHaveBeenCalledTimes(2);
    answer = { ok: false, code: 'CLOSED', error: 'too late' };
    await pass(30); await pass(120);
    expect(save).toHaveBeenCalledTimes(3);
  });
});
