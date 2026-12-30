import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useSport } from '../../context/SportContext';
import { useClubhouseContext } from '../../context/ClubhouseContext';
import { groupsHere } from '../../lib/groupsHere';

/**
 * @param {{joinable?: boolean}} [options] - joinable: this screen offers to join the chosen group (`toJoin`),
 *   so a group of my Clubhouse that I am not in stays chosen. Elsewhere one of my own takes its place.
 */
export function usePlayerBox({ joinable = false } = {}) {
  const { activePlayerBoxId, setActivePlayerBoxId } = useSport();
  const { activeCircleId } = useClubhouseContext();
  const [myBoxes, setMyBoxes] = useState([]);
  const [links, setLinks] = useState([]);
  // The group chosen by now: a link can choose one while the list is still on its way.
  const chosen = useRef(activePlayerBoxId);
  useEffect(() => { chosen.current = activePlayerBoxId; }, [activePlayerBoxId]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchMyBoxes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [{ data, error: err }, linked] = await Promise.all([
        supabase.rpc('get_my_player_boxes'),
        supabase.from('circle_player_boxes').select('circle_id, player_box_id'),
      ]);
      if (err) throw err;
      setLinks(linked.data ?? []);
      const boxes = data ?? [];
      setMyBoxes(boxes);
      // When the active box is gone, take one of the newest season that is not archived
      // (B-13-TENNIS).
      if (boxes.length > 0) {
        const stillExists = boxes.some(b => b.player_box_id === chosen.current)
          || (joinable && (linked.data ?? []).some(l => l.player_box_id === chosen.current));
        if (!stillExists) setActivePlayerBoxId([...boxes].sort((a, b) => a.archived - b.archived || b.season_year - a.season_year)[0].player_box_id);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [activePlayerBoxId, setActivePlayerBoxId, joinable]);

  useEffect(() => { fetchMyBoxes(); }, [fetchMyBoxes]);

  const createPlayerBox = useCallback(async (name, circleId = null) => {
    const { data, error: err } = await supabase.rpc('create_player_box', {
      p_name: name,
      p_circle_id: circleId,
    });
    if (err) throw err;
    const newId = data?.player_box_id ?? data;
    setActivePlayerBoxId(newId);
    await fetchMyBoxes();
    return newId;
  }, [fetchMyBoxes, setActivePlayerBoxId]);

  const joinByCode = useCallback(async (code) => {
    const { data, error: err } = await supabase.rpc('join_player_box_by_code', {
      p_invite_code: code.trim().toUpperCase(),
    });
    if (err) throw err;
    const newId = data?.player_box_id ?? data;
    setActivePlayerBoxId(newId);
    await fetchMyBoxes();
    return newId;
  }, [fetchMyBoxes, setActivePlayerBoxId]);

  const activeBox = myBoxes.find(b => b.player_box_id === activePlayerBoxId) ?? null;

  const toJoin = joinable && !loading && !activeBox ? links.find(l => l.player_box_id === activePlayerBoxId) : undefined;

  return {
    myBoxes,
    toJoin,
    here: groupsHere(myBoxes, 'player_box_id', links, activeCircleId, activePlayerBoxId),
    activeCircleId,
    activeBox,
    activePlayerBoxId,
    setActivePlayerBoxId,
    createPlayerBox,
    joinByCode,
    loading,
    error,
    refresh: fetchMyBoxes,
  };
}
