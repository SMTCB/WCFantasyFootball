// The test build runs in demo mode: the UI shows a fixed demo user, but
// supabase-js still sends whatever session sits in localStorage. League rows are
// readable only by signed-in members (of the league or its Clubhouse), so a UI
// test that opens a league has to carry a seeded member's session.

import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-target.js';

// supabase/seed.sql: commissioner of both seeded leagues.
const MEMBER = { email: 'e2e_a@fantasykit.test', password: 'E2ePass!99' };

let sessionPromise = null; // one sign-in per worker (local auth is rate-limited)

async function fetchSession() {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data, error } = await client.auth.signInWithPassword(MEMBER);
  if (error || !data?.session) throw new Error(`sign-in failed for ${MEMBER.email}: ${error?.message}`);
  return data.session;
}

export async function signInAsMember(page) {
  sessionPromise ??= fetchSession();
  const session = await sessionPromise;
  const projectRef = SUPABASE_URL.match(/\/\/([^.]+)\./)?.[1] ?? 'sssmvihxtqtohisghjet';
  await page.addInitScript(({ k, v }) => { localStorage.setItem(k, v); }, {
    k: `sb-${projectRef}-auth-token`,
    v: JSON.stringify(session),
  });
}
