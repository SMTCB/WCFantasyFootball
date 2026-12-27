import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './useAuth';

export function useClubhouseChat(channelId) {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const userMetaCache = useRef({});
  const deleted = useRef(new Set()); // a history or live notice from before the deletion must not bring one back

  const resolveUsername = useCallback(async (userId) => {
    if (userMetaCache.current[userId]) return userMetaCache.current[userId];
    const { data } = await supabase.from('users').select('username').eq('id', userId).maybeSingle();
    const name = data?.username ?? '?';
    if (userId) userMetaCache.current[userId] = name;
    return name;
  }, []);

  const fetchMessages = useCallback(async () => {
    if (!channelId) { setMessages([]); return; }
    setLoading(true);
    setFailed(false);
    try {
      const { data, error } = await supabase
        .from('clubhouse_messages')
        .select('id, user_id, content, created_at, kind, bet_ref')
        .eq('channel_id', channelId)
        .is('thread_id', null)
        .order('created_at', { ascending: false }) // the newest hundred, turned round below
        .limit(100);
      if (error) throw error;
      const newestLast = [...data].reverse();

      const uncachedIds = [...new Set(newestLast.map(m => m.user_id).filter(id => id && !userMetaCache.current[id]))];
      if (uncachedIds.length > 0) {
        const { data: users } = await supabase.from('users').select('id, username').in('id', uncachedIds);
        (users ?? []).forEach(u => { userMetaCache.current[u.id] = u.username ?? '?'; });
      }

      setMessages(newestLast.filter(m => !deleted.current.has(m.id)).map(m => ({
        id: m.id,
        userId: m.user_id,
        username: userMetaCache.current[m.user_id] ?? '?',
        content: m.content,
        createdAt: m.created_at,
        isOwn: m.user_id === user?.id,
        kind: m.kind,
        betRef: m.bet_ref,
      })));
    } catch (err) {
      console.error('useClubhouseChat: fetchMessages failed', err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [channelId, user?.id]);

  // The same message can come from the history, from sending it and over the live connection.
  const addMessage = useCallback(async (msg) => {
    const username = await resolveUsername(msg.user_id);
    setMessages(prev => (deleted.current.has(msg.id) || prev.some(m => m.id === msg.id) ? prev : [...prev, {
      id: msg.id,
      userId: msg.user_id,
      username,
      content: msg.content,
      createdAt: msg.created_at,
      isOwn: msg.user_id === user?.id,
      kind: msg.kind,
      betRef: msg.bet_ref,
    }]));
  }, [resolveUsername, user?.id]);

  useEffect(() => {
    fetchMessages();
    if (!channelId) return;

    const ch = supabase
      .channel(`clubhouse-msgs-${channelId}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'clubhouse_messages',
        filter: `channel_id=eq.${channelId}`,
      }, ({ new: msg }) => {
        if (!msg.thread_id) addMessage(msg); // bet-thread messages stay out of the Room stream
      })
      .subscribe();

    return () => { supabase.removeChannel(ch); };
  }, [channelId, fetchMessages, addMessage]);

  const sendMessage = useCallback(async (content) => {
    if (!channelId || !content.trim() || !user?.id) return;
    const { data, error } = await supabase
      .from('clubhouse_messages')
      .insert({ channel_id: channelId, user_id: user.id, content: content.trim() })
      .select('id, user_id, content, created_at, kind, bet_ref')
      .single();
    if (error) throw error;
    await addMessage(data); // the live connection may be down
  }, [channelId, user?.id, addMessage]);

  const deleteMessage = useCallback(async (messageId) => {
    const { error } = await supabase.from('clubhouse_messages').delete().eq('id', messageId);
    if (error) throw error;
    deleted.current.add(messageId);
    setMessages(prev => prev.filter(m => m.id !== messageId));
  }, []);

  return { messages, loading, failed, retry: fetchMessages, sendMessage, deleteMessage };
}
