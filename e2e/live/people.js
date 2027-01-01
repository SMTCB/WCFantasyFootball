// Who the live battery may act as, and how it cleans up. It holds the TEST_ people's password and
// nothing else: no admin key. So the database's own row rules stop it touching anyone else's data.
import { expect, devices } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

export const CLUBHOUSE = 'TEST_Clubhouse';
export const LEAGUE_PREFIX = 'TEST_auto_';
export const HELLO = 'Hello from the tests ';
const EMAILS = { TEST_Ana: 'test_ana@clubhouse.test', TEST_Ben: 'test_ben@clubhouse.test' };

export function requireSettings() {
  for (const name of ['LIVE_URL', 'TEST_PEOPLE_PASSWORD']) {
    if (!process.env[name]) throw new Error(`${name} is not set. See docs/testing/LIVE_BATTERY.md (live site) or run npm run test:e2e:local -- season`);
  }
}

// A signed-out browser of their own, which also notes every crash and every refused database call.
export async function openBrowserFor(browser, name, contextOptions) {
  const context = await browser.newContext(contextOptions);
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (bypass) {
    // Sets a cookie. A header on every request would also be sent to Supabase.
    await context.request.get('/', { headers: { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'true' } });
  }
  const page = await context.newPage();
  const person = { name, page, context, problems: [], api: null };
  // Said at once as well: a test that then waits for the page fails with "timeout", which explains nothing.
  const crashed = why => {
    person.problems.push(`${name}: the page crashed: ${why}`);
    console.log(`${name}: the page crashed: ${why}`);
  };
  page.on('pageerror', e => {
    // How the iPhone's browser reports a request that was cut off by leaving the screen: not a fault, see below.
    if (/ due to access control checks\.$/.test(e.message)) return;
    crashed(e.message);
  });
  // The app catches its own crashes and shows "Something went wrong": the browser never reports those.
  page.on('console', m => { if (m.type() === 'error' && m.text().startsWith('[ErrorBoundary]')) crashed(m.text().slice(0, 400)); });
  page.on('request', r => {
    const key = r.headers().apikey;
    if (key && !person.api) person.api = { url: new URL(r.url()).origin, key };
  });
  page.on('response', r => {
    if (r.status() >= 400 && /\/(rest|auth|functions)\/v1\//.test(r.url())) {
      person.problems.push(`${name}: ${r.status()} from ${new URL(r.url()).pathname}`);
    }
  });
  page.on('requestfailed', r => {
    // Leaving a screen cancels its unfinished requests; that is not a fault.
    if (/\/functions\/v1\//.test(r.url()) && r.failure()?.errorText !== 'net::ERR_ABORTED') {
      person.problems.push(`${name}: could not reach ${new URL(r.url()).pathname}: ${r.failure()?.errorText}`);
    }
  });
  return person;
}

// Ana on a computer, Ben on a phone, both signed out. In the weekly iPhone run both use Safari's engine.
export async function openAnaAndBen(browser, info) {
  const iphone = process.env.E2E_BROWSER === 'iphone';
  const open = (name, device) => {
    const { defaultBrowserType: _, ...screen } = devices[device];
    return openBrowserFor(browser, name, { ...screen, baseURL: info.project.use.baseURL });
  };
  return [
    await open('TEST_Ana', iphone ? 'Desktop Safari' : 'Desktop Chrome'),
    await open('TEST_Ben', iphone ? 'iPhone 14' : 'Pixel 7'),
  ];
}

// Opens the site, and says so plainly if something else answers instead of it.
export async function openSite(person) {
  await person.page.goto('/');
  const at = new URL(person.page.url()).host;
  if (at !== new URL(process.env.LIVE_URL).host) {
    throw new Error(at.endsWith('vercel.com')
      ? 'Vercel asked for its own login before showing the site. Add or renew VERCEL_AUTOMATION_BYPASS_SECRET, see docs/testing/LIVE_BATTERY.md'
      : `The site sent the browser to ${at} instead`);
  }
}

export async function typeLogin(person, password) {
  await person.page.fill('#auth-signin-email', EMAILS[person.name]);
  await person.page.fill('#auth-signin-password', password);
  await person.page.locator('#auth-panel-signin button[type=submit]').click();
}

export async function signIn(person) {
  await openSite(person);
  await typeLogin(person, process.env.TEST_PEOPLE_PASSWORD);
  const skip = person.page.getByText('Skip intro');
  await skip.click();
  await expect(skip).toHaveCount(0); // the choice is saved when the intro has faded out
  await expect(person.page.getByRole('link', { name: 'Home' }).first()).toBeVisible();
}

// Free coins, as shown on the Bets screen (a pill on the phone, a card on the desktop).
export async function coins(person) {
  const shown = person.page.getByLabel('Your coins');
  await expect(shown).toHaveText(/\d/); // a dash until they are read
  const text = await shown.innerText();
  return Number(text.match(/\d[\d.,]*/)[0].replace(/\D/g, ''));
}

// The database with Ana's own rights, as the app has them.
async function databaseAs(ana) {
  const token = await ana.page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k));
    return key ? JSON.parse(localStorage.getItem(key)).access_token : null;
  });
  if (!token || !ana.api) throw new Error('Ana is not signed in');
  return createClient(ana.api.url, ana.api.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

// Whether the calendar has a round of this league that still has to start. Not between the last one and the next draw.
export async function roundToCome(ana, league) {
  const db = await databaseAs(ana);
  const { data: [{ tournament_id }] } = await db.from('leagues').select('tournament_id').eq('name', league).throwOnError();
  const { data } = await db.from('matchday_deadlines').select('matchday_id').eq('tournament_id', tournament_id).gt('deadline_at', new Date().toISOString()).throwOnError();
  return data.length > 0;
}

// Removes this run's league, and any a crashed run left behind, through a database function that
// only TEST_ accounts can use and only on TEST_auto_ leagues they made (migrations 328 and 357).
export async function removeLeague(ana, name) {
  const db = await databaseAs(ana);
  // A message is still there if the run failed before deleting it. The row rules only let her delete her own.
  const said = await db.from('clubhouse_messages').delete().like('content', `${HELLO}%`);
  const { data, error } = await db.rpc('clean_up_my_test_run', { p_name: name });
  if (error) throw new Error(`The test league ${name} was NOT removed: ${error.message}`);
  if (said.error) throw new Error(`The test message was NOT removed: ${said.error.message}`);
  return data;
}
