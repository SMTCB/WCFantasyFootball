// Pure helpers (no DB/network), tested in tests/unit/sync-filters.test.js.
//
// The data provider uses the same number for a competition every year. Every season is a tournament
// of its own here: the first one has the provider's number, later ones that number + the year they
// start in (digits only: the database checks that round names look like '15932027-r1').

const DAY = 86400_000;
const PLAYED_LATE = 14; // a final can move past the planned last day
const LONGEST_SEASON = 330;

/** The last moment a match can start and still be of this season; null when nothing is known yet. */
function limitOf({ starts_at, ends_at, firstKickoff }) {
  const start = firstKickoff ?? starts_at;
  if (!ends_at && !start) return Infinity;
  return (ends_at ? new Date(ends_at).getTime() : new Date(start).getTime() + LONGEST_SEASON * DAY) + PLAYED_LATE * DAY;
}

/**
 * Splits the provider's matches over the seasons we have.
 * @param seasons [{ forza_id, starts_at, ends_at, firstKickoff }]
 * @param storedIn { match id: forza_id } of what is already stored: a match never changes season
 * @returns {{ of: Record<string, object[]>, next: object[] }} next: matches of a season we do not have yet
 */
export function splitBySeason(matches, seasons, storedIn = {}) {
  const inOrder = seasons.map(s => ({ id: s.forza_id, limit: limitOf(s) })).sort((a, b) => a.limit - b.limit);
  const of = Object.fromEntries(inOrder.map(s => [s.id, []]));
  const next = [];
  for (const m of matches) {
    const kickoff = m.kickoff_at ? new Date(m.kickoff_at).getTime() : inOrder.at(-1).limit; // no date yet: the latest season
    const season = storedIn[m.id] ?? inOrder.find(s => kickoff <= s.limit)?.id;
    (season ? of[season] : next).push(m);
  }
  return { of, next };
}

/** The tournament row for a season that starts with these matches, made from the row of the last one. */
export function nextSeason(last, providerId, matches) {
  const first = new Date(Math.min(...matches.map(m => new Date(m.kickoff_at).getTime())));
  const year = first.getUTCFullYear();
  const [twoYears, oneYear] = [/20\d\d([-/])\d\d(\d\d)?/, /\b20\d\d\b/];
  const name = twoYears.test(last.name) ? last.name.replace(twoYears, (_, dash) => `${year}${dash}${String(year + 1).slice(2)}`)
    : oneYear.test(last.name) ? last.name.replace(oneYear, String(year)) : `${last.name} ${year}`;
  return {
    forza_id: `${providerId}${year}`,
    provider_tournament_id: providerId,
    name,
    slug: `${last.slug.replace(/-\d+$/, '')}-${year}`,
    environment: last.environment,
    provider: last.provider,
    sport_id: last.sport_id,
    sync_enabled: true,
    status: 'upcoming',
    available_for_league_creation: false, // players have no price yet
    starts_at: first.toISOString(),
    ends_at: new Date(first.getTime() + LONGEST_SEASON * DAY).toISOString(),
  };
}
