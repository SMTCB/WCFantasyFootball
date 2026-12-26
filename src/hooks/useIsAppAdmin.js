import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './useAuth';

// The app admin enters results that count for everyone. Not the same as the owner of one league.
export function useIsAppAdmin() {
  const { user } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    if (!user?.id) return;
    let current = true;
    // The stored session is who the database sees; useAuth can hold the demo user.
    supabase.auth.getSession()
      .then(({ data }) => supabase.from('users').select('is_admin').eq('id', data?.session?.user?.id ?? user.id).maybeSingle())
      .then(({ data }) => { if (current) setIsAdmin(data?.is_admin === true); });
    return () => { current = false; };
  }, [user?.id]);
  return isAdmin;
}
