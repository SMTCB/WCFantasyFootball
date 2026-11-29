// erase-account — GDPR right to erasure (GDPR-3).
//
// POST { "user_id": "<uuid>" }
// Removes the person's database data (delete_user_data) and then their Supabase
// Auth sign-in record and email (soft delete). It cannot be undone.
//
// Callers: the account owner, an app admin (users.is_admin) or the service
// role. ADMIN_TRIGGER_KEY is refused. Safe to run again if a step fails.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireServiceRoleOrAdmin } from '../_shared/auth.ts';
import { logError } from '../_shared/log.ts';
import { eraseAccount, usesTriggerKey } from './erase-logic.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply(405, { ok: false, error: 'Use POST' });

  const body = await req.json().catch(() => null);
  const userId = body?.user_id;
  if (typeof userId !== 'string' || !UUID.test(userId)) {
    return reply(400, { ok: false, error: 'user_id (uuid) is required' });
  }

  if (usesTriggerKey(req.headers.get('Authorization'), Deno.env.get('ADMIN_TRIGGER_KEY'))) {
    return reply(401, { ok: false, error: 'Unauthorized' });
  }

  const authErr = await requireServiceRoleOrAdmin(req, async (userClient, callerId) => {
    if (callerId === userId.toLowerCase()) return true;
    const { data } = await userClient.from('users').select('is_admin').eq('id', callerId).maybeSingle();
    return data?.is_admin === true;
  });
  if (authErr) {
    return new Response(authErr.body, {
      status: authErr.status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  try {
    const result = await eraseAccount(admin, userId.toLowerCase());
    // No user id or address in the log: error entries are also sent to Sentry
    if (result.log) await logError('erase-account', 'error', `erasure failed at step ${result.log.step}`, result.log);
    return reply(result.status, result.body);
  } catch (e) {
    await logError('erase-account', 'error', 'erasure failed unexpectedly', {});
    return reply(500, { ok: false, error: e instanceof Error ? e.message : 'Unexpected error' });
  }
});
