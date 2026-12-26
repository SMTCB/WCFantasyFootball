// Who can see and change what. Ana and Ben share a Clubhouse, Cleo is not in it. Everyone talks to the
// server directly with their own account, past the app's own screens: this is what stops a curious or a
// dishonest person, not a missing button.
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { openBrowserFor, requireSettings, signIn } from '../live/people.js';
import { makePrivateClubhouse, signedIn, stored } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben, cleo, club;
test.beforeAll(async () => {
  requireSettings();
  club = await makePrivateClubhouse('TEST_Private', 'TEST_Ana', 'TEST_Ben');
  [ana, ben, cleo] = await Promise.all(['TEST_Ana', 'TEST_Ben', 'TEST_Cleo'].map(signedIn));
});

const count = async (person, table, column, value) => {
  const { data, error } = await person.client.from(table).select('*').eq(column, value);
  expect(error, `${table} can be asked`).toBeNull();
  return data.length;
};

test("Ben cannot change Ana's team, captain or Joker", async () => {
  const team = club.team(ana);
  const before = await stored('team', 'squads', 'id', team);
  const other = club.players[1];
  const [update, captain, joker, remove] = await Promise.all([
    ben.client.from('squads').update({ starting_xi: club.players.slice(4, 15) }).eq('id', team).select(),
    ben.client.rpc('set_captain', { p_squad_id: team, p_player_id: other }),
    ben.client.from('daily_jokers').insert({ user_id: ana.id, league_id: club.league, player_id: club.notInTeam }),
    ben.client.from('squads').delete().eq('id', team).select(),
  ]);
  expect(update.data ?? []).toEqual([]);
  expect(captain.error || !captain.data?.ok).toBeTruthy();
  expect(joker.error?.code).toBe('42501');
  expect(remove.data ?? []).toEqual([]);
  expect(await stored('team', 'squads', 'id', team)).toEqual(before);
});

test("Clubhouse messages and bets are for members only", async () => {
  const sees = person => Promise.all([
    count(person, 'clubhouse_messages', 'channel_id', club.channel), count(person, 'p2p_bets', 'circle_id', club.id),
  ]).then(([messages, bets]) => ({ messages: messages > 0, bets: bets > 0 }));
  expect(await sees(ben)).toEqual({ messages: true, bets: true });
  expect(await sees(cleo)).toEqual({ messages: false, bets: false });
  const post = await cleo.client.from('clubhouse_messages').insert({ channel_id: club.channel, user_id: cleo.id, content: 'TEST_let me in' });
  expect(post.error?.code).toBe('42501');
});

test('my wallet, its history and my notices are only for me', async () => {
  for (const table of ['coin_wallets', 'coin_transactions', 'clubhouse_notifications']) {
    expect(await count(ana, table, 'user_id', ana.id), `Ana sees her ${table}`).toBeGreaterThan(0);
    expect(await count(ben, table, 'user_id', ana.id), `Ben sees Ana's ${table}`).toBe(0);
  }
});

test('nobody can make themselves admin', async () => {
  const [app, clubhouse, league, joined] = await Promise.all([
    ben.client.from('users').update({ is_admin: true }).eq('id', ben.id).select(),
    ben.client.from('circle_members').update({ role: 'owner' }).match({ circle_id: club.id, user_id: ben.id }).select(),
    ben.client.from('league_members').update({ role: 'commissioner' }).match({ league_id: club.league, user_id: ben.id }).select(),
    cleo.client.from('league_members').insert({ league_id: club.league, user_id: cleo.id, role: 'commissioner' }).select(),
  ]);
  for (const attempt of [app, clubhouse, league, joined]) expect(attempt.data ?? []).toEqual([]);
  expect((await stored('profile', 'users', 'id', ben.id)).is_admin).toBeFalsy();
});

test('someone removed from a Clubhouse can no longer read it', async () => {
  const { data, error } = await ana.client.rpc('kick_circle_member', { p_circle_id: club.id, p_user_id: ben.id });
  expect(error).toBeNull();
  expect(data?.error).toBeUndefined();
  expect(await count(ben, 'clubhouse_messages', 'channel_id', club.channel)).toBe(0);
  expect(await count(ben, 'p2p_bets', 'circle_id', club.id)).toBe(0);
});

test('I can download my data, and it holds mine only', async ({ browser }, info) => {
  const { page, problems, context } = Object.assign(ana, await openBrowserFor(browser, 'TEST_Ana', { baseURL: info.project.use.baseURL }));
  await signIn(ana);
  await page.goto('/settings');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my data' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^forza-fantasy-my-data-\d{4}-\d\d-\d\d\.json$/);
  const data = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(data.identity.username).toBe('TEST_Ana');
  expect(data.account.email).toContain('@');
  expect(data.squads.map(t => t.id)).toContain(club.team(ana));
  expect(data.circle_members.map(m => m.circle_id)).toContain(club.id);
  expect(data.clubhouse_messages.map(m => m.content)).toContain('TEST_secret');
  expect(data.coin_wallets).toHaveLength(1);
  expect(Object.values(data).filter(Array.isArray).flat().filter(row => row.user_id && row.user_id !== ana.id)).toEqual([]);
  expect(problems).toEqual([]);
  await context.close();
});
