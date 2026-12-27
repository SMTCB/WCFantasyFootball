// O Jornal, the Room and the Clubhouses on Home. The server's answers come from the test.
import { test, expect } from '@playwright/test';
import { skipOnboarding } from './screen.js';
import { mockClubhouse, CLUB, ME } from './fixtures/clubhouseMock.js';

const main = page => page.getByTestId('main-content');
const today = () => new Date().toISOString().slice(0, 10);
const EDITION = {
  id: 'E1', circle_id: CLUB, edition_date: today(), edition_number: 7, headline: 'Priya foge na frente', deck: 'Uma jornada de loucos.',
  hot_take: 'O banco ganha ligas.', wooden_spoon: null, transfer_rumour: null, generated_at: '2026-01-01T05:00:00Z',
  raw_input: {
    announcements: [{ league: 'TEST_Sunday', headline: 'Jantar na sexta', bullets: ['Às oito'] }],
    ai: { round_recap: 'Choveram golos.', movers: [{ name: 'Tom', line: 'subiu dois' }], bets_take: 'Ninguém viu isto chegar.' },
    leagues: [{
      name: 'TEST_Sunday', table: [{ rank: 1, name: 'Priya', pts: 430, move: 1 }, { rank: 2, name: 'demo', pts: 412, move: -1 }],
      round: { number: 4, scores: [{ name: 'demo', pts: 40 }, { name: 'Priya', pts: 61 }] },
      bets: { total: 3, open: [{ title: 'Quem marca primeiro?' }], last: { title: 'Benfica ganha?', reward: '10 pts', submissions: 3, winners: ['Tom'] }, mostActive: [{ name: 'Tom', answered: 3 }], mostAccurate: [], coldest: [] },
    }],
  },
};
const letter = (id, user_id, text) => ({ id, user_id, text, section_key: 'lead', circle_id: CLUB, edition_date: today(), created_at: new Date().toISOString() });

