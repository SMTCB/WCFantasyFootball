// Who may sign whom, and when: every refusal of the market, asked around the app, in a small
// competition of its own. The screens block most of these already. The server has to as well.
import { test, expect } from '@playwright/test';
import { add, change, hoursFromNow, makeMarket, readAs, runFor, signedIn } from './football.js';

test.describe.configure({ mode: 'serial' });

const CUP = 'TESTBUY'; // no underscore or dash: rounds are read from what follows the dash
const p = (...list) => list.flat().map(x => `${CUP}-${x}`);
const FIRST = p('GK1', 'GK2', 'DEF1', 'DEF2', 'DEF3', 'DEF4', 'DEF5', 'MID1', 'MID2', 'MID3', 'MID4', 'MID5', 'FWD1', 'FWD2', 'FWD3');
let classic, draft;

const send = async (name, league_id, sells, buys) => {
  const { client } = await signedIn(name);
  const { data, error } = await client.functions.invoke('process-transfer', { body: { action: 'basket', league_id, sells: p(sells), buys: p(buys) } });
  return error ? error.context.json() : data;
};
const teamsIn = (name, league) => readAs(name, 'squads', league);
const freeWindow = (league_id, from, to) => add('transfer_windows', { league_id, round_number: 99, window_type: 'unlimited', opens_at: hoursFromNow(from), closes_at: hoursFromNow(to) }, 'league_id,round_number');
const swap = async (out, into) => { const { ok, free_transfers_used, penalty_buy, error } = await send('TEST_Ana', classic, [out], [into]); return ok ? { free_transfers_used, penalty_buy } : error; };

test.beforeAll(async () => { ({ classic, draft } = await makeMarket(CUP, 'TEST_Ana', 'TEST_Ben')); });

test('only members of the league sign, and only priced players of its competition', async () => {
  expect(await send('TEST_Cleo', classic, [], ['GK1'])).toMatchObject({ ok: false, error: 'You are not a member of this league' });
  expect(await send('TEST_Ana', classic, [], ['nobody'])).toMatchObject({ ok: false, error: 'Player not found', player_id: `${CUP}-nobody` });
  expect(await send('TEST_Ana', classic, [], ['NEW'])).toMatchObject({ ok: false, code: 'PRICE_UNAVAILABLE' });
  const { client } = await signedIn('TEST_Ana');
  const { error } = await client.functions.invoke('process-transfer', { body: { action: 'buy', league_id: classic, player_id: 'seed-epl-p-1' } });
  expect(await error.context.json()).toMatchObject({ code: 'WRONG_TOURNAMENT' });
});

test('a first team is saved in one go, in one team, without many questions in a row', async () => {
  const saved = await runFor('TEST_Ana', 'process-transfer', { action: 'basket', league_id: classic, sells: [], buys: FIRST });
  expect(saved).toMatchObject({ ok: true, budget_remaining: 25 });
  expect(saved.waits, 'questions one after the other').toBeLessThanOrEqual(6);
  const teams = await teamsIn('TEST_Ana', classic);
  expect(teams).toHaveLength(1);
  expect(teams[0]).toMatchObject({ matchday_id: `${CUP}-r1`, initial_build_complete: true });
  expect(teams[0].players.toSorted()).toEqual(FIRST.toSorted());
});

test('when the database does not answer, nothing changes and I am asked to try again', async () => {
  const before = await teamsIn('TEST_Ana', classic);
  for (const [name, silent] of [['TEST_Ana', 'squads'], ['TEST_Ben', 'squads'], ['TEST_Ana', 'fixtures'], ['TEST_Ana', 'cup_active_clubs']]) {
    const answer = await runFor(name, 'process-transfer', { action: 'basket', league_id: classic, sells: name === 'TEST_Ana' ? p('FWD3') : [], buys: p('FWD4') }, { [`/rest/v1/${silent}`]: 504 });
    expect(answer, `${name}, no answer from ${silent}`).toMatchObject({ status: 503, ok: false, error: 'The server is busy. Please try again.' });
  }
  expect(await teamsIn('TEST_Ana', classic)).toEqual(before);
});

test('I cannot sell who I do not have, or sign who I have', async () => {
  expect(await send('TEST_Ana', classic, ['FWD5'], ['FWD4'])).toMatchObject({ error: 'Player not in your squad', player_id: `${CUP}-FWD5` });
  expect(await send('TEST_Ana', classic, ['FWD1'], ['FWD2'])).toMatchObject({ error: 'You already own this player', player_id: `${CUP}-FWD2` });
});

