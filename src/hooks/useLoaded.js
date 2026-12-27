import { useEffect, useRef, useState } from 'react';

// The rows of a database call. A call that failed must not look like one that found nothing.
export async function rows(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// What `load` found for `key`. An answer that comes after the key has changed is dropped, so it never shows
// under something else. Returns { data, error, retry }; both are empty while it loads. No key: nothing to load.
export function useLoaded(key, load) {
  const [tries, setTries] = useState(0);
  const [found, setFound] = useState({});
  const latest = useRef(load);
  useEffect(() => { latest.current = load; });
  const id = key ? `${key}#${tries}` : null;

  useEffect(() => {
    if (!id) return undefined;
    let gone = false;
    const done = answer => { if (!gone) setFound({ id, ...answer }); };
    latest.current().then(data => done({ data }), error => { console.error(`${key}:`, error); done({ error }); });
    return () => { gone = true; };
  }, [id, key]);

  const mine = id && found.id === id ? found : {};
  return { data: mine.data ?? null, error: mine.error ?? null, retry: () => setTries(n => n + 1) };
}
