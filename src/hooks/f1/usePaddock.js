import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useSport } from '../../context/SportContext';
import { useClubhouseContext } from '../../context/ClubhouseContext';
import { groupsHere } from '../../lib/groupsHere';

export function usePaddock() {
  const { activePaddockId, setActivePaddockId } = useSport();
  const { activeCircleId } = useClubhouseContext();
  const [myPaddocks, setMyPaddocks] = useState([]);
  const [links, setLinks] = useState([]);
  // The group chosen by now: a link can choose one while the list is still on its way.
  const chosen = useRef(activePaddockId);
  useEffect(() => { chosen.current = activePaddockId; }, [activePaddockId]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchMyPaddocks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [{ data, error: err }, linked] = await Promise.all([
        supabase.rpc('get_my_paddocks'),
        supabase.from('circle_paddocks').select('circle_id, paddock_id'),
      ]);
      if (err) throw err;
      setLinks(linked.data ?? []);
      setMyPaddocks(data ?? []);
      // When the active paddock is gone, take one of the newest season that is not archived
      // (B-13-F1).
      if (data?.length > 0) {
        const stillExists = data.some(p => p.paddock_id === chosen.current);
        if (!stillExists) setActivePaddockId([...data].sort((a, b) => a.archived - b.archived || b.season - a.season)[0].paddock_id);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [activePaddockId, setActivePaddockId]);

  useEffect(() => { fetchMyPaddocks(); }, [fetchMyPaddocks]);

  const createPaddock = useCallback(async (name, circleId = null) => {
    const { data, error: err } = await supabase.rpc('create_paddock', {
      p_name: name,
      p_circle_id: circleId,
    });
    if (err) throw err;
    setActivePaddockId(data);
    await fetchMyPaddocks();
    return data;
  }, [fetchMyPaddocks, setActivePaddockId]);

  const joinPaddockByCode = useCallback(async (code) => {
    const { data, error: err } = await supabase.rpc('join_paddock_by_code', { p_code: code.trim().toUpperCase() });
    if (err) throw err;
    setActivePaddockId(data);
    await fetchMyPaddocks();
    return data;
  }, [fetchMyPaddocks, setActivePaddockId]);

  // A group of one of my Clubhouses that I am not in: a link leads to it, and then it can be joined.
  const toJoin = id => (loading || myPaddocks.some(p => p.paddock_id === id) ? undefined : links.find(l => l.paddock_id === id));
  const activePaddock = myPaddocks.find(p => p.paddock_id === activePaddockId) ?? null;

  return {
    myPaddocks,
    here: groupsHere(myPaddocks, 'paddock_id', links, activeCircleId, activePaddockId),
    activeCircleId,
    toJoin,
    activePaddock,
    activePaddockId,
    setActivePaddockId,
    createPaddock,
    joinPaddockByCode,
    loading,
    error,
    refresh: fetchMyPaddocks,
  };
}