test('transfers are free until the first match, then they count, unless the round or the admin makes them free', async () => {
  await add('league_config', { league_id: classic, config_key: 'transfers_per_round', config_value: 1 }, 'league_id,config_key');
  for (const [out, into] of [['FWD3', 'FWD4'], ['FWD4', 'FWD3']]) expect(await swap(out, into)).toEqual({ free_transfers_used: 0, penalty_buy: false });

  // Round 1 is over and round 2 is ahead: the market is open again.
  await change('fixtures', { id: `${CUP}-1` }, { status: 'finished', kickoff_at: hoursFromNow(-8) });
  await change('matchday_deadlines', { matchday_id: `${CUP}-r1` }, { deadline_at: hoursFromNow(-10) });
  expect(await swap('FWD3', 'FWD4')).toEqual({ free_transfers_used: 1, penalty_buy: false });
  expect(await swap('FWD4', 'FWD3')).toMatchObject({ penalty_buy: true });

  const free = { penalty_buy: false };
  await add('league_config', { league_id: classic, config_key: 'free_transfers', config_value: true }, 'league_id,config_key');
  expect(await swap('FWD3', 'FWD4'), 'the admin made them free').toMatchObject(free);
  await change('league_config', { league_id: classic, config_key: 'free_transfers' }, { config_value: false });
  expect(await swap('FWD4', 'FWD3')).toMatchObject({ penalty_buy: true });
  const { matchday_id } = (await teamsIn('TEST_Ana', classic))[0];
  await add('club_cap_rules', { tournament_id: CUP, round_suffix: matchday_id.split('-')[1], cap: 3, unlimited_transfers: true }, 'tournament_id,round_suffix');
  expect(await swap('FWD3', 'FWD4'), 'a round that is free for everyone').toMatchObject(free);
});

test('a player whose match is being played cannot be signed, but can be sold', async () => {
  await change('fixtures', { id: `${CUP}-2` }, { status: 'live', kickoff_at: hoursFromNow(-0.5) }); // C and D play
  const { data: players } = await (await signedIn('TEST_Ana')).client.from('players').select('id, position, club').eq('tournament_id', CUP).not('price', 'is', null);
  const mine = (await teamsIn('TEST_Ana', classic))[0].players;
  const plays = x => ['TEST_C', 'TEST_D'].includes(x.club);
  const short = x => x.id.slice(CUP.length + 1);
  const wanted = players.find(x => plays(x) && !mine.includes(x.id));
  const sold = players.find(x => mine.includes(x.id) && x.position === wanted.position);
  expect(await send('TEST_Ana', classic, [short(sold)], [short(wanted)])).toMatchObject({ code: 'TRANSFER_LOCKED', error: expect.stringContaining('TEST_C vs TEST_D has started') });
  const leaving = players.find(x => plays(x) && mine.includes(x.id));
  expect(await send('TEST_Ana', classic, [short(leaving)], [])).toMatchObject({ ok: true });
  expect(await send('TEST_Ana', classic, [], [short(leaving)])).toMatchObject({ code: 'TRANSFER_LOCKED' });
  await change('fixtures', { id: `${CUP}-2` }, { status: 'scheduled', kickoff_at: hoursFromNow(48) });
  expect(await send('TEST_Ana', classic, [], [short(leaving)])).toMatchObject({ ok: true });
});

test('after the deadline only a team that was never full can still be finished, or everybody in a free window', async () => {
  await change('matchday_deadlines', { matchday_id: `${CUP}-r2` }, { deadline_at: hoursFromNow(-1) });
  const closed = { ok: false, code: 'WINDOW_CLOSED' };
  expect(await send('TEST_Ana', classic, ['FWD4'], ['FWD5'])).toMatchObject(closed);
  expect(await send('TEST_Ben', classic, [], ['GK1', 'GK2'])).toMatchObject({ ok: true });
  await change('fixtures', { id: `${CUP}-2` }, { status: 'live', kickoff_at: hoursFromNow(-0.5) });
  await freeWindow(classic, -1, 1);
  expect(await send('TEST_Ana', classic, ['FWD4'], ['FWD3']), 'even while his match is being played').toMatchObject({ ok: true, penalty_buy: false });
  await freeWindow(classic, -2, -1);
  expect(await send('TEST_Ana', classic, ['FWD3'], ['FWD4'])).toMatchObject(closed);
});

test('in a draft league a player has one owner, two when that is allowed, and nobody signs from a club that is out', async () => {
  await freeWindow(draft, -1, 1);
  expect(await send('TEST_Ana', draft, [], ['MID1'])).toMatchObject({ ok: true });
  expect(await send('TEST_Ben', draft, [], ['MID1'])).toMatchObject({ code: 'PLAYER_TAKEN', takenBy: 'TEST_Ana', error: 'This player is already owned by TEST_Ana in this league' });
  await add('league_config', { league_id: draft, config_key: 'current_repeats_allowed', config_value: 1 }, 'league_id,config_key');
  expect(await send('TEST_Ben', draft, [], ['MID1'])).toMatchObject({ ok: true });

  await add('cup_active_clubs', { league_id: draft, club_id: 'TEST_A', eliminated_at: hoursFromNow(-1) }, 'league_id,club_id');
  const { data: [out] } = await (await signedIn('TEST_Ben')).client.from('players').select('id').match({ tournament_id: CUP, club: 'TEST_A' }).neq('id', `${CUP}-NEW`).neq('id', `${CUP}-MID1`).limit(1);
  expect(await send('TEST_Ben', draft, [], [out.id.slice(CUP.length + 1)])).toMatchObject({ code: 'CLUB_ELIMINATED', error: expect.stringContaining('TEST_A has been knocked out') });
});
