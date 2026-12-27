// What the Room shows, in which order, and how long ago something was.
export function timeAgo(iso) {
  const diff = (Date.now() - new Date(iso)) / 1000;
  if (diff < 60)    return `${Math.max(0, Math.floor(diff))}s`;
  if (diff < 3600)  return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

// Newspaper editions and activity results (GW result, news...) are pinned at the top,
// newest first (owner 2026-12-09); the chat below stays oldest first.
const PINNED_MAX = 4;
const isNews = i => i.kind === 'activity' || (i.kind === 'member_activity' && i.betRef?.event === 'edition');

export function roomStream(messages, feed, members) {
  const names = new Map((members ?? []).map(m => [m.user_id, m.username]));
  const chat = messages.map(m => ({ ...m, username: names.get(m.userId) ?? (m.username && m.username !== '?' ? m.username : 'Member') }));
  const activity = (feed ?? []).map(e => ({ ...e, kind: 'activity', createdAt: e.created_at }));
  const all = [...chat, ...activity];
  const pinned = all.filter(isNews).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, PINNED_MAX);
  const top = new Set(pinned);
  return { pinned, stream: all.filter(i => !top.has(i)).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)) };
}
