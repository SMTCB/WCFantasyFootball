// News of a league as the database stores it (gazette_entries): what to call it, and what it says.
const ENTRY_META = {
  draft_report:          { filter: 'GAME',   badge: 'DRAFT',      color: 'var(--gold-text)' },
  wishlist_draft_report: { filter: 'GAME',   badge: 'WISHLIST',   color: 'var(--gold-text)' },
  breaking_news:         { filter: 'GAME',   badge: 'NEWS',       color: 'var(--danger)' },
  activity:              { filter: 'GAME',   badge: 'SCORES',     color: 'var(--positive)' },
  tennis_result:         { filter: 'GAME',   badge: 'TENNIS',     color: 'var(--positive)' },
  rank_change:           { filter: 'GAME',   badge: 'RANKS',      color: 'var(--accent)' },
  relaxation:            { filter: 'GAME',   badge: 'POOL',       color: 'var(--accent)' },
  cup_elimination:       { filter: 'GAME',   badge: 'CUP',        color: 'var(--danger)' },
  classified:            { filter: 'GAME',   badge: 'CLASSIFIED', color: 'var(--gold-text)' },
  auction_result:        { filter: 'TRADES', badge: 'AUCTION',    color: 'var(--positive)' },
  trade_result:          { filter: 'TRADES', badge: 'TRADE',      color: 'var(--accent)' },
  transfer:              { filter: 'TRADES', badge: 'TRANSFER',   color: 'var(--positive)' },
  p2p_challenge:         { filter: 'TRADES', badge: 'CHALLENGE',  color: 'var(--gold-text)' },
  p2p_result:            { filter: 'TRADES', badge: 'BET',        color: 'var(--gold-text)' },
};

/** Its label, colour and filter. A kind we do not know yet is shown in words, not as a code name. */
export const entryMeta = type =>
  ENTRY_META[type] ?? { filter: 'GAME', badge: (type ?? 'news').replaceAll('_', ' ').toUpperCase(), color: 'var(--mute)' };

/** The lines under a headline: a list, or the text of a list in older rows. */
export function parseBullets(raw) {
  let list = raw;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch { return []; }
  }
  return Array.isArray(list) ? list : [];
}

/** One line as text. Lines that only hold numbers for a report have none. */
export const bulletText = b => (typeof b === 'string' ? b : b?.text || null);

/** At most three posts of its admin per league; the entries come newest first. */
export function capBreakingNews(entries, max = 3) {
  const seen = {};
  return entries.filter(e => e.entry_type !== 'breaking_news' || (seen[e.league_id] = (seen[e.league_id] ?? 0) + 1) <= max);
}
