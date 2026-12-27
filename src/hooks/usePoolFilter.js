import { useMemo, useState } from 'react';
import { clubsOf, poolFor } from '../lib/draftList';

const EVERYONE = { position: 'ALL', clubs: new Set(), search: '' };

/** The players I can still put on my list, and what I am looking for. `taken`: ids that are on it, or mine. */
export function usePoolFilter(players, taken) {
  const [filters, setFilters] = useState(EVERYONE);
  const clubs = useMemo(() => clubsOf(players), [players]);
  const pool = useMemo(() => poolFor(players, taken, filters), [players, taken, filters]);
  return { pool, bar: { clubs, filters, change: next => setFilters(f => ({ ...f, ...next })) } };
}
