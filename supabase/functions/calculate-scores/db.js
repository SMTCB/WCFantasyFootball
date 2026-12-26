// The database, the error log and careful reading, shared by the files of this function.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logError as _logError } from '../_shared/log.ts';

export const supabase = createClient(
  Deno.env.get('SUPABASE_URL'),
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
);

export const logError = (severity, message, context = {}) => _logError('calculate-scores', severity, message, context);

// Defensive paging for round-wide reads: PostgREST truncates silently at max_rows
// (10,000 on this project), and a partial read would freeze a partial total.
// Returns null on any page error so callers can abort instead.
export async function fetchAllRows(buildQuery, pageSize = 1000) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await buildQuery().order('id').range(from, from + pageSize - 1);
    if (error) {
      console.error('fetchAllRows page error:', JSON.stringify(error));
      await logError('error', 'paged read failed', { from, error });
      return null;
    }
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}
