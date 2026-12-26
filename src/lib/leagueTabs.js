// The tabs of the league screen. The address decides which one is open (?tab=).

// Names from before the screen was rearranged; old links still use them.
const OLD_NAMES = {
  detail: 'table', leaderboard: 'table',
  // Matchweek, Live and the Squad page became My team (S30), the market a sheet on it (S31).
  matchweek: 'team', live: 'team', squad: 'team', market: 'team',
  betting_leaderboard: 'betting', commissioner: 'admin', auctions: 'trading',
};
const TABS = ['team', 'table', 'week', 'h2h', 'recap', 'market_report', 'bets', 'betting', 'trading', 'stats', 'admin'];

/** The tab an address asks for, or My team when this league or this person has no such tab. */
export function leagueTab(asked, { isAdmin = false, h2h = false } = {}) {
  const tab = OLD_NAMES[asked] ?? asked;
  if (!TABS.includes(tab) || (tab === 'admin' && !isAdmin)) return 'team';
  return tab === 'h2h' && !h2h ? 'table' : tab;
}

/** Where a notice of a league leads. */
export function noticeTab(type) {
  if (type === 'wishlist_draft_done') return 'market';
  if (type.startsWith('wishlist')) return 'wishlist'; // a page of its own
  if (type.startsWith('trade')) return 'trading';
  return type.startsWith('bet') ? 'bets' : 'team';
}
