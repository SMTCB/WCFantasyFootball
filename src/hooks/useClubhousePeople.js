import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

/** The people of one Clubhouse. Throws when they cannot be read. */
export async function readClubhousePeople(circleId) {
  const { data, error } = await supabase.from('circle_members').select('user_id, role, joined_at, users(username)').eq('circle_id', circleId);
  if (error) throw error;
  return (data ?? []).map(m => ({ user_id: m.user_id, role: m.role, joined_at: m.joined_at, username: m.users?.username ?? '?' }));
}

const NOBODY = [];

export function useClubhousePeople(circleId) {
  const [read, setRead] = useState({}); // { circleId, people } or { circleId, failed }
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!circleId) return undefined;
    let alive = true;
    readClubhousePeople(circleId)
      .then(people => alive && setRead({ circleId, people }), () => alive && setRead({ circleId, failed: true }));
    return () => { alive = false; };
  }, [circleId, tries]);

  const retry = useCallback(() => setTries(n => n + 1), []);
  const mine = read.circleId === circleId ? read : {};
  return { people: mine.people ?? NOBODY, failed: !!mine.failed, retry };
}
