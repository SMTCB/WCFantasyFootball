import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const asked = {}; // sport -> the answer, once per visit

/**
 * The season to show: that of the group, or without a group the one being played now.
 * Null until it is known.
 * @param {'f1'|'tennis'} sport
 * @param {number|undefined} groupSeason
 * @param {boolean} waiting - the groups are still loading
 */
export function useSeason(sport, groupSeason, waiting = false) {
  const [current, setCurrent] = useState(null);
  const ask = !groupSeason && !waiting;
  useEffect(() => {
    if (!ask) return;
    let here = true;
    asked[sport] ??= supabase.rpc('current_season', { p_sport: sport })
      .then(({ data }) => Number(data) || null, () => null);
    asked[sport].then(year => {
      if (!year) delete asked[sport]; // try again next time
      if (here) setCurrent(year ?? new Date().getFullYear());
    });
    return () => { here = false; };
  }, [sport, ask]);
  return groupSeason ?? (waiting ? null : current);
}