test.describe('O Jornal', () => {
  const open = async (page, opts = {}) => {
    await skipOnboarding(page);
    const club = await mockClubhouse(page, { ...opts, rows: { frontpage_editions: [EDITION], ...opts.rows } });
    await page.goto(`/clubhouse/${CLUB}?tab=frontrow`);
    return club;
  };
  const letters = async (page, name) => { await main(page).getByRole('button', { name }).first().click(); };

  test('an edition has its story, notices, table, scores and bets', async ({ page }) => {
    await open(page);
    await expect(main(page).getByRole('heading', { name: 'Priya foge na frente' })).toBeVisible({ timeout: 15000 });
    for (const text of ['Jantar na sexta', 'Choveram golos.', 'subiu dois', '430 pts', '61', 'O banco ganha ligas.', 'Benfica ganha?', 'Acertaram 1 de 3: Tom.', 'Quem marca primeiro?']) {
      await expect(main(page).getByText(text).first()).toBeVisible();
    }
    await expect(main(page).getByLabel('Subiu 1')).toBeVisible();
  });

  test('a letter says who wrote it, and only its writer or the owner can take it back', async ({ page }) => {
    const rows = { frontpage_comments: [letter('l1', 'u2', 'Que injustiça'), letter('l2', ME, 'Concordo')] };
    const club = await open(page, { owner: false, rows });
    await letters(page, /2 CARTAS/);
    await expect(main(page)).toContainText(/Que injustiça.*Priya.*Concordo.*demo/s);
    await expect(main(page).getByRole('button', { name: 'Apagar' })).toHaveCount(1);
    await main(page).getByRole('button', { name: 'Apagar' }).click();
    await expect(main(page).getByText('Concordo')).toHaveCount(0);
    expect(club.sent('DELETE frontpage_comments')).toHaveLength(1);
    await open(page, { rows });
    await letters(page, /2 CARTAS/);
    await expect(main(page).getByRole('button', { name: 'Apagar' })).toHaveCount(2);
  });

  test('a letter or a reaction the server refuses is not lost, nor shown as done', async ({ page }) => {
    let broken = true;
    await open(page, { rows: { frontpage_comments: [letter('l2', ME, 'Concordo')], frontpage_reactions: [{ id: 'r1', section_key: 'lead', user_id: ME, emoji: '🔥', circle_id: CLUB, edition_date: today() }] }, refuse: (name, method) => broken && ['POST', 'DELETE'].includes(method) && name.startsWith('frontpage_') });
    await main(page).getByTitle('Retirar 🔥').click();
    await page.waitForTimeout(500);
    await expect(main(page).getByTitle('Retirar 🔥')).toBeVisible();
    await letters(page, /1 CARTA/);
    const box = main(page).getByPlaceholder(/A tua carta/);
    await box.fill('Quero recontagem');
    await box.press('Enter');
    await expect(main(page).getByRole('alert')).toBeVisible();
    await expect(box).toHaveValue('Quero recontagem');
    await main(page).getByRole('button', { name: 'Apagar' }).click();
    await expect(main(page).getByText('Concordo')).toBeVisible();
    broken = false;
    await box.press('Enter');
    await expect(box).toHaveValue('');
    await expect(main(page).getByRole('alert')).toHaveCount(0);
  });

  test('a paper that cannot be read is not called unpublished', async ({ page }) => {
    let broken = true;
    await open(page, { refuse: name => broken && name === 'frontpage_editions' });
    await expect(main(page).getByText(/Não foi possível abrir O Jornal/)).toBeVisible({ timeout: 15000 });
    await expect(main(page).getByText(/Ainda não há edição/)).toHaveCount(0);
    broken = false;
    await main(page).getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(main(page).getByRole('heading', { name: 'Priya foge na frente' })).toBeVisible();
  });

  test('without an edition the owner can ask for one, and hears why not', async ({ page }) => {
    await page.route('**/functions/v1/generate-frontpage-edition*', r => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Edição especial já publicada há 1.0h. A próxima só daqui a 3.0h.' }) }));
    await open(page, { rows: { frontpage_editions: [] } });
    await main(page).getByRole('button', { name: /Publicar edição especial/ }).click();
    await expect(main(page).getByText(/A próxima só daqui a 3.0h/)).toBeVisible();
  });

  test('an earlier edition opens from the list, and today brings me back', async ({ page }) => {
    await open(page, { rows: { frontpage_editions: [EDITION, { ...EDITION, id: 'E0', edition_date: '2026-01-05', edition_number: 6, headline: 'A de ontem' }] } });
    await main(page).getByLabel('Edições anteriores').selectOption('2026-01-05');
    await expect(main(page).getByRole('heading', { name: 'A de ontem' })).toBeVisible();
    await main(page).getByRole('button', { name: 'Hoje' }).click();
    await expect(main(page).getByRole('heading', { name: 'Priya foge na frente' })).toBeVisible();
  });
});

test.describe('The Room — what is in it', () => {
  const at = m => new Date(Date.UTC(2026, 10, 20, 10, m)).toISOString();
  const message = (id, user_id, content, m, more = {}) => ({ id, user_id, content, created_at: at(m), kind: 'text', bet_ref: null, channel_id: 'CH1', ...more });
  const ROWS = {
    clubhouse_channels: [{ id: 'CH1', is_default: true, circle_id: CLUB, created_at: at(0) }],
    clubhouse_messages: [
      message('n1', 'u2', 'Edição n.º 7', 1, { kind: 'member_activity', bet_ref: { event: 'edition' } }),
      message('n2', 'u3', 'joined the Clubhouse', 2, { kind: 'member_activity', bet_ref: { event: 'joined' } }),
      message('m1', 'u2', 'Boa jornada', 3),
      message('b1', 'u2', 'bet', 4, { kind: 'bet_activity', bet_ref: { event: 'created', ref_kind: 'bet', ref_id: 'B1', question: 'Porto ganha?', stake_coins: 20 } }),
    ],
  };
  const open = async (page, opts = {}) => {
    await skipOnboarding(page);
    const club = await mockClubhouse(page, { ...opts, rows: { ...ROWS, ...opts.rows } });
    await page.goto(`/clubhouse/${CLUB}?tab=room`);
    return club;
  };

  test('news stays on top, people and bets keep their order', async ({ page }) => {
    await open(page);
    await expect(main(page).getByText('Boa jornada')).toBeVisible({ timeout: 15000 });
    await expect(main(page)).toContainText(/Edição n\.º 7.*Tom joined.*Priya.*Boa jornada.*Porto ganha\?/s);
    await main(page).getByRole('button', { name: /Ler O Jornal/ }).click();
    await expect(main(page).getByRole('button', { name: '← Back to The Room' })).toBeVisible();
  });

  test('a Room that cannot be read is not called empty', async ({ page }) => {
    for (const table of ['clubhouse_channels', 'clubhouse_messages']) {
      let broken = true;
      await open(page, { refuse: (name, method) => broken && name === table && method === 'GET' });
      await expect(main(page).getByText('Could not load the Room')).toBeVisible({ timeout: 15000 });
      await expect(main(page).getByText(/Nothing here yet/)).toHaveCount(0);
      broken = false;
      await main(page).getByRole('button', { name: 'Try again' }).click();
      await expect(main(page).getByText('Boa jornada')).toBeVisible();
    }
  });

  test('the owner can delete a message, and it stays when the server refuses', async ({ page }) => {
    let broken = true;
    const club = await open(page, { refuse: (name, method) => broken && method === 'DELETE' });
    await main(page).getByRole('button', { name: 'Boa jornada' }).click();
    await main(page).getByRole('button', { name: 'Delete message' }).click();
    await expect(main(page).getByRole('alert')).toContainText('Could not delete that message');
    await expect(main(page).getByText('Boa jornada')).toBeVisible();
    broken = false;
    await main(page).getByRole('button', { name: 'Delete message' }).click();
    await expect(main(page).getByText('Boa jornada')).toHaveCount(0);
    expect(club.sent('DELETE clubhouse_messages')).toHaveLength(2);
  });
});

test.describe('Home — my Clubhouses', () => {
  const open = async (page, opts = {}) => {
    await skipOnboarding(page);
    const club = await mockClubhouse(page, opts);
    if (opts.later) await page.route(/get_clubhouse_competitions|clubhouse_messages/, async r => { await opts.later; await r.fallback(); });
    await page.goto('/home');
    await expect(main(page).getByRole('button', { name: 'Go into TEST_Club' })).toBeVisible({ timeout: 15000 });
    return club;
  };

  test('each league on the card says where I stand and opens', async ({ page }) => {
    await open(page);
    await expect(main(page).getByRole('button', { name: /TEST_Sunday.*18 pts behind Priya.*2nd/ }).first()).toBeVisible();
    await main(page).getByRole('button', { name: /TEST_Grid/ }).first().click();
    await expect(page).toHaveURL(/\/f1\/P1/);
  });

  test('leagues that cannot be read are not counted as none', async ({ page }) => {
    let broken = true;
    await open(page, { refuse: name => broken && name === 'get_clubhouse_competitions' });
    await expect(main(page).getByText('Could not load the leagues')).toBeVisible();
    await expect(main(page).getByText(/0 leagues/)).toHaveCount(0);
    broken = false;
    await main(page).getByRole('button', { name: 'Try again' }).click();
    await expect(main(page).getByRole('button', { name: /TEST_Sunday/ }).first()).toBeVisible();
  });

  test('what I type stays when my leagues come in later', async ({ page }) => {
    let arrive;
    await open(page, { later: new Promise(done => { arrive = done; }) });
    const box = main(page).getByPlaceholder('Search by name…');
    await box.fill('TEST');
    await expect(main(page).getByRole('button', { name: /TEST_Sunday/ })).toHaveCount(0);
    arrive();
    await expect(main(page).getByText(/18 pts behind Priya/).first()).toBeVisible(); // the standings are the last to come
    await expect(box).toHaveValue('TEST');
  });

  test('I can find a public Clubhouse, and what goes wrong is said in words', async ({ page }) => {
    const found = [{ id: 'X1', name: 'TEST_Open', member_count: 1, invite_code: 'FK-OPEN1', already_member: false }, { id: 'X2', name: 'TEST_Mine', member_count: 4, invite_code: 'FK-MINE1', already_member: true }];
    await open(page, { answers: { search_public_circles: found, search_clubhouses: found, join_circle_by_code: { error: 'INVALID_CODE' } }, refuse: name => name === 'create_circle' && 'duplicate key value violates' });
    await main(page).getByPlaceholder('Search by name…').fill('TEST');
    await main(page).getByRole('button', { name: 'Search', exact: true }).click();
    await expect(main(page).getByText('1 member', { exact: true })).toBeVisible();
    await expect(main(page).getByText('Joined ✓')).toBeVisible();
    await main(page).getByPlaceholder('FK-XXXXX').fill('fk-nope1');
    await main(page).getByRole('button', { name: 'Join Clubhouse' }).click();
    await expect(main(page).getByText('Code not found — check and try again.')).toBeVisible();
    await main(page).getByRole('button', { name: 'Create a new Clubhouse' }).click();
    await main(page).getByPlaceholder(/Friday Night/).fill('TEST_New');
    await main(page).getByRole('button', { name: 'Create Clubhouse' }).click();
    await expect(main(page).getByText(/Could not create the Clubhouse/)).toBeVisible();
    await expect(main(page).getByText(/duplicate key/)).toHaveCount(0);
  });
});
