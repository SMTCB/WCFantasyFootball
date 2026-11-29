// Account erasure steps (GDPR-3). No imports, so unit tests can run it with a
// stand-in client.
//
// Order matters: the database data goes first, the sign-in record last. If
// either step fails the person can still sign in, and running it again finishes
// the job.
//
// The sign-in record is soft deleted: many tables reference auth.users without
// cascade, so the row has to stay. Supabase Auth replaces the email with a hash,
// removes the password, metadata and identity data, and ends the sessions.

const failed = (status, step, error) => ({
  status,
  body: { ok: false, step, error: error?.message ?? String(error) },
  // Auth error messages can quote the address, so only codes are logged
  log: { step, code: error?.code ?? error?.status ?? null },
});

/**
 * Erasure cannot be undone, so the manual trigger key that other admin
 * functions accept is refused here.
 * @param authorization the request's Authorization header
 * @param triggerKey    the ADMIN_TRIGGER_KEY value, if one is set
 */
export function usesTriggerKey(authorization, triggerKey) {
  return Boolean(triggerKey) && authorization === `Bearer ${triggerKey}`;
}

/**
 * @param admin  supabase-js client created with the service role key
 * @param userId id of the account to erase
 * @returns {{ status: number, body: object, log?: object }}
 */
export async function eraseAccount(admin, userId) {
  const lookup = await admin.auth.admin.getUserById(userId);
  const noSignIn = lookup.error?.status === 404;
  if (lookup.error && !noSignIn) return failed(502, 'lookup', lookup.error);
  const authUser = noSignIn ? null : lookup.data?.user ?? null;

  const profile = await admin.from('users').select('id').eq('id', userId).maybeSingle();
  if (profile.error) return failed(500, 'lookup', profile.error);

  if (!authUser && !profile.data) {
    return { status: 404, body: { ok: false, step: 'lookup', error: 'Account not found' } };
  }

  const data = await admin.rpc('delete_user_data', { p_user_id: userId });
  if (data.error) return failed(500, 'data', data.error);

  if (!authUser) return { status: 200, body: { ok: true, sign_in: 'none' } };
  if (authUser.deleted_at) return { status: 200, body: { ok: true, sign_in: 'already_removed' } };

  const removal = await admin.auth.admin.deleteUser(userId, true);
  if (removal.error) return failed(502, 'sign_in', removal.error);

  return { status: 200, body: { ok: true, sign_in: 'removed' } };
}
