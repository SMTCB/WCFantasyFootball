# Retired code

Code that was taken out of the app because nothing used it. Git keeps every file: commit `6ff9ec4` is the last one that has all of the files below.

## 2026-12-27: the Live page and 24 unused files

**The Live page** (`/live`, and `/scores` that led to it). No menu or button went there any more. What it showed is now on:

| What | Where |
|---|---|
| Matches being played, with score and minute | Home, and My team on a computer |
| My players' points, refreshed every minute | Home and My team |
| What the points are for | The card of the player, from My team or the market |

`/live` and `/scores` now open Home. How the page chose its matches: [LIVE_CENTRE_DESIGN.md](LIVE_CENTRE_DESIGN.md).

**To bring the Live page back:**

1. `git checkout 6ff9ec4 -- src/screens/LiveScreen.jsx src/lib/fixtures.js src/lib/formations.js`
2. In `src/App.jsx`, add `const LiveScreen = lazy(() => import('./screens/LiveScreen'));` and let the route `/live` show `<ErrorBoundary screen="Live"><LiveScreen /></ErrorBoundary>` again.
3. Put `/live` back in the lists of pages in `AppLayout.jsx`, `CompetitionNav.jsx` and `useActiveCompetition.js` (`git show 6ff9ec4:src/components/AppLayout.jsx` shows where).

**Any other file:** `git checkout 6ff9ec4 -- <path>`.

| File | Lines |
|---|---|
| `src/components/BetsSection.jsx` | 75 |
| `src/components/DangerZone.jsx` | 86 |
| `src/components/GazetteNews.jsx` | 84 |
| `src/components/LeagueSelector.jsx` | 70 |
| `src/components/LiveDot.jsx` | 6 |
| `src/components/MatchCard.jsx` | 73 |
| `src/components/PowerToolCard.jsx` | 62 |
| `src/components/RecapCard.jsx` | 141 |
| `src/components/TourReplayButton.jsx` | 73 |
| `src/components/competition/CompetitionResultsHeader.jsx` | 311 |
| `src/components/league/AuctionsView.jsx` | 58 |
| `src/components/league/ChatView.jsx` | 547 |
| `src/components/league/SelectLeaguePicker.jsx` | 146 |
| `src/components/messages/ActionSheet.jsx` | 70 |
| `src/components/messages/InlineBanner.jsx` | 66 |
| `src/hooks/useChatMessages.js` | 363 |
| `src/hooks/useDeadlineCountdown.js` | 163 |
| `src/hooks/useDirectMessages.js` | 107 |
| `src/hooks/useFrontpageEdition.js` | 131 |
| `src/hooks/useHashtags.js` | 29 |
| `src/hooks/useMentions.js` | 121 |
| `src/hooks/useMessageSearch.js` | 29 |
| `src/lib/f1/scoring.js` | 146 |
| `src/lib/projections.js` | 109 |
| `src/screens/LiveScreen.jsx` | 1327 |

## 2026-12-27: the page at `/admin`

`src/screens/AdminSeedScreen.jsx` (1,326 lines). No menu went there. Any league admin could open it, but the buttons for matches, results, scoring rules and deadlines changed nothing: the database refuses that from the app, on purpose. `/admin` now opens Home. The admin tabs of a league, Formula 1 and tennis are other pages and stay.

**To bring it back:**

1. `git checkout bf09a8f -- src/screens/AdminSeedScreen.jsx`
2. In `src/App.jsx`, add `const AdminSeedScreen = lazy(() => import('./screens/AdminSeedScreen'));` and let the route `/admin` show `<ErrorBoundary screen="Admin"><AdminSeedScreen /></ErrorBoundary>` again.

---

Last Updated: **2026-12-27**
