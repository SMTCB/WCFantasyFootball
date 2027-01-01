// What the picture of a result says: a settled bet, who scored most, a duel, or a round of a league.
// Never the coins: it is about who was right, and a picture travels further than the group it was made for.
import { roundNo } from './roundReport';

const SHOWN = 7; // people in a table

/** "Ana", "Ana and Rui", "Ana, Rui and Tom", "Ana, Rui and 3 others". */
export function names(list) {
  const few = list.length > 3 ? [...list.slice(0, 2), `${list.length - 2} others`] : list;
  return few.length > 1 ? `${few.slice(0, -1).join(', ')} and ${few.at(-1)}` : few[0] ?? '';
}

/** Everybody with their points, the best first. Level is the same place. */
function table(top, people, foot) {
  const sorted = people.map(p => ({ name: p.name ?? 'Someone', points: Math.round(p.points * 10) / 10 })).sort((a, b) => b.points - a.points);
  const rows = sorted.map(p => ({ ...p, place: sorted.findIndex(q => q.points === p.points) + 1 }));
  const best = rows.filter(r => r.place === 1).map(r => r.name);
  return { look: 'table', top, big: best.length > 1 ? `${names(best)} share it` : `${best[0]} takes it`, rows: rows.slice(0, SHOWN), more: Math.max(0, rows.length - SHOWN), foot };
}

/** The round of a league. `people`: [{ name, points }], who has no points yet is left out. */
export const roundCard = ({ league, round, people }) => table(`${league}, round ${round}`, people.filter(p => p.points !== null), null);

/** Whether a bet has an ending to show. Called off, passed on, or the coins given back: it has not. */
export function hasEnding(bet) {
  if (bet.status !== 'resolved') return false;
  if (bet.kind === 'challenge') return !!bet.winner_id;
  if (bet.matchday_id) return !!bet.declared_at && !!bet.people?.length && bet.people.every(p => p.points != null);
  return !!bet.declared;
}

function duelCard(bet, clubhouse) {
  const both = [['challenger_id', 'challenger_username', 'challenger_pts'], ['opponent_id', 'opponent_username', 'opponent_pts']]
    .map(([id, name, points]) => ({ won: bet[id] === bet.winner_id, name: bet[name] ?? 'Someone', points: bet[points] }))
    .sort((a, b) => b.won - a.won);
  const [winner, loser] = both;
  if (bet.bet_type === 'freeform') return { look: 'answer', top: bet.question, big: winner.name, line: `won against ${loser.name}`, foot: clubhouse };
  return { look: 'duel', top: `Who scores more in round ${roundNo(bet.matchday_id)}?`, big: `${winner.name} beats ${loser.name}`, score: both.every(p => p.points != null) ? both : null, foot: clubhouse };
}

/** `right` is who had it right in a group bet: [{ name, typed }], `typed` when everybody wrote their own answer. */
export function betCard(bet, { clubhouse, right = [] }) {
  if (bet.kind === 'challenge') return duelCard(bet, clubhouse);
  if (bet.matchday_id) return table(bet.question, bet.people.map(p => ({ name: p.username, points: Number(p.points) })), clubhouse);
  const who = names(right.map(p => p.name));
  const typed = bet.answer_mode !== 'multiple_choice';
  const said = typed ? right[0]?.typed : bet.declared;
  const line = who ? `${who} called it` : 'Nobody saw that coming';
  return said ? { look: 'answer', top: bet.question, big: said, line, foot: clubhouse } : { look: 'answer', top: bet.question, big: who, line: 'had it right', foot: clubhouse };
}

/** The picture in words, for who cannot see it. */
export const inWords = card => [card.top, card.big, card.line, (card.rows ?? card.score)?.map(r => `${r.name} ${r.points}`).join(', ')].filter(Boolean).join('. ').replaceAll('?.', '?');
