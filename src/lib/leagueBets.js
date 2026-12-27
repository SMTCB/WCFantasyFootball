// The kinds of bet a league admin can make, and the answers each one offers.
// `asks` says what the admin fills in: home_draw_away, home_away and margin need a match;
// yes_no, over_under and minutes can go without one; players: from the list; own_words: typed.

export const BET_GROUPS = [
  { key: 'match', label: 'MATCH', color: 'var(--paper)', icon: '⚽' },
  { key: 'stats', label: 'STATS', color: 'var(--gold-text)', icon: 'chart' },
  { key: 'players', label: 'PLAYERS', color: 'var(--accent)', icon: 'target' },
  { key: 'custom', label: 'CUSTOM', color: 'var(--mute)', icon: 'pencil' },
];

export const BET_TYPES = [
  // MATCH (12)
  { slug: 'match_result', label: 'Match Result', icon: '◈', category: 'match', asks: 'home_draw_away', question: 'Predict the result of this match.', needsFixture: true, scopeType: 'match' },
  { slug: 'first_team_score', label: 'First Team to Score', icon: 'bolt', category: 'match', asks: 'home_away', question: 'Which team scores first?', needsFixture: true, scopeType: 'match' },
  { slug: 'clean_sheet', label: 'Clean Sheet', icon: 'shield', category: 'match', asks: 'home_away', question: 'Pick a team to keep a clean sheet.', needsFixture: true, withNone: true, scopeType: 'match' },
  { slug: 'lead_at_halftime', label: 'Lead at Half-time', icon: 'clock', category: 'match', asks: 'home_draw_away', question: 'Who leads at half-time?', needsFixture: true, scopeType: 'match' },
  { slug: 'second_half_winner', label: 'Second Half Winner', icon: '▶', category: 'match', asks: 'home_draw_away', question: 'Who wins the second half?', needsFixture: true, scopeType: 'match' },
  { slug: 'winning_margin', label: 'Winning Margin', icon: 'ruler', category: 'match', asks: 'margin', question: 'What will the winning margin be?', needsFixture: true, scopeType: 'match' },
  { slug: 'most_corners_team', label: 'Most Corners — Team', icon: '⌒', category: 'match', asks: 'home_away', question: 'Which team wins the corner count?', needsFixture: true, scopeType: 'match' },
  { slug: 'penalty_in_match', label: 'Penalty in the Match', icon: 'whistle', category: 'match', asks: 'yes_no', question: 'Will there be a penalty in this match?', scopeType: 'match' },
  { slug: 'red_card_in_match', label: 'Red Card in the Match', icon: 'card-red', category: 'match', asks: 'yes_no', question: 'Will there be a red card in this match?', scopeType: 'match' },
  { slug: 'btts', label: 'Both Teams to Score', icon: '◉', category: 'match', asks: 'yes_no', question: 'Will both teams score?', scopeType: 'match' },
  { slug: 'btts_first_half', label: 'BTTS — 1st Half', icon: '◉', category: 'match', asks: 'yes_no', question: 'Will both teams score in the first half?', scopeType: 'match' },
  { slug: 'comeback_win', label: 'Comeback Win', icon: '↩', category: 'match', asks: 'yes_no', question: 'Will a team win after going behind?', scopeType: 'match' },
  // STATS (8)
  { slug: 'goals_ou', label: 'Goals O/U', icon: '≷', category: 'stats', asks: 'over_under', question: 'Over or under {line} goals?', scopeType: 'match' },
  { slug: 'first_half_goals_ou', label: '1st Half Goals O/U', icon: '≷', category: 'stats', asks: 'over_under', question: 'Over or under {line} goals in the first half?', scopeType: 'match' },
  { slug: 'shots_on_target_ou', label: 'Shots on Target O/U', icon: '≷', category: 'stats', asks: 'over_under', question: 'Over or under {line} shots on target?', scopeType: 'match' },
  { slug: 'total_corners_ou', label: 'Total Corners O/U', icon: '≷', category: 'stats', asks: 'over_under', question: 'Over or under {line} total corners?', scopeType: 'match' },
  { slug: 'card_count_ou', label: 'Card Count O/U', icon: '≷', category: 'stats', asks: 'over_under', question: 'Over or under {line} total cards?', scopeType: 'match' },
  { slug: 'total_offsides_ou', label: 'Total Offsides O/U', icon: '≷', category: 'stats', asks: 'over_under', question: 'Over or under {line} offsides?', scopeType: 'match' },
  { slug: 'total_subs_ou', label: 'Total Substitutions O/U', icon: '≷', category: 'stats', asks: 'over_under', question: 'Over or under {line} substitutions?', scopeType: 'match' },
  { slug: 'goal_interval', label: 'Goal Interval', icon: 'alarm', category: 'stats', asks: 'minutes', question: 'In which 15-minute window will the first goal be scored?', scopeType: 'match' },
  // PLAYERS (4)
  { slug: 'top_scorer', label: 'Top Scorer', icon: 'target', category: 'players', asks: 'players', question: 'Who will score the most goals this matchday?', defaultPos: 'FWD', scopeType: 'matchday' },
  { slug: 'anytime_goalscorer', label: 'Anytime Goalscorer', icon: '⚽', category: 'players', asks: 'players', question: 'Pick a player to score in this match.', defaultPos: 'FWD', scopeType: 'match' },
  { slug: 'yellow_card', label: 'Player — Yellow Card', icon: 'card-yellow', category: 'players', asks: 'players', question: 'Pick a player to receive a yellow card.', defaultPos: 'ALL', allPositions: true, scopeType: 'match' },
  { slug: 'man_of_match', label: 'Man of the Match', icon: '★', category: 'players', asks: 'players', question: 'Who will be the standout player?', defaultPos: 'ALL', allPositions: true, scopeType: 'match' },
  // CUSTOM (1)
  { slug: 'free_bet', label: 'Free Bet', icon: 'pencil', category: 'custom', asks: 'own_words', question: 'Custom question — write your own options.', scopeType: 'tournament' },
];

