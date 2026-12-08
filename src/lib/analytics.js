import { supabase } from './supabase';

/**
 * track(event, props): the one place product events go through (J-09, CODE-5).
 * Writes a row to product_events for the signed-in user. A failure (signed out, table
 * not there yet) must never break the screen the user is on, so this never rejects:
 * it resolves true when the row was stored and false otherwise.
 */
export function track(event, props = {}) {
  console.info('[event]', event, props);
  return supabase.from('product_events').insert({ event, props })
    .then(({ error }) => {
      if (error) console.info('[event] not stored:', error.message);
      return !error;
    }, () => false);
}

const pendingOpens = new Set();

/** One app_open per person per device per UTC day, so return visits can be counted. */
export async function trackAppOpenOncePerDay(userId) {
  const key = `clubhouse_last_open:${userId}`;
  const today = new Date().toISOString().slice(0, 10);
  try {
    if (localStorage.getItem(key) === today || pendingOpens.has(key)) return;
    pendingOpens.add(key);
    // Marked only once stored, so a failed save is retried on the next return.
    if (await track('app_open')) localStorage.setItem(key, today);
  } catch { /* storage unavailable: skip */ }
  pendingOpens.delete(key);
}
