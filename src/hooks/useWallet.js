import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveUpdates } from './useLiveUpdates';

export function useWallet(userId) {
  const [wallet, setWallet] = useState(null); // { balance, escrow, transactions }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchWallet = useCallback(async (quiet) => {
    if (!userId) { setLoading(false); return; }
    if (quiet !== true) setLoading(true);
    const { data, error: err } = await supabase.rpc('get_my_wallet');
    setError(err?.message ?? null);
    if (!err) setWallet(data);
    setLoading(false);
  }, [userId]);

  useEffect(() => { fetchWallet(); }, [fetchWallet]);

  useLiveUpdates(userId && `wallet:${userId}`, [{ table: 'coin_wallets', filter: `user_id=eq.${userId}` }], fetchWallet);

  return { wallet, loading, error, refetch: fetchWallet };
}