export const typeOf = slug => BET_TYPES.find(t => t.slug === slug);

const option = (key, label) => ({ key, label, meta: {} });
const MINUTES = [['0_15', '0 – 15 min'], ['16_30', '16 – 30 min'], ['31_45', '31 – 45+ min'], ['46_60', '46 – 60 min'], ['61_75', '61 – 75 min'], ['76_90', '76 – 90+ min']];

/** The answers people can pick. Empty while something is missing. */
export function answersOf(type, { match, line, players, words }) {
  const of = (end, label) => option(`${match.id}_${end}`, label);
  switch (type.asks) {
    case 'home_draw_away':
      return match ? [of('home', `${match.home_team} Win`), of('draw', 'Draw'), of('away', `${match.away_team} Win`)] : [];
    case 'home_away':
      return match ? [of('home', match.home_team), of('away', match.away_team), ...(type.withNone ? [option('none', 'None (no clean sheet)')] : [])] : [];
    case 'margin':
      return match ? [
        ...['1', '2', '3+'].map(n => of(`h${n.replace('+', 'p')}`, `${match.home_team} by ${n}`)),
        of('d', 'Draw'),
        ...['1', '2', '3+'].map(n => of(`a${n.replace('+', 'p')}`, `${match.away_team} by ${n}`)),
      ] : [];
    case 'yes_no': return [option('yes', 'Yes'), option('no', 'No')];
    case 'over_under': {
      const n = parseFloat(line);
      return Number.isNaN(n) ? [] : [option(`over_${n}`, `Over ${n}`), option(`under_${n}`, `Under ${n}`)];
    }
    case 'minutes': return MINUTES.map(([key, label]) => option(key, label));
    case 'players': return players;
    default: return words.map(w => w.trim()).filter(Boolean).map((w, i) => option(`opt_${i}`, w));
  }
}

const versus = match => `${match.home_team} vs ${match.away_team}`;
export const titleFor = (type, match) => (match ? versus(match) : type.label);
export const questionFor = (type, match, line) => type.question.replace('{line}', line || '?') + (match ? ` (${versus(match)})` : '');

/** Everything that still stands in the way, in the words shown above the button. */
export function whatIsMissing(type, { match, line, answers, deadline, startsAt, title, reward }) {
  const wholeRound = type.scopeType === 'matchday';
  const labels = answers.map(a => a.label.toLowerCase());
  return [
    !deadline && 'Set a deadline',
    deadline && startsAt && new Date(deadline) > new Date(startsAt) && (wholeRound ? 'Picks must close before the first match' : 'Set the deadline before the match starts'),
    wholeRound && startsAt === null && 'No matches between these dates',
    !title.trim() && 'Add a title',
    !(Number(reward) > 0) && 'Set a reward above 0',
    type.needsFixture && !match && 'Select a match',
    type.asks === 'players' && answers.length < 2 && 'Select at least 2 players',
    type.asks === 'own_words' && (answers.length < 2 ? 'Add at least 2 options' : new Set(labels).size < labels.length && 'Two options are the same'),
    type.asks === 'over_under' && Number.isNaN(parseFloat(line)) && 'Enter a valid line',
  ].filter(Boolean);
}

/** The matches to offer: all of the coming round, and those of the running one that start in an hour or more. */
export function matchesToOffer(matches, { next, current }, now = Date.now()) {
  return matches.filter(m => m.matchday_id === next?.matchday_id
    || (m.matchday_id === current?.matchday_id && new Date(m.kickoff_at).getTime() >= now + 36e5));
}
