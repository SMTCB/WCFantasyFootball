import { ordinal } from './ordinal';

// "3rd of 8 · 412 pts · 6 behind Sam" for a league card. Leaders show their lead.
export function standingText(p) {
  const head = p.size > 1 ? `${ordinal(p.rank)} of ${p.size}` : 'Only entry';
  const parts = [head, `${p.total} pts`];
  if (p.rank === 1 && p.below) parts.push(`${p.total - p.below.total} clear of ${p.below.name}`);
  else if (p.above) parts.push(`${p.above.total - p.total} behind ${p.above.name}`);
  return parts.join(' · ');
}

// The line under a clubhouse name: how you are doing across its leagues.
export function clubhouseLine(summary) {
  if (!summary.total) return null;
  const { leading, contested, closest, best } = summary;
  let line;
  if (leading > 0) line = `You lead ${leading} of ${contested} ${contested === 1 ? 'league' : 'leagues'}`;
  else if (best && best.size > 1) line = `You're ${ordinal(best.rank)} in ${best.leagueName}`;
  else return null;
  if (closest) line += closest.gap === 0 ? ` · level with ${closest.other}` : ` · ${closest.gap} pts ${closest.dir} ${closest.other}`;
  return line;
}

// What a notice in the bell says. Null: it brings its own headline.
export function noticeText(n, members) {
  const about = n.payload?.question ?? '';
  if (n.type === 'result_needed') return `Say who won: ${about}`;
  if (n.type === 'dispute' || n.type === 'arbitration_needed') return `They do not agree on the result, you decide: ${about}`;
  const who = members.find(m => m.user_id === n.payload?.actor_id)?.username ?? 'A member';
  if (n.type === 'friend_joined') return `${who} joined the Clubhouse`;
  if (n.type === 'bet_offered') return `${who} offers you a bet: ${about}`;
  if (n.type === 'friend_took_bet') return `${who} took your bet: ${about}`;
  if (n.type === 'friend_reacted') return `${who} reacted ${n.payload?.emoji ?? ''} to your message`;
  return null;
}
