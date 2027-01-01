// A bet from one sentence: what is filled in by itself, what the form says about it, and what goes to the server.
import { stakeWords } from './betText';
import { toLocalInput } from './wishlistDraft';

export const MAX_QUESTION = 140;
export const COINS = [0, 10, 50, 100];
const YES_NO = ['Yes', 'No'];

/** Ready-made questions. One about a match closes when the next one starts. */
export const READY_MADE = [
  { question: 'Does the favourite win?', closes: 'kickoff' },
  { question: 'Is there a goal before half-time?', closes: 'kickoff' },
  { question: 'Is somebody late tonight?', closes: 'day' },
];

/** The form as it opens: everything but the sentence is there. `bet` = one that exists, or one to play again. */
export function startForm(bet = {}) {
  const labels = bet.options ?? YES_NO;
  const yesNo = labels.join() === YES_NO.join();
  return {
    question: bet.question ?? '',
    answers: bet.typed ? 'typed' : yesNo ? 'yesno' : 'own',
    own: yesNo ? ['', ''] : labels,
    mine: bet.mine ?? null,
    coins: bet.coins ?? 50,
    people: bet.people ?? null, // null = the whole Clubhouse
    closes: bet.endsAt ? 'time' : 'day',
    time: toLocalInput(bet.endsAt ?? Date.now() + 24 * 3600e3),
  };
}

/** The answers people can tap, or null when everyone types their own. */
export function answersOf(form) {
  if (form.answers === 'typed') return null;
  return form.answers === 'yesno' ? YES_NO : form.own.map(o => o.trim()).filter(Boolean);
}

/** What the bet is, in one line, so nobody has to open the settings to know. */
export function summary(form, { nameOf, kickoff } = {}) {
  const who = !form.people ? 'Everyone' : form.people.length === 1 ? nameOf?.(form.people[0]) ?? 'One friend' : `${form.people.length} friends`;
  const answers = { yesno: 'yes or no', own: `${answersOf(form)?.length} answers`, typed: 'everyone types an answer' }[form.answers];
  const closes = form.closes === 'kickoff' && kickoff ? 'closes at kick-off'
    : form.closes === 'time' && form.time ? `closes ${new Date(form.time).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
    : 'closes in 24 hours';
  return [who, answers, stakeWords(form.coins), closes].join(' · ');
}

/** { problem } in words, or { bet } as the server takes it. */
export function toBet(form, { kickoff, balance, put = 0 } = {}) {
  const question = form.question.trim();
  const options = answersOf(form);
  const mine = form.mine?.trim() || null;
  if (!question) return { problem: 'Say what the bet is' };
  if (options && options.length < 2) return { problem: 'Give at least two answers to pick from' };
  if (options && new Set(options.map(o => o.toLowerCase())).size < options.length) return { problem: 'Two answers are the same' };
  if (form.people?.length === 0) return { problem: 'Pick who it is for' };
  if (form.coins !== 0 && !(form.coins >= 10 && form.coins <= 500)) return { problem: 'Between 10 and 500 coins, or none' };
  const myAnswer = !options || options.includes(mine) ? mine : null;
  // Coins go down with my answer. `put` are the ones I have in this bet already.
  if (myAnswer && balance != null && form.coins > balance + put) return { problem: 'Not enough coins' };
  const until = form.closes === 'kickoff' && kickoff ? new Date(kickoff) : form.closes === 'time' ? new Date(form.time) : new Date(Date.now() + 24 * 3600e3);
  if (Number.isNaN(until.getTime())) return { problem: 'Say until when people can join' };
  if (until <= new Date()) return { problem: 'That time has passed already' };
  return { bet: { question, myAnswer, options, typed: !options, coins: form.coins, people: form.people, endsAt: until.toISOString() } };
}
