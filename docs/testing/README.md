# Tests: where to find what

The approach, the rules and what runs when: [TESTING_STRATEGY.md](TESTING_STRATEGY.md). Which test proves which promise: the [blueprint](../architecture/BLUEPRINT.html).

| Document | About |
|---|---|
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md) | How the app is tested |
| [LIVE_BATTERY.md](LIVE_BATTERY.md) | The tests on the real site |
| [TENNIS_MODULE_TEST_PLAN.md](TENNIS_MODULE_TEST_PLAN.md), [F1_MODULE_TEST_PLAN.md](F1_MODULE_TEST_PLAN.md) | Testing tennis and Formula 1 by hand |
| [../../tests/unit/README.md](../../tests/unit/README.md) | Setting up the database tests |

---

## Season: people with real sign-in (`e2e/season/`)

| File | What is played |
|---|---|
| `round` | One whole round, from building a team to the settled table, with a bet on who scores most |
| `settling` | Settling a round: substitutions, paid transfers, changes at the last moment |
| `draft` | A draft league: lists, the draft, trades |
| `settings` | Every setting of the league admin, on a computer and on a phone |
| `picks` | Picks close in time and stay private until then |
| `race`, `tennis`, `seasons` | A Formula 1 race, a tennis tournament, the change to a new season |
| `trophies` | The end of a season |
| `wagersOneTap` | Bets between friends as every Clubhouse has them: one sentence, a tap to join, a dispute, a link |
| `wagers` | The forms of before, until they are taken out (BETS-6), and duels |
| `free-coins` | Coins cannot be made up |
| `newcomer` | From an invite link to the first coins |
| `room`, `notices`, `home`, `updates` | The chat, the bell, Home, and screens that refresh by themselves |
| `paper` | The daily newspaper |
| `feeds` | Matches, squads and injuries from the data provider |
| `alerts` | The app admin hears what is broken |
| `access` | Who can see and change what |

Helpers: `football.js` (matches, people), `run-function.mjs` (runs a server program with a made-up outside world).

## Screens and journeys (`e2e/`)

`platform` holds every page and most of what people do on one page, `platform-trading` the Trading tab, `platform-clubhouse` O Jornal, the Room and Home, and `platform-digest` the Weekly digest. The others: `auth-screen`, `settings-screen`, `wallet-screen`, `trophy-cabinet-screen`, `f1-screens`, `tennis-screens`, `draft-list`, `draft-mode-complete`, `draft-allocation-e2e`, `autofill-draft-classic`, `bet-lifecycle`, `p2p-challenge-lifecycle` and `erase-account`.

Helpers: `screen.js` (opens a page, fails if it is empty or crashed), `member-session.js` and `supabase-helpers.js` (sign-in), `supabase-target.js` (no address, no test).

## Database and calculations (`tests/unit/`)

One file per subject, named after it: `transfer`, `auction`, `trades`, `scoring-logic`, `group-bets`, `private-lists` and so on. One of them looks across subjects: `leagues-untouched` plays every bet between friends and compares all other tables.

## Small parts (`tests/components/`)

One file per part or rule: `mySquad`, `leagueBets`, `transferBasket`, `autoFill`, `linkPreview` (what a chat shows of a bet link), `resultCard` (what is on the picture of a result) and so on. Two look at all the code: `deadButtons` (a button without an action) and `oldIphones` (nothing that iOS 15 lacks).

Last Updated: 2027-01-01
