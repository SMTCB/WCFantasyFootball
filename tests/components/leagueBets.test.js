// The bets a league admin can make: the answers on offer, what is still missing, and which matches can be picked.
import { describe, expect, it } from 'vitest';
import { BET_TYPES, answersOf, matchesToOffer, questionFor, typeOf, whatIsMissing } from '../../src/lib/leagueBets.js';

const match = { id: 'F1', home_team: 'Ajax', away_team: 'Porto', kickoff_at: '2027-02-06T20:00:00Z' };
const given = { match, line: '2.5', players: [{ key: 'p1', label: 'One' }, { key: 'p2', label: 'Two' }], words: ['Red', ' ', 'Blue'] };
const labels = (slug, more) => answersOf(typeOf(slug), { ...given, ...more }).map(a => a.label);

describe('answers', () => {
  it('every kind of bet offers at least two different answers', () => {
    for (const type of BET_TYPES) {
      const answers = answersOf(type, given);
      expect(new Set(answers.map(a => a.key)).size, type.slug).toBe(answers.length);
      expect(answers.length, type.slug).toBeGreaterThanOrEqual(2);
    }
  });
  it('a margin runs from three for the home side to three for the away side', () => {
    expect(labels('winning_margin')).toEqual(['Ajax by 1', 'Ajax by 2', 'Ajax by 3+', 'Draw', 'Porto by 1', 'Porto by 2', 'Porto by 3+']);
    expect(answersOf(typeOf('winning_margin'), given).map(a => a.key)).toEqual(['F1_h1', 'F1_h2', 'F1_h3p', 'F1_d', 'F1_a1', 'F1_a2', 'F1_a3p']);
  });
  it('a clean sheet can also go to neither', () => {
    expect(labels('clean_sheet')).toEqual(['Ajax', 'Porto', 'None (no clean sheet)']);
    expect(labels('first_team_score')).toEqual(['Ajax', 'Porto']);
  });
  it('nothing is offered while the match or the number is missing', () => {
    for (const type of BET_TYPES.filter(t => t.needsFixture)) expect(answersOf(type, { ...given, match: null }), type.slug).toEqual([]);
    expect(labels('goals_ou', { line: '' })).toEqual([]);
  });
  it('no question ever shows a blank to fill in', () => {
    for (const type of BET_TYPES) expect(questionFor(type, null, '2.5'), type.slug).not.toMatch(/[{}]/);
  });
});

describe('what is missing', () => {
  const fine = { match, line: '2.5', answers: [{ label: 'A' }, { label: 'B' }], deadline: '2027-02-06T19:00:00Z', startsAt: match.kickoff_at, title: 'T', reward: '5' };
  const missing = (slug, more) => whatIsMissing(typeOf(slug), { ...fine, ...more });
  it('nothing, when all is there', () => expect(missing('match_result')).toEqual([]));
  it('a deadline after kick-off is refused', () => {
    expect(missing('match_result', { deadline: '2027-02-06T20:01:00Z' })).toEqual(['Set the deadline before the match starts']);
    expect(missing('top_scorer', { deadline: '2027-02-06T20:01:00Z' })).toEqual(['Picks must close before the first match']);
  });
  it('a round without matches is refused', () => expect(missing('top_scorer', { startsAt: null })).toEqual(['No matches between these dates']));
});

describe('matches to pick from', () => {
  const now = Date.parse('2027-02-06T12:00:00Z');
  const at = (id, matchday_id, hour) => ({ id, matchday_id, kickoff_at: `2027-02-06T${hour}:00Z` });
  const [next, current] = [{ matchday_id: 'M2' }, { matchday_id: 'M1' }];
  it('the running round only offers what starts in an hour or more', () => {
    const all = [at('over', 'M1', '10:00'), at('too soon', 'M1', '12:59'), at('in time', 'M1', '13:00'), at('next', 'M2', '12:10')];
    expect(matchesToOffer(all, { next, current }, now).map(m => m.id)).toEqual(['in time', 'next']);
    expect(matchesToOffer(all, { current }, now).map(m => m.id)).toEqual(['in time']);
  });
});
