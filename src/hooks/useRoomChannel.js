import { supabase } from '../lib/supabase';
import { rows, useLoaded } from './useLoaded';

// The channel behind the Room: the default one, other channels are no longer shown (C-07).
export function useRoomChannel(circleId) {
  const { data, error, retry } = useLoaded(circleId, async () => {
    const channels = await rows(supabase.from('clubhouse_channels').select('id, is_default, created_at')
      .eq('circle_id', circleId).order('created_at', { ascending: true }));
    return (channels.find(c => c.is_default) ?? channels[0])?.id ?? 'none';
  });
  return { channelId: data === 'none' ? null : data, loading: !!circleId && !data && !error, failed: !!error, retry };
}
