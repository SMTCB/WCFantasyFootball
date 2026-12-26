import { useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';

// Calls `refresh(true)` shortly after one of these tables changes. `true` means quiet: the screen
// keeps what it shows until the new data is there. Changes that come together (a bet that settles
// touches several rows) give one refresh. Pass no name to listen to nothing.
//   changes: [{ table, event?, filter? }]
export function useLiveUpdates(name, changes, refresh) {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; });

  const wanted = JSON.stringify(changes);
  useEffect(() => {
    if (!name) return;
    let timer = null;
    const soon = () => { timer ??= setTimeout(() => { timer = null; latest.current(true); }, 400); };
    // The random end keeps two screens that listen to the same thing from sharing a channel.
    const channel = supabase.channel(`${name}:${Math.random().toString(36).slice(2)}`);
    for (const change of JSON.parse(wanted)) {
      channel.on('postgres_changes', { event: '*', schema: 'public', ...change }, soon);
    }
    // A screen can open before the sign-in is loaded. Joining then would be as a stranger, who gets nothing.
    let gone = false;
    supabase.realtime.setAuth().catch(() => {}).then(() => { if (!gone) channel.subscribe(); });
    return () => { gone = true; clearTimeout(timer); supabase.removeChannel(channel); };
  }, [name, wanted]);
}
