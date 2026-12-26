// The newspaper: when it comes out, and that the facts in it are the real ones. The timed job is run
// here with a made-up answer from the AI; the standings and points come from the database.
import { test, expect } from '@playwright/test';
import { requireSettings, signIn, openAnaAndBen } from '../live/people.js';
import { makePaperRound, paperMatchWas, papersOf, runFeed } from './football.js';

test.describe.configure({ mode: 'serial' });

const AI = { '/openai/v1/chat/completions': { choices: [{ message: { content: JSON.stringify({
  headline: 'RITA NA FRENTE', deck: 'Rita lidera com 70 pontos.', round_recap: 'Rita fez 60.', movers: [{ name: 'Rita', line: 'Subiu dois lugares.' }], hot_take: 'Ninguém a apanha.', wooden_spoon: 'Zeca vê tudo de baixo.',
}) } }] } };
let circle;
const print = edition_type => runFeed('generate-frontpage-edition', { mode: 'cron', scope: 'circles', edition_type, circle_id: circle }, AI);

test.beforeAll(requireSettings);

test('no paper on a day after no matches', async () => {
  circle = await makePaperRound();
  await print('recap');
  await print('preview');
  expect(await papersOf(circle)).toEqual([]);
});

test('the morning after a match there is one, with the real standings and points', async ({ browser }, info) => {
  await paperMatchWas(-1);
  await print('recap');
  await print('recap');
  const papers = await papersOf(circle);
  expect(papers).toHaveLength(1);
  const [league] = papers[0].raw_input.leagues;
  expect(league.table).toEqual([
    { name: 'Rita', pts: 70, rank: 1, move: 2 },
    { name: 'Rui', pts: 50, rank: 2, move: -1 },
    { name: 'Zeca', pts: 35, rank: 3, move: -1 },
  ]);
  expect(league.round).toMatchObject({ number: 2, scores: [{ name: 'Rita', pts: 60, prev: 10 }, { name: 'Rui', pts: 20, prev: 30 }, { name: 'Zeca', pts: 15, prev: 20 }] });

  const [ana, ben] = await openAnaAndBen(browser, info);
  await signIn(ana);
  await ana.page.goto(`/clubhouse/${circle}?tab=frontrow`);
  await expect(ana.page.getByRole('heading', { name: 'RITA NA FRENTE' })).toBeVisible();
  await expect(ana.page.getByLabel('Subiu 2').first()).toBeVisible();
  await expect(ana.page.getByText('70').filter({ visible: true }).first()).toBeVisible();
  expect(ana.problems).toEqual([]);
  await Promise.all([ana, ben].map(p => p.context.close()));
});
