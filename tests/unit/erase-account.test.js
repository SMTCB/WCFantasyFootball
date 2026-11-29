/**
 * erase-account step logic — unit tests (GDPR-3)
 *
 * The client is a stand-in that records calls, so no database is needed. The
 * end-to-end behaviour against real Supabase Auth is in e2e/erase-account.spec.js.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eraseAccount, usesTriggerKey } from '../../supabase/functions/erase-account/erase-logic.js';

const ID = '11111111-1111-4111-8111-111111111111';
const EMAIL = 'test_erase@example.test';

function fakeAdmin({
  authUser = { id: ID, email: EMAIL },
  lookupError = null,
  profile = { id: ID },
  profileError = null,
  dataError = null,
  removalError = null,
} = {}) {
  const calls = [];
  const notFound = { status: 404, code: 'user_not_found', message: 'User not found' };

  return {
    calls,
    auth: {
      admin: {
        getUserById: async (id) => {
          calls.push(['getUserById', id]);
          const error = lookupError ?? (authUser ? null : notFound);
          return { data: { user: error ? null : authUser }, error };
        },
        deleteUser: async (id, soft) => {
          calls.push(['deleteUser', id, soft]);
          return { data: { user: null }, error: removalError };
        },
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: profile, error: profileError }) }),
      }),
    }),
    rpc: async (name, args) => {
      calls.push(['rpc', name, args]);
      return { data: null, error: dataError };
    },
  };
}

const steps = (admin) => admin.calls.map((c) => c[0]);

describe('eraseAccount', () => {
  it('erases the database data, then soft deletes the sign-in record', async () => {
    const admin = fakeAdmin();
    const result = await eraseAccount(admin, ID);

    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { ok: true, sign_in: 'removed' });
    assert.deepEqual(steps(admin), ['getUserById', 'rpc', 'deleteUser']);
    assert.deepEqual(admin.calls[1], ['rpc', 'delete_user_data', { p_user_id: ID }]);
    // true = soft delete; a row delete would fail on the references to auth.users
    assert.deepEqual(admin.calls[2], ['deleteUser', ID, true]);
  });

  it('leaves the sign-in record alone when the data step fails', async () => {
    const admin = fakeAdmin({ dataError: { code: 'P0001', message: 'boom' } });
    const result = await eraseAccount(admin, ID);

    assert.equal(result.status, 500);
    assert.deepEqual(result.body, { ok: false, step: 'data', error: 'boom' });
    assert.ok(!steps(admin).includes('deleteUser'));
  });

  it('reports a failed sign-in removal so it can be run again', async () => {
    const admin = fakeAdmin({ removalError: { status: 500, message: 'auth down' } });
    const result = await eraseAccount(admin, ID);

    assert.equal(result.status, 502);
    assert.equal(result.body.ok, false);
    assert.equal(result.body.step, 'sign_in');
  });

  it('does not remove the sign-in record a second time', async () => {
    const admin = fakeAdmin({ authUser: { id: ID, deleted_at: '2026-11-29T00:00:00Z' } });
    const result = await eraseAccount(admin, ID);

    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { ok: true, sign_in: 'already_removed' });
    assert.deepEqual(steps(admin), ['getUserById', 'rpc']);
  });

  it('erases the data of an account that has no sign-in record', async () => {
    const admin = fakeAdmin({ authUser: null });
    const result = await eraseAccount(admin, ID);

    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { ok: true, sign_in: 'none' });
    assert.deepEqual(steps(admin), ['getUserById', 'rpc']);
  });

  it('answers 404 and changes nothing when the account does not exist', async () => {
    const admin = fakeAdmin({ authUser: null, profile: null });
    const result = await eraseAccount(admin, ID);

    assert.equal(result.status, 404);
    assert.deepEqual(steps(admin), ['getUserById']);
  });

  it('changes nothing when the sign-in record cannot be read', async () => {
    const admin = fakeAdmin({ lookupError: { status: 500, message: 'auth down' } });
    const result = await eraseAccount(admin, ID);

    assert.equal(result.status, 502);
    assert.equal(result.body.step, 'lookup');
    assert.deepEqual(steps(admin), ['getUserById']);
  });

  it('changes nothing when the users row cannot be read', async () => {
    const admin = fakeAdmin({ profileError: { code: '57014', message: 'timeout' } });
    const result = await eraseAccount(admin, ID);

    assert.equal(result.status, 500);
    assert.deepEqual(steps(admin), ['getUserById']);
  });

  it('keeps the address out of what gets logged', async () => {
    const admin = fakeAdmin({
      removalError: { status: 422, code: 'unexpected_failure', message: `cannot delete ${EMAIL}` },
    });
    const result = await eraseAccount(admin, ID);

    assert.deepEqual(result.log, { step: 'sign_in', code: 'unexpected_failure' });
  });
});

describe('usesTriggerKey', () => {
  const KEY = 'TEST_trigger_key';

  it('recognises the manual trigger key', () => {
    assert.equal(usesTriggerKey(`Bearer ${KEY}`, KEY), true);
  });

  it('lets other callers through to the normal check', () => {
    assert.equal(usesTriggerKey('Bearer TEST_other_token', KEY), false);
    assert.equal(usesTriggerKey(null, KEY), false);
  });

  it('matches nothing when no key is set', () => {
    assert.equal(usesTriggerKey('Bearer ', ''), false);
    assert.equal(usesTriggerKey('Bearer undefined', undefined), false);
  });
});
