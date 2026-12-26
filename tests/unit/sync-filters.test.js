/**
 * sync-fixtures / sync-players relevance filters — unit tests
 *
 * Regression guard for the 2026-10-11 incident: enabling the UCL sync pulled Forza's
 * qualifying-round matches (no round number) into `fixtures`, which made sync-players
 * fetch 45 extra clubs and add ~1,400 unpriced players to the market. Pure functions,
 * no DB — plain node:test.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { keepRoundedMatches } from '../../supabase/functions/sync-fixtures/match-filter.js';
import { nextSeason, splitBySeason } from '../../supabase/functions/sync-fixtures/season.js';
import { relevantFixtures } from '../../supabase/functions/sync-players/team-filter.js';

describe('keepRoundedMatches (sync-fixtures)', () => {
  it('drops round-less qualifiers in a round-based competition', () => {
    const out = keepRoundedMatches([{ id: 1, round: 1 }, { id: 2, round: null }, { id: 3, round: 8 }, { id: 4 }]);
    assert.deepEqual(out.map(m => m.id), [1, 3]);
  });
  it('keeps everything when no match has a round (friendlies-style tournament)', () => {
    const all = [{ id: 1, round: null }, { id: 2 }];
    assert.deepEqual(keepRoundedMatches(all), all);
  });
  it('passes empty / missing input through untouched', () => {
    assert.deepEqual(keepRoundedMatches([]), []);
    assert.equal(keepRoundedMatches(undefined), undefined);
  });
});

describe('relevantFixtures (sync-players)', () => {
  it('ignores round-less fixtures so qualifier clubs are never fetched', () => {
    const out = relevantFixtures([
      { home_team: 'Arsenal', round_number: 1 },
      { home_team: 'Lincoln Red Imps', round_number: null },
    ]);
    assert.deepEqual(out.map(f => f.home_team), ['Arsenal']);
  });
  it('keeps all fixtures when the tournament has no rounds at all', () => {
    const all = [{ home_team: 'A', round_number: null }, { home_team: 'B', round_number: null }];
    assert.deepEqual(relevantFixtures(all), all);
  });
  it('tolerates a null fixtures result', () => {
    assert.deepEqual(relevantFixtures(null), []);
  });
});

describe('splitBySeason — the provider uses one number for every season', () => {
  const UCL = { forza_id: '1593', starts_at: '2026-07-07T00:00:00Z', ends_at: '2027-06-05T23:59:59Z' };
  const on = (id, kickoff_at) => ({ id, kickoff_at });
  const split = (matches, seasons, storedIn) => {
    const { of, next } = splitBySeason(matches, seasons, storedIn);
    return { ...Object.fromEntries(Object.entries(of).map(([k, v]) => [k, v.map(m => m.id)])), next: next.map(m => m.id) };
  };

  it('keeps this season, a late final included, and sets apart what starts after the summer', () => {
    assert.deepEqual(split([on('a', '2026-09-08T19:00:00Z'), on('b', '2027-06-12T19:00:00Z'), on('c', '2027-07-06T17:00:00Z')], [UCL]),
      { 1593: ['a', 'b'], next: ['c'] });
  });

  it('gives each season its own matches once both are there, in any order', () => {
    const seasons = [{ forza_id: '15932027', starts_at: '2027-07-06T17:00:00Z', ends_at: '2028-05-31T17:00:00Z' }, UCL];
    assert.deepEqual(split([on('c', '2027-07-06T17:00:00Z'), on('a', '2026-09-08T19:00:00Z'), on('d', null), on('e', '2028-07-04T17:00:00Z')], seasons),
      { 1593: ['a'], 15932027: ['c', 'd'], next: ['e'] });
  });

  it('never moves a stored match to another season, however late it is played', () => {
    assert.deepEqual(split([on('b', '2027-08-20T19:00:00Z')], [UCL], { b: '1593' }), { 1593: ['b'], next: [] });
  });

  it('without a last day, a season is at most a year; with no dates at all, nothing is set apart', () => {
    const matches = [on('a', '2027-05-20T19:00:00Z'), on('c', '2027-08-14T19:00:00Z')];
    assert.deepEqual(split(matches, [{ forza_id: '426', firstKickoff: '2026-08-15T19:00:00Z' }]), { 426: ['a'], next: ['c'] });
    assert.deepEqual(split(matches, [{ forza_id: '426' }]), { 426: ['a', 'c'], next: [] });
  });

  it('names the new season after the years it is played in', () => {
    const named = (name, slug) => { const r = nextSeason({ name, slug }, '1593', [on('d', '2027-09-14T19:00:00Z'), on('c', '2027-07-06T17:00:00Z')]); return [r.forza_id, r.name, r.slug]; };
    assert.deepEqual(named('UEFA Champions League 2026-27', 'ucl-2627'), ['15932027', 'UEFA Champions League 2027-28', 'ucl-2027']);
    assert.deepEqual(named('Copa 2026', 'copa'), ['15932027', 'Copa 2027', 'copa-2027']);
    assert.deepEqual(named('Premier League', 'epl'), ['15932027', 'Premier League 2027', 'epl-2027']);
  });
});
