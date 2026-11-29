// e2e/erase-account.spec.js — Tier 3: the erase-account Edge Function against
// real local Supabase Auth (GDPR-3). Erasure cannot be undone, so every account
// erased here is a throwaway TEST_ user created by the test itself, and the spec
// refuses to run anywhere but a local stack. B-12 guard: never runs against
// production.

import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-target.js';

// The first call to a function on the local stack can take many seconds
test.describe.configure({ retries: 0, timeout: 60000 });

const SERVICE_ROLE_KEY = process.env.E2E_LOCAL_SERVICE_ROLE_KEY;
const IS_LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(SUPABASE_URL);
const OPTIONS = { auth: { persistSession: false, autoRefreshToken: false } };
const PASSWORD = 'TEST_erase_Pass!1';

// supabase/seed.sql marks this user as an app admin (users.is_admin)
const ADMIN = { email: 'e2e_a@fantasykit.test', password: 'E2ePass!99' };

const service = SERVICE_ROLE_KEY && IS_LOCAL ? createClient(SUPABASE_URL, SERVICE_ROLE_KEY, OPTIONS) : null;
const anon = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, OPTIONS);
const created = [];

async function signIn({ email, password }) {
  return anon().auth.signInWithPassword({ email, password });
}

async function makeUser(tag) {
  const unique = `${tag}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const email = `test_erase_${unique}@fantasykit.test`;
  const { data, error } = await service.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true,
    user_metadata: { username: `TEST_${unique}` },
  });
  if (error) throw new Error(`createUser failed: ${error.message}`);
  created.push(data.user.id);
  // The local schema has no signup trigger on auth.users, so add the profile row
  const row = await service.from('users').upsert({ id: data.user.id, username: `TEST_${unique}` });
  if (row.error) throw new Error(`profile insert failed: ${row.error.message}`);
  const session = await signIn({ email, password: PASSWORD });
  if (session.error) throw new Error(`sign-in failed: ${session.error.message}`);
  return { id: data.user.id, email, token: session.data.session.access_token, session: session.data.session };
}

async function erase(userId, token) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/erase-account`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ user_id: userId }),
  });
  return { status: res.status, body: await res.json() };
}

async function profile(userId) {
  const { data, error } = await service.from('users').select('username').eq('id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function expectErased(user) {
  const { data, error } = await service.auth.admin.getUserById(user.id);
  expect(error).toBeNull();
  expect(data.user.deleted_at).toBeTruthy();
  expect(data.user.email).not.toContain('@');
  expect(JSON.stringify(data.user)).not.toContain(user.email);
  expect((await profile(user.id)).username).toMatch(/^\[deleted-/);
  expect((await signIn({ email: user.email, password: PASSWORD })).error).toBeTruthy();
  expect((await anon().auth.refreshSession({ refresh_token: user.session.refresh_token })).error).toBeTruthy();
}

test.describe('Account erasure', () => {
  // No UI involved: one project is enough
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(!service, `needs the local stack service key (${browserName})`);
    test.skip(testInfo.project.name !== 'desktop-chrome', 'API-only, runs once');
  });

  test.afterAll(async () => {
    // Best effort; the next local run resets the public schema either way
    for (const id of created) {
      await service.from('users').delete().eq('id', id);
      await service.auth.admin.deleteUser(id);
    }
  });

  test('refuses a caller who is not signed in, and another member', async () => {
    const target = await makeUser('target');
    const other = await makeUser('other');

    expect((await erase(target.id)).status).toBe(401);
    expect((await erase(target.id, SUPABASE_ANON_KEY)).status).toBe(401);
    expect((await erase(target.id, other.token)).status).toBe(403);

    expect((await signIn({ email: target.email, password: PASSWORD })).error).toBeNull();
    expect((await profile(target.id)).username).toMatch(/^TEST_/);
  });

  test('rejects a bad id and an unknown account', async () => {
    expect((await erase('not-a-uuid', SERVICE_ROLE_KEY)).status).toBe(400);
    expect((await erase('00000000-0000-4000-8000-0000000000ff', SERVICE_ROLE_KEY)).status).toBe(404);
  });

  test('the owner erases their own account and can sign up again', async () => {
    const user = await makeUser('self');

    const first = await erase(user.id, user.token);
    expect(first.body).toEqual({ ok: true, sign_in: 'removed' });
    expect(first.status).toBe(200);
    await expectErased(user);

    // Running it again is safe
    const second = await erase(user.id, SERVICE_ROLE_KEY);
    expect(second.body).toEqual({ ok: true, sign_in: 'already_removed' });

    const again = await anon().auth.signUp({ email: user.email, password: PASSWORD });
    expect(again.error).toBeNull();
    expect(again.data.user.id).not.toBe(user.id);
    created.push(again.data.user.id);
  });

  test('an app admin erases another account', async () => {
    const user = await makeUser('byadmin');
    const admin = await signIn(ADMIN);
    expect(admin.error).toBeNull();

    const result = await erase(user.id, admin.data.session.access_token);
    expect(result.body).toEqual({ ok: true, sign_in: 'removed' });
    await expectErased(user);
  });
});
