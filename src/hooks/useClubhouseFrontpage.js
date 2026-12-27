import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './useAuth';

export const FT_EMOJIS = ['🔥', '💀', '😂', '👑', '😤'];

// withArchive: also load the list of dates that have an edition (only the
// Frontrow tab needs it; the Clubhouse home card just shows today's headline).
// date: the edition to start on, today's when left out.
export function useClubhouseFrontpage(circleId, { withArchive = false, date = null } = {}) {
  const { user } = useAuth();
  const today = new Date().toISOString().split('T')[0];
  // null = live "today", so the page keeps following the date if left open.
  const [pickedDate,   setPickedDate]   = useState(null);
  const [archive,      setArchive]      = useState([]);
  const viewDate = pickedDate ?? today;
  const [edition,      setEdition]      = useState(null);
  const [failed,       setFailed]       = useState(false);
  const [reactions,    setReactions]    = useState([]);
  const [comments,     setComments]     = useState([]);
  const [loading,      setLoading]      = useState(!!circleId);
  const [refreshTick,  setRefreshTick]  = useState(0);

  useEffect(() => {
    if (!circleId) { setEdition(null); setReactions([]); setComments([]); return; }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      supabase.from('frontpage_editions').select('*').eq('circle_id', circleId).eq('edition_date', viewDate).maybeSingle(),
      supabase.from('frontpage_reactions').select('id, section_key, user_id, emoji').eq('circle_id', circleId).eq('edition_date', viewDate),
      supabase.from('frontpage_comments').select('id, section_key, user_id, text, created_at').eq('circle_id', circleId).eq('edition_date', viewDate).order('created_at', { ascending: true }),
    ]).then(([{ data: ed, error }, { data: rx }, { data: cm }]) => {
      if (cancelled) return;
      setFailed(!!error);
      setEdition(ed ?? null);
      setReactions(rx ?? []);
      setComments(cm ?? []);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [circleId, viewDate, refreshTick]);

  // Only dates that actually have an edition, newest first.
  useEffect(() => {
    if (!withArchive || !circleId) { setArchive([]); return; }
    let cancelled = false;
    supabase.from('frontpage_editions')
      .select('edition_date, edition_number')
      .eq('circle_id', circleId)
      .order('edition_date', { ascending: false })
      .limit(120)
      .then(({ data }) => { if (!cancelled) setArchive(data ?? []); });
    return () => { cancelled = true; };
  }, [withArchive, circleId, refreshTick]);

  const selectDate = useCallback((d) => {
    setPickedDate(d && d !== new Date().toISOString().split('T')[0] ? d : null);
  }, []);

  // Also when switching circles.
  useEffect(() => { selectDate(date); }, [circleId, date, selectDate]);

  const refresh = useCallback(() => {
    setRefreshTick(t => t + 1);
  }, []);

  const toggleReaction = useCallback(async (sectionKey, emoji) => {
    if (!user || !circleId || !edition) return;
    const existing = reactions.find(
      r => r.section_key === sectionKey && r.user_id === user.id && r.emoji === emoji
    );
    if (existing) {
      setReactions(prev => prev.filter(r => r.id !== existing.id));
      const { error } = await supabase.from('frontpage_reactions').delete().eq('id', existing.id);
      if (error) setReactions(prev => [...prev, existing]);
    } else {
      const tempId = `temp-${Date.now()}`;
      setReactions(prev => [...prev, { id: tempId, section_key: sectionKey, user_id: user.id, emoji }]);
      const { data, error } = await supabase
        .from('frontpage_reactions')
        .insert({ circle_id: circleId, edition_date: viewDate, section_key: sectionKey, user_id: user.id, emoji })
        .select('id')
        .single();
      if (error) {
        setReactions(prev => prev.filter(r => r.id !== tempId));
      } else if (data) {
        setReactions(prev => prev.map(r => r.id === tempId ? { ...r, id: data.id } : r));
      }
    }
  }, [user, circleId, viewDate, edition, reactions]);

  const getReactionCounts = useCallback((sectionKey) => {
    const counts = {};
    FT_EMOJIS.forEach(e => { counts[e] = 0; });
    reactions.filter(r => r.section_key === sectionKey).forEach(r => {
      counts[r.emoji] = (counts[r.emoji] ?? 0) + 1;
    });
    return counts;
  }, [reactions]);

  const isMyReaction = useCallback((sectionKey, emoji) => {
    if (!user) return false;
    return reactions.some(r => r.section_key === sectionKey && r.user_id === user.id && r.emoji === emoji);
  }, [user, reactions]);

  const addComment = useCallback(async (sectionKey, text) => {
    if (!user || !circleId || !edition) return { error: 'not_ready' };
    const { data, error } = await supabase
      .from('frontpage_comments')
      .insert({ circle_id: circleId, edition_date: viewDate, section_key: sectionKey, user_id: user.id, text })
      .select('id, section_key, user_id, text, created_at')
      .single();
    if (!error && data) setComments(prev => [...prev, data]);
    return { error };
  }, [user, circleId, viewDate, edition]);

  const deleteComment = useCallback(async (commentId) => {
    const { error } = await supabase.from('frontpage_comments').delete().eq('id', commentId);
    if (!error) setComments(prev => prev.filter(c => c.id !== commentId));
    return { error };
  }, []);

  const getComments = useCallback((sectionKey) => {
    return comments.filter(c => c.section_key === sectionKey);
  }, [comments]);

  return {
    edition,
    failed,
    loading,
    myId: user?.id,
    refresh,
    today,
    viewDate,
    isToday: viewDate === today,
    archive,
    selectDate,
    toggleReaction,
    getReactionCounts,
    isMyReaction,
    addComment,
    deleteComment,
    getComments,
    EMOJIS: FT_EMOJIS,
  };
}
