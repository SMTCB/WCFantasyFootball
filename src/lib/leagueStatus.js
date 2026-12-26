// Which line the league screen shows about the draft or my squad: the most urgent one only.
const STARTERS = 11;
const FULL = 15;

/** What to say: { tone, text, go: [button, place] }, or null. `mySquad` is null when I have none. */
export function leagueStatus({ league, draft, mySquad, isAdmin, memberCount, onMyTeam, now = Date.now() }) {
  if (!league || !draft || mySquad === undefined) return null; // not loaded yet
  const isDraft = league.format === 'noduplicate';
  if (draft.open) {
    const hours = (draft.deadline - now) / 3_600_000;
    const go = ['Draft', 'draft'];
    if (hours < 24) return { tone: 'crit', go, text: `Draft closes in ${Math.max(0, Math.floor(hours))}h — submit your ranked list now` };
    if (hours < 48) return { tone: 'warn', go, text: `Draft closes in ${Math.floor(hours)}h — submit your ranked list` };
    return { tone: 'good', go, text: 'Draft is open — submit your ranked list' };
  }
  // My team shows the number of players and its own warnings.
  const countSquad = mySquad && !onMyTeam && (!isDraft || draft.mine);
  if (countSquad && mySquad.size < STARTERS) {
    return { tone: 'crit', go: ['My squad', 'team'], text: `Squad too small — ${mySquad.size}/${STARTERS} players. Need ${STARTERS - mySquad.size} more to field a starting XI.` };
  }
  if (draft.mine && !mySquad) return { tone: 'warn', go: ['Market', 'market'], text: 'No squad yet — head to the market to sign players.' };
  if (isAdmin && isDraft && !draft.deadline && !draft.done) {
    return { tone: 'warn', go: ['Admin', 'admin'], text: 'Draft league — set a draft deadline in the Admin tab to open submissions.' };
  }
  if (isAdmin && draft.deadline && !draft.mine) {
    const when = draft.deadline.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    return { tone: 'warn', go: ['Admin', 'admin'], text: `Draft submissions ${draft.listsSent}/${memberCount} managers${draft.deadline <= now ? ' — deadline passed, run the lottery when ready' : ` · deadline ${when}`}` };
  }
  if (countSquad && mySquad.size < FULL) {
    const empty = FULL - mySquad.size;
    return { tone: 'warn', go: ['My squad', 'team'], text: `Squad incomplete — ${mySquad.size}/${FULL} players. ${empty} empty slot${empty !== 1 ? 's' : ''}.` };
  }
  return null;
}
